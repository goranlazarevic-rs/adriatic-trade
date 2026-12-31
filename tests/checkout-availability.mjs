import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import vm from 'node:vm';
import {harness} from './helpers/local-delivery-harness.mjs';

const migration=fs.readFileSync('cloudflare-d1-checkout-availability-v1.sql','utf8');
const adminMigration=fs.readFileSync('cloudflare-d1-admin-availability-v1.sql','utf8');
const launchSkus='10086,10012,10306';
const body=(items=[{sku:'10306',qty:1}],submissionId='availability-test-0001',shippingQuote)=>({submissionId,shippingQuote,
 customer:{firstName:'Test',lastName:'Kupac',email:'test@example.com',phone:'060000000'},
 delivery:{method:'Dostava na adresu',address:'Test 1',postalCode:'21000',city:'Novi Sad'},items,
 security:{turnstileToken:'synthetic',website:''}});
const call=(h,b=body())=>h.ctx.run(new Request('https://test/order',{method:'POST',headers:{Origin:'https://adriatictrade.rs','Content-Type':'application/json','CF-Connecting-IP':'192.0.2.1'},body:JSON.stringify(b)}));
function setup({migrate=true,open=true,quantity=20}={}) {
 const h=harness();Object.assign(h.ctx.env,{TURNSTILE_SECRET_KEY:'synthetic',SECURITY_PEPPER:'synthetic'});
 if(migrate){
  h.sql.exec(migration);
  if(open)h.sql.exec("UPDATE checkout_intake SET mode='open' WHERE id=1");
  for(const sku of ['10086','10012','10306','10307','10240'])h.sql.prepare("INSERT INTO checkout_stock VALUES (?,'available',?,'2099-01-01','SYNTHETIC TEST ONLY')").run(sku,quantity);
 }
 return h;
}
const remaining=(h,sku='10306')=>h.sql.prepare('SELECT remaining FROM checkout_stock WHERE sku=?').get(sku).remaining;
const count=h=>h.sql.prepare('SELECT COUNT(*) n FROM orders').get().n;
function noAcceptance(h){assert.equal(count(h),0);assert.equal(h.state.emails.length,0);}

test('public availability shows only the checkout assortment and the current order limit',async()=>{
 const h=setup({quantity:80});
 const publicStatus=()=>h.ctx.run(new Request('https://test/availability',{headers:{Origin:'https://adriatictrade.rs'}}));
 h.ctx.env.CHECKOUT_SKUS=launchSkus;
 assert.equal((await publicStatus()).status,503);
 h.sql.exec(adminMigration);
 h.sql.exec("UPDATE checkout_stock SET remaining=0 WHERE sku='10086'; UPDATE checkout_stock SET remaining=2 WHERE sku='10012'");
 const response=await publicStatus();
 assert.equal(response.status,200);
 assert.equal(response.headers.get('Cache-Control'),'no-store');
 const shipping={tiers:[
  {maxGrams:500,fee:374},{maxGrams:1000,fee:438},{maxGrams:2000,fee:524},
  {maxGrams:5000,fee:661},{maxGrams:10000,fee:873},{maxGrams:15000,fee:1123},
  {maxGrams:20000,fee:1247},{maxGrams:30000,fee:1436},{maxGrams:50000,fee:2110}
 ],netGramsBySku:{10086:100,10012:125,10306:600,10307:600,10240:500,'PKT-PROBA':1300,'PKT-GURMAN':1800,'PKT-KOMPLET':725}};
 assert.deepEqual(await response.json(),{ok:true,mode:'open',products:{10086:0,10012:2,10306:50},shipping});
 assert.equal((await call(h,body([{sku:'10012',qty:2}],'availability-test-0001',374))).status,201);
 assert.equal((await (await publicStatus()).json()).products['10012'],0);
 h.sql.exec("UPDATE checkout_intake SET mode='paused'");
 assert.deepEqual(await (await publicStatus()).json(),{ok:true,mode:'paused',products:{10086:0,10012:0,10306:0},shipping});
});

test('large checkout reserves exactly 33 or 50 units and rejects quantities exceeding the actual quota',async()=>{
 for(const [qty,fee] of [[33,1247],[50,1436]]){
  const h=setup({quantity:60});h.sql.exec(adminMigration);h.ctx.env.CHECKOUT_SKUS=launchSkus;
  const b=body([{sku:'10306',qty}], 'large-checkout-'+qty,fee);
  assert.equal((await call(h,b)).status,201);
  assert.equal(remaining(h),60-qty);assert.equal(count(h),1);
  assert.equal((await call(h,b)).status,200);assert.equal(remaining(h),60-qty);
 }
 const h=setup({quantity:32});h.sql.exec(adminMigration);h.ctx.env.CHECKOUT_SKUS=launchSkus;
 assert.equal((await call(h,body([{sku:'10306',qty:33}],'large-checkout-too-low',1247))).status,409);
 assert.equal(remaining(h),32);noAcceptance(h);
});
test('courier checkout requires the current quote and charges the tier above 5 kg',async()=>{
 const h=setup();h.ctx.env.CHECKOUT_SKUS=launchSkus;
 const items=[{sku:'10306',qty:9},{sku:'10086',qty:2}];
 const submissionId='tier-shipping-over-5kg';
 const stale=await call(h,body(items,submissionId,450));
 assert.equal(stale.status,409);
 assert.equal((await stale.json()).code,'SHIPPING_QUOTE_CHANGED');
 assert.equal(remaining(h),20);noAcceptance(h);
 const accepted=await call(h,body(items,submissionId,873));
 assert.equal(accepted.status,201);
 const received=await accepted.json();
 assert.equal(received.goodsTotal,3891);
 assert.equal(received.shipping,873);
 assert.equal(received.total,4764);
 assert.equal(remaining(h),11);
 assert.equal(h.state.emails.length,2);
 assert.ok(h.state.emails.every(email=>email.html.includes('873')));
});

test('a limited assortment blocks prior cart SKUs and preserves accepted package submissions',async()=>{
 const h=setup(),acceptedPackage=body([{sku:'PKT-PROBA',qty:1}]);
 assert.equal((await call(h,acceptedPackage)).status,201);
 h.ctx.env.CHECKOUT_SKUS=launchSkus;
 assert.equal((await call(h,acceptedPackage)).status,200);
 for(const sku of ['10307','10240','PKT-PROBA','PKT-GURMAN','PKT-KOMPLET']){
  const result=await call(h,body([{sku,qty:1}],'limited-assortment-0002'));
  assert.equal(result.status,409,sku);
  assert.equal((await result.json()).code,'PRODUCT_UNAVAILABLE',sku);
 }
 assert.equal(count(h),1);
 assert.equal(h.state.emails.length,2);
 assert.equal((await call(h,body(launchSkus.split(',').map(sku=>({sku,qty:1})),'limited-assortment-0003',438))).status,201);
});

test('migration defaults paused, rerun preserves state and allocates no physical stock',()=>{
 const h=harness();h.sql.exec(migration);assert.equal(h.sql.prepare('SELECT mode FROM checkout_intake').get().mode,'paused');assert.equal(h.sql.prepare('SELECT COUNT(*) n FROM checkout_stock').get().n,0);
 h.sql.exec("UPDATE checkout_intake SET mode='open'; INSERT INTO checkout_stock VALUES ('10306','available',7,'2099-01-01','SYNTHETIC');");h.sql.exec(migration);
 assert.equal(h.sql.prepare('SELECT mode FROM checkout_intake').get().mode,'open');assert.equal(remaining(h),7);
});
test('paused or missing gate, migration, binding and database failure never accept email-only orders',async()=>{
 for(const mode of ['paused','missing-gate','missing-schema','missing-db','broken-db']){
  const h=setup({open:mode!=='paused',migrate:mode!=='missing-schema'});
  if(mode==='missing-gate')h.sql.exec('DELETE FROM checkout_intake');
  if(mode==='missing-db')delete h.ctx.env.DB;
  if(mode==='broken-db')h.ctx.env.DB={prepare(){throw Error('synthetic outage')}};
  assert.equal((await call(h)).status,503,mode);noAcceptance(h);
 }
});
test('available product accepted at boundary; quota, order and audit committed once; browser stock/price ignored',async()=>{
 const h=setup({quantity:2}),b=body([{sku:'10306',qty:2,remaining:999,unitPrice:1}]);b.stock=999;b.salesEnabled=true;
 const r=await call(h,b);assert.equal(r.status,201);assert.equal((await r.json()).total,1122);assert.equal(remaining(h),0);assert.equal(count(h),1);
 assert.equal(h.sql.prepare('SELECT COUNT(*) n FROM checkout_admissions').get().n,1);assert.equal(h.sql.prepare("SELECT COUNT(*) n FROM order_events WHERE event_type='created'").get().n,1);assert.equal(h.state.emails.length,2);
 const [business,customer]=h.state.emails;
 assert.deepEqual(business.to,['webshop@adriatictrade.rs']);assert.equal(business.reply_to,b.customer.email);
 assert.deepEqual(customer.to,[b.customer.email]);assert.equal(customer.reply_to,'webshop@adriatictrade.rs');
 for(const email of [business,customer])assert.equal(email.from,'Adriatic Trade <porudzbine@orders.adriatictrade.rs>');
 assert.match(customer.html,/mailto:webshop@adriatictrade\.rs/);
 const retry=await call(h,b);assert.equal(retry.status,200);assert.equal((await retry.json()).duplicate,true);assert.equal(remaining(h),0);assert.equal(h.state.emails.length,2);
});
test('unavailable, zero and insufficient quantity reject the whole basket without quota debit or email',async()=>{
 for(const mode of ['unavailable','zero','insufficient']){
  const h=setup({quantity:1});if(mode==='unavailable')h.sql.exec("UPDATE checkout_stock SET state='unavailable' WHERE sku='10306'");if(mode==='zero')h.sql.exec("UPDATE checkout_stock SET remaining=0 WHERE sku='10306'");
  const b=body([{sku:'10086',qty:1},{sku:'10306',qty:2}]);const r=await call(h,b);assert.equal(r.status,409,mode);assert.equal((await r.json()).code,'PRODUCT_UNAVAILABLE');assert.equal(remaining(h,'10086'),1);noAcceptance(h);
 }
});
test('unknown state, missing row and NULL quantity fail closed; rejected submission may succeed after readiness restored',async()=>{
 for(const mode of ['unknown','missing','null']){
  const h=setup();if(mode==='missing')h.sql.exec("DELETE FROM checkout_stock WHERE sku='10306'");else h.sql.exec(mode==='null'?"UPDATE checkout_stock SET remaining=NULL WHERE sku='10306'":"UPDATE checkout_stock SET state='unknown' WHERE sku='10306'");
  const r=await call(h);assert.equal(r.status,503);assert.equal((await r.json()).code,'STOCK_UNKNOWN');noAcceptance(h);
  h.sql.exec("INSERT INTO checkout_stock VALUES ('10306','available',1,'2099-01-01','SYNTHETIC') ON CONFLICT(sku) DO UPDATE SET state='available',remaining=1");
  assert.equal((await call(h)).status,201);assert.equal(remaining(h),0);
 }
});
test('bundle quantities share components with singles and other bundles; browser contents cannot override',async()=>{
 const h=setup({quantity:3});const b=body([{sku:'PKT-PROBA',qty:1,components:[]},{sku:'PKT-GURMAN',qty:1},{sku:'10306',qty:1}]);
 assert.equal((await call(h,b)).status,201);assert.equal(remaining(h),0);assert.equal(remaining(h,'10307'),1);assert.equal(remaining(h,'10086'),1);assert.equal(remaining(h,'10240'),2);
 const blocked=await call(h,body([{sku:'PKT-PROBA',qty:1}],'availability-bundle-0002'));assert.equal(blocked.status,409);assert.equal(count(h),1);
 const premium=setup({quantity:1});assert.equal((await call(premium,body([{sku:'PKT-KOMPLET',qty:1}]))).status,201);for(const sku of ['10012','10240','10086'])assert.equal(remaining(premium,sku),0);
 const unknown=setup();unknown.sql.exec("DELETE FROM checkout_stock WHERE sku='10012'");assert.equal((await call(unknown,body([{sku:'PKT-KOMPLET',qty:1}]))).status,503);noAcceptance(unknown);
});
test('duplicate lines are merged; unknown and prototype-property SKUs are rejected',async()=>{
 const h=setup({quantity:3});assert.equal((await call(h,body([{sku:'10306',qty:1},{sku:'10306',qty:2}]))).status,201);assert.equal(remaining(h),0);
 for(const sku of ['bad','toString','constructor','__proto__']){const unknown=setup();assert.equal((await call(unknown,body([{sku,qty:1}]))).status,400);noAcceptance(unknown);}
});
test('pausing, stock deletion and exhausted quota do not block retrieval of an accepted identical submission',async()=>{
 const h=setup({quantity:1}),b=body();const first=await(await call(h,b)).json();h.sql.exec("UPDATE checkout_intake SET mode='paused'; DELETE FROM checkout_stock");
 const retry=await call(h,b),data=await retry.json();assert.equal(retry.status,200);assert.equal(data.orderId,first.orderId);assert.equal(data.duplicate,true);assert.equal(count(h),1);assert.equal(h.state.emails.length,2);
 assert.equal((await call(h,body(undefined,'availability-new-0002'))).status,503);
});
test('same ID with changed items or customer is a conflict; saved totals survive catalog/price tampering',async()=>{
 const h=setup(),b=body();assert.equal((await call(h,b)).status,201);
 for(const change of [b=>b.items[0].qty=2,b=>b.customer.email='other@example.com',b=>b.delivery.note='changed']){const changed=structuredClone(b);change(changed);const r=await call(h,changed);assert.equal(r.status,409);assert.equal((await r.json()).code,'SUBMISSION_CONFLICT');}
 vm.runInContext('PRODUCTS["10306"].price=999',h.ctx);
 const retry=await call(h,b);assert.equal(retry.status,200);assert.equal((await retry.json()).total,737);
 assert.equal(remaining(h),19);assert.equal(h.state.emails.length,2);
});
test('gate or quantity changed immediately before commit is checked again inside the transaction',async()=>{
 for(const mode of ['gate','quantity']){
  const h=setup({quantity:1});h.state.onCommit=()=>h.sql.exec(mode==='gate'?"UPDATE checkout_intake SET mode='paused'":"UPDATE checkout_stock SET remaining=0 WHERE sku='10306'");
  assert.equal((await call(h)).status,mode==='gate'?503:409);noAcceptance(h);assert.equal(h.sql.prepare('SELECT COUNT(*) n FROM checkout_admissions').get().n,0);
 }
});
test('order/audit insert failure rolls back every quota and admission; lost post-commit response recovers exactly once',async()=>{
 for(const table of ['orders','order_events']){
  const h=setup({quantity:1});h.sql.exec(`CREATE TRIGGER fail_accept BEFORE INSERT ON ${table} BEGIN SELECT RAISE(ABORT,'synthetic fault'); END`);
  assert.equal((await call(h)).status,503);noAcceptance(h);assert.equal(remaining(h),1);assert.equal(h.sql.prepare('SELECT COUNT(*) n FROM checkout_admissions').get().n,0);
 }
 const h=setup({quantity:1}),batch=h.db.batch;h.ctx.env.DB={...h.db,async batch(statements){await batch(statements);throw Error('synthetic lost response');}};
 const r=await call(h);assert.equal(r.status,200);assert.equal((await r.json()).duplicate,true);assert.equal(remaining(h),0);assert.equal(count(h),1);
});
test('email failure retains the admission; retry sends from original order without a second quota debit',async()=>{
 const h=setup({quantity:1});h.state.email='error';assert.equal((await call(h)).status,502);assert.equal(count(h),1);assert.equal(remaining(h),0);
 h.sql.exec("UPDATE checkout_intake SET mode='paused'");h.state.email='ok';assert.equal((await call(h)).status,200);assert.equal(remaining(h),0);assert.equal(count(h),1);assert.equal(h.state.emailKeys[0],h.state.emailKeys[1]);
});

test('locker preference requires address; valid address is persisted and included in both emails',async()=>{
 const h=setup();
 for(const address of ['', '   ', null, 123]){
  const b=body(); b.delivery={...b.delivery,method:'Paketomat',address};
  const res=await call(h,b);assert.equal(res.status,400);assert.match((await res.json()).error,/ulicu i kućni broj/);
  noAcceptance(h);assert.equal(remaining(h),20);
 }
 const b=body();b.delivery={...b.delivery,method:'Paketomat',address:'Test ulica 12'};
 assert.equal((await call(h,b)).status,201);
 assert.equal(h.sql.prepare('SELECT address FROM orders').get().address,'Test ulica 12');
 assert.equal(remaining(h),19);assert.equal(h.state.emails.length,2);
 assert.ok(h.state.emails.every(email=>email.html.includes('Test ulica 12')));
});
test('administrator can complete a legacy locker address once, without sending email or changing amounts',async()=>{
 const h=setup(), id=await h.add('AT-20261231-TEST',{local:false});
 h.sql.prepare("UPDATE orders SET delivery_method='Paketomat',address=NULL WHERE id=?").run(id);
 assert.equal((await h.call(id,'confirm',{})).status,409);
 assert.equal((await h.call(id,'delivery-address',{address:'Test ulica 12'})).status,400);
 assert.equal((await h.call(id,'delivery-address',{address:'Test ulica 12',confirmedByCustomer:true})).status,200);
 assert.equal((await h.get(id)).delivery.address,'Test ulica 12');
 assert.equal((await h.call(id,'delivery-address',{address:'Druga 5',confirmedByCustomer:true})).status,409);
 const o=await h.get(id);assert.equal(o.total,1018);assert.equal(o.status,'new');
 assert.ok(o.events.some(e=>e.event_type==='delivery_address_completed'));assert.equal(h.state.emails.length,0);
});
