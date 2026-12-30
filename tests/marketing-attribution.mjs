import './analytics-funnel.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import vm from 'node:vm';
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
const paid={consent:true,source:'instagram_paid',campaign:'cvet_soli_decembar_2026'};
test('consented paid source saved once, original order and stock remain immutable on duplicate',async()=>{
 const h=setup(),b=body('marketing-accepted-001',{...paid,referrer:'https://example.com/private',fbclid:'should-not-be-stored',email:'should-not-be-stored'});
 let r=await submit(h,b);assert.equal(r.status,201);const result=await r.json();assert.equal(result.goodsTotal,299);assert.equal(result.total,737);assert.equal(snapshot(h),19);
 const o=await h.get(result.orderId);assert.deepEqual(o.attribution,{source:paid.source,campaign:paid.campaign});
 const [event]=h.sql.prepare("SELECT note FROM order_events WHERE event_type='marketing_attribution'").all();assert.deepEqual(JSON.parse(event.note),paid);
 r=await submit(h,{...b,attribution:{consent:true,source:'google_paid',campaign:'other'}});assert.equal(r.status,200);assert.equal(snapshot(h),19);
 assert.equal(h.sql.prepare("SELECT COUNT(*) n FROM order_events WHERE event_type='marketing_attribution'").get().n,1);
 assert.deepEqual((await h.get(result.orderId)).attribution,o.attribution);assert.equal(h.state.emails.length,2);
 assert.equal((await listing(h,'source=instagram_paid&limit=1'))[0].id,result.orderId);
 assert.equal((await listing(h,'source=google_paid')).length,0);
 assert.equal((await listing(h,'source=unknown')).length,0);
});
test('no consent, malformed metadata and legacy orders remain unknown; explicit invalid campaign does not block',async()=>{
 const h=setup();
 for(const [i,a] of [null,{source:'instagram_paid',consent:false},{source:'<script>',consent:true},{source:'instagram_paid',consent:'true'}].entries()){
  const r=await submit(h,body('marketing-unknown-'+i,a));assert.equal(r.status,201);assert.equal((await h.get((await r.json()).orderId)).attribution,null);
 }
 const r=await submit(h,body('marketing-unmarked-01',{consent:true,source:'instagram_unmarked',campaign:'https://example.com/private'}));
 assert.equal(r.status,201);assert.deepEqual((await h.get((await r.json()).orderId)).attribution,{source:'instagram_unmarked',campaign:''});
 assert.equal((await listing(h,'source=unknown')).length,4);
 assert.equal((await listing(h,'source=instagram_paid')).length,0);
 assert.equal((await listing(h,'source=instagram_unmarked')).length,1);
});
test('optional event storage failure never blocks order, email or quota; footer consent has no external calls',async()=>{
 const h=setup();h.sql.exec("CREATE TRIGGER block_marketing BEFORE INSERT ON order_events WHEN NEW.event_type='marketing_attribution' BEGIN SELECT RAISE(ABORT,'synthetic marketing failure'); END;");
 const r=await submit(h,body('marketing-failed-write',paid));assert.equal(r.status,201);assert.equal(snapshot(h),19);assert.equal(h.state.emails.length,2);
 assert.equal((await h.get((await r.json()).orderId)).attribution,null);
});
const frontend=fs.readFileSync('assets/js/main.js','utf8').split('applyScheduledPrices();')[0];
const makeStore=()=>{const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k),m}};
function ui({enabled=false,id='123456789012345',search='',referrer='',pathname='/proizvodi.html',local=makeStore(),session=makeStore(),hostname='adriatictrade.rs'}={}){
 const scripts=[],location={pathname,search,hostname},document={referrer,body:{dataset:{}},createElement:()=>({}),head:{appendChild(s){scripts.push(s.src)}},cookie:''};
 const window={AT_ANALYTICS_CONFIG:{metaEnabled:enabled,metaPixelId:id,enabled:false}};
 const ctx=vm.createContext({window,location,document,localStorage:local,sessionStorage:session,URL,URLSearchParams,Intl,Date});
 vm.runInContext(frontend,ctx);
 return {ctx,window,local,session,scripts,location,document,eval:code=>vm.runInContext(code,ctx),commands:()=>Array.from(window.fbq?.queue||[],x=>Array.from(x))};
}
const serial=x=>JSON.parse(JSON.stringify(x));
test('UTM paid only when explicit; organic and untagged Instagram, Facebook, known/referrer spoof and direct',()=>{
 const u=ui(),call=(s,r)=>serial(u.ctx.marketingLanding(s,r,'adriatictrade.rs'));
 assert.deepEqual(call('?utm_source=instagram&utm_medium=paid_social&utm_campaign=Cvet_Soli',''),{source:'instagram_paid',campaign:'cvet_soli'});
 assert.equal(call('?utm_source=instagram&utm_medium=organic_social','').source,'instagram_organic');
 assert.equal(call('?fbclid=synthetic','https://l.instagram.com/').source,'instagram_unmarked');
 assert.equal(call('?fbclid=synthetic','').source,'meta_unmarked');
 assert.equal(call('','https://instagram.com.evil.example/').source,'other');
 assert.equal(call('','https://adriatictrade.rs/proizvodi.html'),null);
 assert.equal(call('','').source,'direct_unmarked');
});
test('no consent, legacy consent and disabled/invalid Pixel cannot load Meta; attribution requires separate choice',()=>{
 const u=ui({enabled:false,search:'?utm_source=instagram&utm_medium=paid_social'});
 u.local.setItem('at_analytics_consent','granted');u.ctx.trackMarketingPage();
 assert.equal(u.ctx.readMarketingAttribution(),null);assert.equal(u.scripts.length,0);
 u.ctx.setMarketingConsent('granted');u.ctx.trackMarketingPage();assert.equal(u.ctx.readMarketingAttribution().source,'instagram_paid');assert.equal(u.scripts.length,0);
 const fresh=ui({enabled:true,local:u.local,session:u.session,search:u.location.search});
 fresh.ctx.trackMarketingPage();assert.equal(fresh.scripts.length,0);assert.equal(fresh.ctx.readMarketingAttribution(),null);
 const invalid=ui({enabled:true,id:'not-a-pixel'});invalid.ctx.setMarketingConsent('granted');assert.equal(invalid.ctx.metaEvent('PageView'),false);
 const external=ui({enabled:true,hostname:'preview.example'});external.ctx.setMarketingConsent('granted');assert.equal(external.ctx.metaEvent('PageView'),false);
});
test('tab attribution persists through navigation, expires, and revocation clears it',()=>{
 const initial=ui({search:'?utm_source=instagram&utm_medium=paid_social&utm_campaign=test'});
 initial.ctx.setMarketingConsent('granted');initial.ctx.trackMarketingPage();
 const next=ui({local:initial.local,session:initial.session,pathname:'/checkout.html',referrer:ORIGIN+'/proizvodi.html'});
 next.ctx.trackMarketingPage();assert.equal(next.ctx.readMarketingAttribution().campaign,'test');
 next.eval("sessionStorage.setItem(ATTRIBUTION_KEY,JSON.stringify({source:'instagram_paid',campaign:'test',at:Date.now()-ATTRIBUTION_TTL-1}))");
 assert.equal(next.ctx.readMarketingAttribution(),null);
 next.ctx.setMarketingConsent('denied');next.ctx.revokeMarketing();assert.equal(next.session.getItem('at_order_attribution_v1'),null);
});
test('Pixel loads only after marketing consent, autoConfig disabled, no duplicate purchase or made-up thank-you',()=>{
 const u=ui({enabled:true});u.ctx.trackMarketingPage();assert.equal(u.scripts.length,0);
 u.ctx.setMarketingConsent('granted');u.ctx.trackMarketingPage();assert.equal(u.scripts.length,1);
 assert.ok(u.commands().some(c=>c[0]==='set'&&c[1]==='autoConfig'&&c[2]===false));
 assert.equal(u.commands().filter(c=>c[2]==='PageView').length,1);
 u.ctx.trackMarketingPage();assert.equal(u.commands().filter(c=>c[2]==='PageView').length,1);
 const id='AT-SYNTHETIC-TEST',thanks=ui({enabled:true,local:u.local,session:u.session,pathname:'/hvala.html',search:'?order='+id});
 thanks.ctx.trackMarketingPage();assert.equal(thanks.commands().filter(c=>c[2]==='Purchase').length,0);
 u.ctx.storeMetaPurchase({orderId:id,goodsTotal:299,total:737},[['10306',1]]);
 thanks.ctx.trackMetaPurchase();thanks.ctx.trackMetaPurchase();
 const events=thanks.commands().filter(c=>c[2]==='Purchase');assert.equal(events.length,1);
 assert.deepEqual(serial(events[0][3]),{currency:'RSD',value:299,content_type:'product',content_ids:['10306'],contents:[{id:'10306',quantity:1}]});assert.equal(events[0][4].eventID,id);
 const reload=ui({enabled:true,local:u.local,session:u.session,pathname:'/hvala.html',search:'?order='+id});reload.ctx.trackMarketingPage();assert.equal(reload.commands().filter(c=>c[2]==='Purchase').length,0);
 thanks.ctx.setMarketingConsent('denied');thanks.ctx.revokeMarketing();assert.ok(thanks.commands().some(c=>c[0]==='consent'&&c[1]==='revoke'));assert.equal(thanks.ctx.metaEvent('Purchase'),false);
});
test('admin summary groups by source and campaign, escapes metadata and distinguishes receipt/payment',()=>{
 const src=fs.readFileSync('assets/js/admin.js','utf8');
 const fragment=src.slice(src.indexOf('  const attributionLabels='),src.indexOf('  const chip='));
 const root={innerHTML:''},orders=[
  {attribution:{source:'instagram_paid',campaign:'test'},status:'confirmed',goodsTotal:100,operations:{paymentStatus:'unpaid',fulfillment:'ready'}},
  {attribution:{source:'instagram_paid',campaign:'test'},status:'shipped',goodsTotal:299,operations:{paymentStatus:'paid',fulfillment:'delivered'}},
  {attribution:{source:'instagram_paid',campaign:'test'},status:'cancelled',goodsTotal:50,operations:{paymentStatus:'unpaid'}},
  {attribution:{source:'other',campaign:'<script>bad</script>'},status:'shipped',goodsTotal:599,operations:{paymentStatus:'refunded',fulfillment:'returned'}},
  {status:'new',goodsTotal:50,operations:{}}
 ];
 const ctx=vm.createContext({document:{querySelector:()=>root},orders,esc:v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;'),money:v=>v+' RSD'});
 vm.runInContext(fragment+'\nrenderMarketingSummary();',ctx);
 assert.match(root.innerHTML,/Instagram reklama/);assert.match(root.innerHTML,/<td>3<\/td><td>2<\/td><td>1<\/td><td>1<\/td><td>0<\/td><td>399 RSD<\/td><td>299 RSD<\/td>/);
 assert.match(root.innerHTML,/Nepoznat izvor/);assert.doesNotMatch(root.innerHTML,/<script>/);
});
