import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import vm from 'node:vm';
const source=fs.readFileSync('assets/js/main.js','utf8').split("const toggle=document.querySelector('.nav-toggle')")[0];
function storage(){const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k)}}
function ui({local=storage(),session=storage(),pathname='/proizvodi.html',search='',sku='',tagThrows=false}={}){
 const scripts=[],events=[],nodes=new Map();
 const makeNode=()=>({hidden:false,checked:false,setAttribute(){},classList:{add(){},remove(){},contains(){return false}}});
 const box=makeNode();box.querySelector=selector=>{if(!nodes.has(selector))nodes.set(selector,makeNode());return nodes.get(selector)};
 const document={cookie:'',referrer:'',body:{dataset:{productSku:sku},insertAdjacentHTML(){}},head:{appendChild:s=>scripts.push(s.src)},createElement:()=>({}),
  querySelector:s=>s==='.analytics-consent'?box:s==='[data-order-form]'?makeNode():null,
  querySelectorAll:s=>s==='[data-add-cart]'?[{dataset:{addCart:'10086'}},{dataset:{addCart:'10012'}},{dataset:{addCart:'10086'}}]:[]};
 const location={pathname,search,hostname:'adriatictrade.rs'};
 const window={AT_ANALYTICS_CONFIG:{measurementId:'G-WX8JF1GHRT',currency:'RSD',enabled:true,metaEnabled:false}};
 const ctx=vm.createContext({window,location,document,localStorage:local,sessionStorage:session,URL,URLSearchParams,Intl,Date,Math,Promise,setTimeout,clearTimeout});
 vm.runInContext(source,ctx);
 window.gtag=(...args)=>{if(tagThrows)throw Error('synthetic');if(args[0]==='event')events.push({name:args[1],params:args[2]})};
 const call=code=>vm.runInContext(code,ctx),count=name=>events.filter(x=>x.name===name).length;
 return {ctx,local,session,document,location,nodes,box,scripts,events,call,count,grant:()=>call("setAnalyticsConsent('granted')"),deny:()=>call("setAnalyticsConsent('denied')")};
}
const serial=v=>JSON.parse(JSON.stringify(v));
test('explicit simple choices, custom choices hidden initially and independent, no tag before consent',()=>{
 const u=ui();assert.equal(u.call('gaEvent("page_view")'),false);assert.equal(u.scripts.length,0);
 assert.match(u.call('analyticsConsentHtml()'),/Prihvati samo analitiku/);
 u.call('showAnalyticsConsent()');assert.equal(u.nodes.get('[data-consent-analytics]').checked,false);
 assert.equal(u.nodes.get('[data-consent-marketing]').checked,false);
 assert.equal(u.nodes.get('[data-consent-details]').hidden,true);
 u.nodes.get('[data-analytics-only]').onclick();
 assert.equal(u.local.getItem('at_analytics_consent'),'granted');assert.equal(u.local.getItem('at_marketing_consent_v1'),'denied');
 assert.equal(u.scripts.length,1);assert.match(u.scripts[0],/G-WX8JF1GHRT/);assert.equal(u.count('view_item_list'),1);
 u.call('showAnalyticsConsent(true)');assert.equal(u.nodes.get('[data-consent-details]').hidden,false);
 assert.equal(u.nodes.get('[data-consent-analytics]').checked,true);
 u.nodes.get('[data-analytics-decline]').onclick();assert.equal(u.local.getItem('at_analytics_consent'),'denied');
 assert.equal(u.call('gaEvent("page_view")'),false);
});
test('a checkout rendered before consent does not consume its once key; late consent records begin_checkout and quote once',()=>{
 const u=ui({pathname:'/checkout.html'});
 u.call("trackCheckoutCommerce({'10086':1},374)");
 assert.equal(u.session.getItem('ga_begin_checkout:10086:1'),null);assert.equal(u.events.length,0);
 u.grant();u.call("trackCheckoutCommerce({'10086':1},374);trackCheckoutCommerce({'10086':1},374)");
 assert.equal(u.count('begin_checkout'),1);assert.equal(u.count('view_shipping_cost'),1);
 assert.deepEqual(serial(u.events[0].params),{currency:'RSD',value:600,shipping:374,order_total:974,items:[{item_id:'10086',item_name:'Cvet soli - natron kesa 100 g',item_category:'Solana Nin',price:600,quantity:1}]});
 const broken=ui({tagThrows:true});broken.grant();assert.equal(broken.call("gaOnce('test','begin_checkout')"),false);assert.equal(broken.session.getItem('test'),null);
});
test('catalog exposure records actual visible SKU list, direct cart and quantity changes are real events',()=>{
 const u=ui();u.grant();u.call("trackPageCommerce();trackPageCommerce();trackAddToCart('10086',2,'product_button');trackRemoveFromCart('10086',1,'cart_remove')");
 assert.equal(u.count('view_item_list'),1);assert.equal(u.count('view_item'),0);
 assert.deepEqual(u.events[0].params.items.map(i=>i.item_id).join(','),'10086,10012');
 assert.equal(u.count('add_to_cart'),1);assert.equal(u.count('remove_from_cart'),1);
 assert.equal(u.events.find(e=>e.name==='add_to_cart').params.value,1200);
});
test('purchase queued only on accepted response with current consent, uses receipt ID, total/food value, callback dedup',async()=>{
 const u=ui({pathname:'/checkout.html'});u.grant();
 assert.equal(u.call("storePendingPurchase({orderId:'AT-TEST',goodsTotal:600,total:974,shipping:374},[['10086',1]])"),true);
 assert.equal(await u.call('trackPendingPurchase()'),false);assert.equal(u.count('purchase'),0);
 const first=u.call("trackPendingPurchase('AT-TEST')");const second=u.call("trackPendingPurchase('AT-TEST')");
 assert.equal(first,second);assert.equal(u.count('purchase'),1);
 const payload=u.events.find(e=>e.name==='purchase').params;
 assert.equal(payload.transaction_id,'AT-TEST');assert.equal(payload.value,600);assert.equal(payload.shipping,374);assert.equal(payload.order_total,974);
 assert.equal(u.session.getItem('at_purchase_sent:AT-TEST'),null);
 payload.event_callback();payload.event_callback();assert.equal(await first,true);
 assert.equal(u.session.getItem('at_purchase_sent:AT-TEST'),'1');assert.equal(u.session.getItem('at_pending_purchase_event'),null);
 const reload=ui({local:u.local,session:u.session,pathname:'/hvala.html',search:'?order=AT-TEST'});assert.equal(await reload.call('trackPendingPurchase()'),false);assert.equal(reload.count('purchase'),0);
});
test('no retroactive tracking, no unrelated thank-you, same transaction fallback and expiry',async()=>{
 const u=ui();u.deny();assert.equal(u.call("storePendingPurchase({orderId:'DENIED',goodsTotal:1,total:1,shipping:0},[['10086',1]])"),false);
 u.grant();assert.equal(await u.call("trackPendingPurchase('DENIED')"),false);
 u.call("storePendingPurchase({orderId:'AT-RETRY',goodsTotal:600,total:974,shipping:374},[['10086',1]])");u.call("trackPendingPurchase('AT-RETRY')");
 const wrong=ui({local:u.local,session:u.session,pathname:'/hvala.html',search:'?order=OTHER'});assert.equal(await wrong.call('trackPendingPurchase()'),false);
 const retry=ui({local:u.local,session:u.session,pathname:'/hvala.html',search:'?order=AT-RETRY'});const completion=retry.call('trackPendingPurchase()');
 assert.equal(retry.count('purchase'),1);assert.equal(retry.events[0].params.transaction_id,'AT-RETRY');retry.events[0].params.event_callback();await completion;
 u.call("storePendingPurchase({orderId:'AT-EXPIRED',goodsTotal:600,total:974,shipping:374},[['10086',1]])");
 u.call("const old=JSON.parse(sessionStorage.getItem(GA_PENDING));old.at=Date.now()-GA_PURCHASE_TTL-1;sessionStorage.setItem(GA_PENDING,JSON.stringify(old))");
 assert.equal(await u.call("trackPendingPurchase('AT-EXPIRED')"),false);
 assert.equal(u.session.getItem('at_pending_purchase_event'),null);
 u.call("storePendingPurchase({orderId:'AT-REVOKED',goodsTotal:600,total:974,shipping:374},[['10086',1]])");
 u.call('showAnalyticsConsent(true)');u.nodes.get('[data-analytics-decline]').onclick();u.grant();
 assert.equal(await u.call("trackPendingPurchase('AT-REVOKED')"),false);
});
test('checkout error categories never use arbitrary raw response or form values',()=>{
 const u=ui();
 for(const [code,status,reason] of [['SHIPPING_QUOTE_CHANGED',409,'shipping_quote_changed'],['PRIVATE message',403,'security_rejected'],['email@example.com',500,'server_error'],['unknown',429,'rate_limit'],['X',400,'request_rejected'],['X',0,'network_or_security']])assert.equal(u.ctx.checkoutFailureReason(code,status),reason);
 assert.match(source,/gaEvent\('checkout_error',\{reason:failureReason,stage:'checkout'\}\)/);
 assert.match(source,/Promise\.race\(\[tracking,new Promise\(resolve=>setTimeout\(resolve,800\)\)\]\)/);
});
test('campaign calculator includes only exact paid source and campaign; separates received, paid and ROAS',()=>{
 const admin=fs.readFileSync('assets/js/admin.js','utf8');
 const fragment=admin.slice(admin.indexOf('  const attributionLabels='),admin.indexOf('  const chip='));
 const ctx=vm.createContext({});vm.runInContext(fragment,ctx);
 const order=(source,campaign,status,goodsTotal,paymentStatus,fulfillment)=>({attribution:{source,campaign},status,goodsTotal,operations:{paymentStatus,fulfillment}});
 const rows=[order('instagram_paid','test','new',100,'unpaid','pending'),order('instagram_paid','test','shipped',300,'paid','delivered'),order('instagram_paid','test','cancelled',150,'unpaid','pending'),order('instagram_paid','test','shipped',200,'paid','returned'),order('instagram_unmarked','test','shipped',999,'paid','delivered'),order('instagram_paid','another','shipped',999,'paid','delivered')];
 const r=ctx.campaignKpis(rows,'instagram_paid','test',100,100);
 assert.deepEqual(serial(r),{received:4,active:3,confirmed:2,delivered:1,paid:1,paidGoods:300,costPerOrder:25,costPerPaid:100,conversion:.04,roas:3});
 const no=ctx.campaignKpis(rows,'instagram_paid','no_orders',100,100);assert.equal(no.roas,0);assert.equal(no.costPerOrder,null);
 const blank=ctx.campaignKpis(rows,'instagram_paid','test',NaN,NaN);assert.equal(blank.roas,null);assert.equal(blank.conversion,null);
});
