import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import {harness} from './helpers/local-delivery-harness.mjs';

const ORIGIN='https://adriatictrade.rs';
const headers={Origin:ORIGIN,'Content-Type':'application/json','CF-Connecting-IP':'192.0.2.1'};
const auth={Origin:ORIGIN,Authorization:'Bearer synthetic-admin-token-for-tests-only'};
const body=(id,attribution)=>({submissionId:id,shippingQuote:438,customer:{firstName:'Test',lastName:'Kupac',email:'synthetic@example.com',phone:'060000000'},delivery:{method:'Dostava na adresu',address:'Test 1',postalCode:'21000',city:'Novi Sad'},items:[{sku:'10306',qty:1}],security:{turnstileToken:'synthetic',website:''},attribution});
const setup=()=>{
 const h=harness();h.sql.exec(fs.readFileSync('cloudflare-d1-checkout-availability-v1.sql','utf8'));
 h.sql.exec("UPDATE checkout_intake SET mode='open' WHERE id=1; INSERT INTO checkout_stock VALUES ('10306','available',20,'2099-01-01','SYNTHETIC')");
 Object.assign(h.ctx.env,{TURNSTILE_SECRET_KEY:'synthetic',CHECKOUT_SKUS:'10306'});
 return h;
};
const submit=(h,data)=>h.ctx.run(new Request('https://test/order',{method:'POST',headers,body:JSON.stringify(data)}));
const listing=async(h,q='')=>(await (await h.ctx.run(new Request('https://test/admin/orders?'+q,{headers:auth}))).json()).orders;
const snapshot=h=>h.sql.prepare("SELECT remaining FROM checkout_stock WHERE sku='10306'").get().remaining;
for (const choice of [true,false,undefined]) test('receipt delivery '+choice,async()=>{
 const h=setup(), data={...body('receipt-copy-check-001'),printedReceiptCopy:choice};
 const res=await submit(h,data);
 assert.equal(res.status,201);
 const {orderId}=await res.json();
 assert.equal((await h.get(orderId)).printedReceiptCopy,choice??null);
 assert.equal((await listing(h))[0].printedReceiptCopy,choice??null);
 assert.equal((await submit(h,data)).status,200);
 assert.equal((await submit(h,{...data,printedReceiptCopy:!choice})).status,409);
 assert.equal(snapshot(h),19);
 assert.equal(h.sql.prepare("SELECT count(*) n FROM order_events WHERE event_type='receipt_delivery'").get().n,choice==null?0:1);
 assert.equal(h.state.emails.length,2);
 assert.equal((await h.call(orderId,'confirm',{})).status,200);
 assert.equal(h.state.emails.length,3);
 for(const {html} of h.state.emails){
   assert.equal(html.includes('besplatnu štampanu kopiju'),choice===true);
   assert.equal(html.includes('Račun šaljemo e-mailom'),choice!=null);
 }
});
test('invalid receipt preference cannot debit stock',async()=>{
 const h=setup();
 assert.equal((await submit(h,{...body('receipt-copy-check-002'),printedReceiptCopy:'false'})).status,400);
 assert.equal(snapshot(h),20);
});
test('failed preference insert rolls back the entire admission',async()=>{
 const h=setup();
 h.sql.exec("CREATE TRIGGER no_copy BEFORE INSERT ON order_events WHEN NEW.event_type='receipt_delivery' BEGIN SELECT RAISE(ABORT,'synthetic'); END");
 assert.equal((await submit(h,{...body('receipt-copy-check-003'),printedReceiptCopy:true})).status,503);
 assert.equal(snapshot(h),20);
 assert.equal((await listing(h)).length,0);
 assert.equal(h.state.emails.length,0);
});
