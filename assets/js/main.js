const STOCK_NOTICE='Nema na stanju';
const SALES_NOTICE='Poručivanje je privremeno pauzirano.';
const STOCK_CHECK_FAILED='Trenutno ne možemo da proverimo dostupnost. Osvežite stranicu i pokušajte ponovo.';
let salesMode='loading';
let checkoutLimits={};
let shippingPolicy=null;
const PRODUCTS={
 '10086':{sku:'10086',slug:'cvet-soli-100g',name:'Cvet soli - natron kesa 100 g',shortName:'Cvet soli 100 g',price:600,img:'/assets/img/products/cvet-soli-100g.png'},
 '10012':{sku:'10012',slug:'cvet-soli-125g',name:'Cvet soli - kutija sa plutanim poklopcem 125 g',shortName:'Cvet soli 125 g',price:800,img:'/assets/img/products/cvet-soli-125g.png'},
 '10306':{sku:'10306',slug:'nerafinisana-sitna-600g',name:'BIO nerafinisana sitna morska so 600 g ZIP',shortName:'BIO sitna 600 g',price:299,img:'/assets/img/products/nerafinisana-sitna-600g.png'},
 '10307':{sku:'10307',slug:'nerafinisana-krupna-600g',name:'BIO nerafinisana krupna morska so 600 g ZIP',shortName:'BIO krupna 600 g',price:299,img:'/assets/img/products/nerafinisana-krupna-600g.png'},
 '10240':{sku:'10240',slug:'nerafinisana-sitna-500g',name:'BIO nerafinisana sitna morska so 500 g - kutija sa poklopcem',shortName:'BIO sitna 500 g kutija',price:550,img:'/assets/img/products/nerafinisana-sitna-500g.png'},
 'PKT-PROBA':{sku:'PKT-PROBA',name:'Probaj',price:1150,img:'/assets/img/story-premium/salt-in-hands.webp',detail:'Cvet soli 100 g + sitna 600 g ZIP + krupna 600 g ZIP'},
 'PKT-GURMAN':{sku:'PKT-GURMAN',name:'Za svaki dan',price:1650,img:'/assets/img/story-premium/harvest-workers-wide.webp',detail:'BIO nerafinisana sitna morska so 500 g - kutija + sitna 600 g ZIP + krupna 600 g ZIP + Cvet soli 100 g'},
 'PKT-KOMPLET':{sku:'PKT-KOMPLET',name:'Premium',price:1800,img:'/assets/img/story-premium/fleur-rake.webp',detail:'BIO nerafinisana sitna morska so 500 g - kutija + Cvet soli 125 g + Cvet soli 100 g'}
};
const AT_ANALYTICS=window.AT_ANALYTICS_CONFIG||{};
const GA_MEASUREMENT_ID=String(AT_ANALYTICS.measurementId||'').trim();
const GA_ENABLED=AT_ANALYTICS.enabled!==false&&/^G-[A-Z0-9]+$/i.test(GA_MEASUREMENT_ID)&&!GA_MEASUREMENT_ID.includes('XXXX');
const GA_CURRENCY=AT_ANALYTICS.currency||'RSD';
const GA_CONSENT_KEY='at_analytics_consent';
let gaLoaded=false;
function getAnalyticsConsent(){try{return localStorage.getItem(GA_CONSENT_KEY)||''}catch(e){return ''}}
function setAnalyticsConsent(value){try{localStorage.setItem(GA_CONSENT_KEY,value)}catch(e){}}
function analyticsCookieSuffix(){return GA_MEASUREMENT_ID.replace(/^G-/i,'').replace(/-/g,'_')}
function deleteAnalyticsCookies(){
 const names=['_ga',`_ga_${analyticsCookieSuffix()}`];
 names.forEach(name=>{document.cookie=`${name}=; Max-Age=0; path=/; SameSite=Lax`;document.cookie=`${name}=; Max-Age=0; path=/; domain=.${location.hostname}; SameSite=Lax`});
}
function loadGoogleAnalytics(){
 if(!GA_ENABLED||getAnalyticsConsent()!=='granted')return;
 window[`ga-disable-${GA_MEASUREMENT_ID}`]=false;if(gaLoaded)return;
 window.dataLayer=window.dataLayer||[];
 window.gtag=window.gtag||function(){window.dataLayer.push(arguments)};
 window.gtag('js',new Date());
 window.gtag('config',GA_MEASUREMENT_ID,{send_page_view:true,debug_mode:new URLSearchParams(location.search).get('ga_debug')==='1'});
 const script=document.createElement('script');script.async=true;script.src=`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(GA_MEASUREMENT_ID)}`;document.head.appendChild(script);
 gaLoaded=true;
}
function disableGoogleAnalytics(){if(!GA_ENABLED)return;window[`ga-disable-${GA_MEASUREMENT_ID}`]=true;deleteAnalyticsCookies()}
function gaAllowed(){return GA_ENABLED&&getAnalyticsConsent()==='granted'}
function gaEvent(name,params={}){
 if(!gaAllowed())return false;
 try{loadGoogleAnalytics();if(typeof window.gtag!=='function')return false;window.gtag('event',name,params);return true}catch{return false}
}
function gaOnce(key,name,params={}){
 if(!gaAllowed())return false;
 try{if(sessionStorage.getItem(key)==='1')return false}catch{}
 if(!gaEvent(name,params))return false;
 try{sessionStorage.setItem(key,'1')}catch{}
 return true;
}
const gaPageKeys=new Set();
function gaPageOnce(key,name,params={}){
 if(gaPageKeys.has(key)||!gaEvent(name,params))return false;
 gaPageKeys.add(key);return true;
}
function gaItem(sku,qty=1){const p=PRODUCTS[sku];if(!p)return null;return {item_id:sku,item_name:p.name,item_category:sku.startsWith('PKT-')?'Paket':'Solana Nin',price:p.price,quantity:qty}}
function gaItemsFromCart(c){return Object.entries(c).map(([sku,qty])=>gaItem(sku,qty)).filter(Boolean)}
function gaCartValue(c){return cartTotal(c)}
function sessionOnce(key){try{if(sessionStorage.getItem(key)==='1')return false;sessionStorage.setItem(key,'1');return true}catch(e){return true}}
// Marketing measurement is optional and independent of GA4 and checkout.
const META_PIXEL_ID=String(AT_ANALYTICS.metaPixelId||'').trim();
const META_ENABLED=AT_ANALYTICS.metaEnabled===true&&/^\d{8,25}$/.test(META_PIXEL_ID);
// Require a fresh choice when a previously inactive Pixel becomes active.
const MARKETING_CONSENT_KEY=META_ENABLED?'at_marketing_meta_consent_v1:'+META_PIXEL_ID:'at_marketing_consent_v1';
const ATTRIBUTION_KEY='at_order_attribution_v1';
const ATTRIBUTION_TTL=30*60*1000;
const META_PENDING_KEY='at_meta_pending_purchase_v1';
const SOURCE_CODES=new Set(['instagram_paid','instagram_organic','instagram_unmarked','facebook_paid','facebook_organic','facebook_unmarked','google_paid','google_organic','google_unmarked','meta_unmarked','other','direct_unmarked']);
function getMarketingConsent(){try{return localStorage.getItem(MARKETING_CONSENT_KEY)||''}catch{return ''}}
function setMarketingConsent(value){try{localStorage.setItem(MARKETING_CONSENT_KEY,value)}catch{}}
function marketingSlug(v){return typeof v==='string'&&/^[a-z0-9][a-z0-9_-]{0,79}$/i.test(v)?v.toLowerCase():''}
function marketingLanding(search,referrer,currentHost){
 const p=new URLSearchParams(search),utm=marketingSlug(p.get('utm_source')),medium=marketingSlug(p.get('utm_medium'));
 const campaign=marketingSlug(p.get('utm_campaign'));
 let host='';try{host=new URL(referrer).hostname.toLowerCase()}catch{}
 const matches=(domain)=>host===domain||host.endsWith('.'+domain);
 const internal=host===currentHost||matches('adriatictrade.rs');
 const platform=['instagram','ig','insta'].includes(utm)?'instagram':['facebook','fb'].includes(utm)?'facebook':utm==='google'?'google':'';
 const paid=['paid_social','paid','cpc','ppc','social_paid','paidsearch'].includes(medium);
 const organic=['organic','organic_social','social','organic_search'].includes(medium);
 let source='';
 if(platform)source=platform+(paid?'_paid':organic?'_organic':'_unmarked');
 else if(utm)source='other';
 else if(matches('instagram.com'))source='instagram_unmarked';
 else if(matches('facebook.com')||matches('fb.com'))source='facebook_unmarked';
 else if(['google.com','google.rs','google.co.uk','google.de'].some(matches))source='google_unmarked';
 else if(p.has('fbclid'))source='meta_unmarked';
 else if(host&&!internal)source='other';
 else if(!host)source='direct_unmarked';
 // Internal navigation must not overwrite the most recent entry.
 return SOURCE_CODES.has(source)?{source,campaign:utm?campaign:''}:null;
}
function clearMarketingStorage(){
 try{sessionStorage.removeItem(ATTRIBUTION_KEY);sessionStorage.removeItem(META_PENDING_KEY)}catch{}
}
function readMarketingAttribution(){
 if(getMarketingConsent()!=='granted')return null;
 try{
  const a=JSON.parse(sessionStorage.getItem(ATTRIBUTION_KEY)||'null');
  if(!a||!SOURCE_CODES.has(a.source)||!Number.isFinite(a.at)||a.at>Date.now()||Date.now()-a.at>ATTRIBUTION_TTL){sessionStorage.removeItem(ATTRIBUTION_KEY);return null;}
  return {source:a.source,campaign:marketingSlug(a.campaign),consent:true};
 }catch{return null}
}
function captureMarketingAttribution(){
 if(getMarketingConsent()!=='granted')return;
 try{
  const entry=marketingLanding(location.search,document.referrer,location.hostname);
  if(entry&&(entry.source!=='direct_unmarked'||!readMarketingAttribution())){
   sessionStorage.setItem(ATTRIBUTION_KEY,JSON.stringify({...entry,at:Date.now()}));
  }
 }catch{}
}
let metaStarted=false,metaAllowed=false,metaPageTracked=false,marketingCaptured=false;
function metaPageAllowed(){
 const p=location.pathname;
 if(!['adriatictrade.rs','www.adriatictrade.rs'].includes(location.hostname))return false;
 return ['/', '/index.html','/proizvodi.html','/korpa.html','/checkout.html','/hvala.html','/solana-nin.html'].includes(p)||/^\/proizvodi\/[a-z0-9-]+\.html$/.test(p);
}
function metaLoad(){
 if(!META_ENABLED||getMarketingConsent()!=='granted'||!metaPageAllowed())return false;
 try{
  if(!metaStarted){
   if(!window.fbq){
    const q=function(){q.callMethod?q.callMethod.apply(q,arguments):q.queue.push(arguments)};
    q.push=q;q.loaded=true;q.version='2.0';q.queue=[];window.fbq=q;window._fbq=q;
    const script=document.createElement('script');script.async=true;script.src='https://connect.facebook.net/en_US/fbevents.js';document.head.appendChild(script);
   }
   window.fbq('consent','grant');metaAllowed=true;
   window.fbq('set','autoConfig',false,META_PIXEL_ID);
   window.fbq('init',META_PIXEL_ID);
   metaStarted=true;
  }else if(!metaAllowed){window.fbq('consent','grant');metaAllowed=true;}
  return true;
 }catch{return false}
}
function metaEvent(name,params={},eventId){
 try{
  if(!metaLoad())return false;
  if(eventId)window.fbq('trackSingle',META_PIXEL_ID,name,params,{eventID:eventId});
  else window.fbq('trackSingle',META_PIXEL_ID,name,params);
  return true;
 }catch{return false}
}
function revokeMarketing(){
 clearMarketingStorage();
 try{
  if(metaStarted&&window.fbq)window.fbq('consent','revoke');metaAllowed=false;
  for(const name of ['_fbp','_fbc']){
   document.cookie=name+'=; Max-Age=0; path=/; SameSite=Lax';
   document.cookie=name+'=; Max-Age=0; path=/; domain=.'+location.hostname+'; SameSite=Lax';
  }
 }catch{}
}
function metaCommerceItems(entries){return entries.map(([id,quantity])=>({id,quantity})).filter(x=>Object.hasOwn(PRODUCTS,x.id)&&Number.isInteger(x.quantity)&&x.quantity>0)}
function metaCommerceParams(entries,value){const contents=metaCommerceItems(entries);return {currency:'RSD',value,content_type:'product',content_ids:contents.map(x=>x.id),contents}}
function trackMarketingPage(){
 if(getMarketingConsent()!=='granted')return;
 if(!marketingCaptured){captureMarketingAttribution();marketingCaptured=true;}
 if(!metaPageAllowed())return;
 if(!metaPageTracked&&metaEvent('PageView')){
  metaPageTracked=true;
  const sku=document.body.dataset.productSku;
  if(sku&&Object.hasOwn(PRODUCTS,sku))metaEvent('ViewContent',metaCommerceParams([[sku,1]],PRODUCTS[sku].price));
 }
 trackMetaPurchase();
}
function storeMetaPurchase(data,entries){
 if(!META_ENABLED||getMarketingConsent()!=='granted'||!data.orderId||!Number.isFinite(Number(data.goodsTotal)))return;
 try{sessionStorage.setItem(META_PENDING_KEY,JSON.stringify({id:data.orderId,value:Number(data.goodsTotal),contents:metaCommerceItems(entries),at:Date.now()}))}catch{}
}
function trackMetaPurchase(){
 if(!META_ENABLED||getMarketingConsent()!=='granted'||location.pathname!=='/hvala.html')return;
 try{
  const p=JSON.parse(sessionStorage.getItem(META_PENDING_KEY)||'null');
  const order=new URLSearchParams(location.search).get('order');
  if(!p||!p.id||p.id!==order||!Number.isFinite(p.value)||p.value<0||Date.now()-p.at>ATTRIBUTION_TTL)return;
  const key='at_meta_purchase_sent:'+p.id;
  if(sessionStorage.getItem(key)==='1'){sessionStorage.removeItem(META_PENDING_KEY);return;}
  if(metaEvent('Purchase',metaCommerceParams(p.contents.map(x=>[x.id,x.quantity]),p.value),p.id)){
   sessionStorage.setItem(key,'1');sessionStorage.removeItem(META_PENDING_KEY);
  }
 }catch{}
}

function analyticsConsentHtml(){return `<div class="analytics-consent" role="dialog" aria-label="Podešavanje kolačića"><div class="analytics-consent-copy"><b>Vaš izbor privatnosti</b><p>Neophodne funkcije korpe i poručivanja rade bez dodatnih kolačića. Analitika nam pomaže da unapredimo iskustvo kupovine.</p><div data-consent-details hidden>${GA_ENABLED?'<label><input type="checkbox" data-consent-analytics> Analitika sajta (Google Analytics)</label><br>':''}<label><input type="checkbox" data-consent-marketing> Marketing i merenje izvora porudžbina${META_ENABLED?' (uključuje Meta Pixel)':''}</label></div><p><a href="/politika-privatnosti.html">Politika privatnosti</a> · Izbor možete promeniti u svakom trenutku.</p></div><div class="analytics-consent-actions"><button type="button" class="btn btn-secondary btn-small" data-analytics-decline>Samo neophodni</button>${GA_ENABLED?'<button type="button" class="btn btn-secondary btn-small" data-analytics-only>Prihvati samo analitiku</button>':''}<button type="button" class="btn btn-secondary btn-small consent-custom" data-analytics-custom aria-expanded="false">Podesi pojedinačno</button><button type="button" class="btn btn-primary btn-small consent-custom" data-analytics-accept hidden>Sačuvaj izbor</button></div></div>`}
function showAnalyticsConsent(custom=false){
 let box=document.querySelector('.analytics-consent');if(!box){document.body.insertAdjacentHTML('beforeend',analyticsConsentHtml());box=document.querySelector('.analytics-consent')}
 const ga=box.querySelector('[data-consent-analytics]'),marketing=box.querySelector('[data-consent-marketing]');
 if(ga)ga.checked=getAnalyticsConsent()==='granted';
 marketing.checked=getMarketingConsent()==='granted';
 const details=box.querySelector('[data-consent-details]'),customButton=box.querySelector('[data-analytics-custom]'),save=box.querySelector('[data-analytics-accept]');
 const expand=()=>{details.hidden=false;save.hidden=false;customButton.hidden=true;customButton.setAttribute('aria-expanded','true')};
 details.hidden=true;save.hidden=true;customButton.hidden=false;customButton.setAttribute('aria-expanded','false');
 if(custom)expand();
 box.classList.add('is-visible');
 const apply=(analytics,ads)=>{
   setAnalyticsConsent(analytics?'granted':'denied');setMarketingConsent(ads?'granted':'denied');box.classList.remove('is-visible');
   if(!ads){revokeMarketing();marketingCaptured=false;}
   if(analytics){loadGoogleAnalytics();trackPageCommerce();trackCurrentCommerce();trackPendingPurchase()}else{disableGoogleAnalytics();clearPendingPurchase()}
   if(ads)trackMarketingPage();
 };
 customButton.onclick=expand;
 save.onclick=()=>apply(Boolean(ga?.checked),marketing.checked);
 const analyticsOnly=box.querySelector('[data-analytics-only]');
 if(analyticsOnly)analyticsOnly.onclick=()=>apply(true,false);
 box.querySelector('[data-analytics-decline]').onclick=()=>apply(false,false);
}
function setupAnalyticsConsent(){
 const choice=getAnalyticsConsent(),marketing=getMarketingConsent();
 if(choice==='granted')loadGoogleAnalytics();else{clearPendingPurchase();if(choice==='denied')disableGoogleAnalytics()}
 if(marketing!=='granted')clearMarketingStorage();else trackMarketingPage();
 if((GA_ENABLED&&!choice)||!marketing)showAnalyticsConsent();
 document.querySelectorAll('[data-cookie-settings]').forEach(a=>a.addEventListener('click',e=>{e.preventDefault();showAnalyticsConsent(true)}));
}
function trackPageCommerce(){
 if(!GA_ENABLED||getAnalyticsConsent()!=='granted')return;
 const path=location.pathname||'/';
 const sku=document.body.dataset.productSku;
 if(sku&&PRODUCTS[sku]){const item=gaItem(sku,1);gaPageOnce('view_item','view_item',{currency:GA_CURRENCY,value:item.price,items:[item]})}
 if(path==='/proizvodi.html'){const skus=[...new Set([...document.querySelectorAll('[data-add-cart]')].map(el=>el.dataset.addCart))];const items=skus.map(s=>gaItem(s,1)).filter(Boolean);if(items.length)gaPageOnce('view_item_list','view_item_list',{item_list_id:'catalog',item_list_name:'Proizvodi',items})}
 if(path==='/korpa.html'){const c=getCart();if(Object.keys(c).length)gaPageOnce('view_cart','view_cart',{currency:GA_CURRENCY,value:gaCartValue(c),items:gaItemsFromCart(c)})}
}
function trackAddToCart(sku,qty=1,source='product'){const item=gaItem(sku,qty);if(!item)return;gaEvent('add_to_cart',{currency:GA_CURRENCY,value:item.price*qty,items:[item],at_source:source});metaEvent('AddToCart',metaCommerceParams([[sku,qty]],item.price*qty))}
function trackRemoveFromCart(sku,qty=1,source='product'){const item=gaItem(sku,qty);if(!item)return;gaEvent('remove_from_cart',{currency:GA_CURRENCY,value:item.price*qty,items:[item],at_source:source})}
function smartCartUsed(){try{return sessionStorage.getItem('at_smart_cart_used')==='1'}catch(e){return false}}
function clearSmartCartUsed(){try{sessionStorage.removeItem('at_smart_cart_used')}catch(e){}}
const GA_PENDING='at_pending_purchase_event';
const GA_PURCHASE_TTL=15*60*1000;
const gaPurchaseInFlight=new Map();
function clearPendingPurchase(){try{sessionStorage.removeItem(GA_PENDING)}catch{}}
function storePendingPurchase(data,entries){
 if(!gaAllowed()||typeof data.orderId!=='string'||!data.orderId||![data.goodsTotal,data.total,data.shipping].every(v=>Number.isFinite(Number(v))&&Number(v)>=0))return false;
 const items=entries.map(([sku,qty])=>gaItem(sku,qty)).filter(Boolean);
 if(!items.length)return false;
 try{sessionStorage.setItem(GA_PENDING,JSON.stringify({transactionId:data.orderId,value:Number(data.goodsTotal),orderTotal:Number(data.total),shipping:Number(data.shipping),items,smartCartUsed:smartCartUsed(),at:Date.now()}));return true}catch{return false}
}
function trackPendingPurchase(acceptedId){
 if(!gaAllowed()){clearPendingPurchase();return Promise.resolve(false)}
 let p=null;try{p=JSON.parse(sessionStorage.getItem(GA_PENDING)||'null')}catch{}
 if(!p)return Promise.resolve(false);
 if(!p.transactionId||!Array.isArray(p.items)||!Number.isFinite(p.at)||p.at>Date.now()||Date.now()-p.at>GA_PURCHASE_TTL){clearPendingPurchase();return Promise.resolve(false)}
 const id=acceptedId||(location.pathname==='/hvala.html'?new URLSearchParams(location.search).get('order'):null);
 if(id!==p.transactionId)return Promise.resolve(false);
 const sentKey=`at_purchase_sent:${p.transactionId}`;
 try{if(sessionStorage.getItem(sentKey)==='1'){clearPendingPurchase();return Promise.resolve(true)}}catch{}
 if(gaPurchaseInFlight.has(id))return gaPurchaseInFlight.get(id);
 let finish,finished=false;
 const completion=new Promise(resolve=>{finish=resolve});
 gaPurchaseInFlight.set(id,completion);
 const callback=()=>{
   if(finished)return;finished=true;
   if(!gaAllowed()){gaPurchaseInFlight.delete(id);finish(false);return}
   try{sessionStorage.setItem(sentKey,'1');const pending=JSON.parse(sessionStorage.getItem(GA_PENDING)||'null');if(pending?.transactionId===id)clearPendingPurchase()}catch{}
   if(p.shipping===0)gaEvent('free_shipping_purchase',{transaction_id:id,value:p.value,currency:GA_CURRENCY});
   if(p.smartCartUsed)gaEvent('smart_cart_purchase',{transaction_id:id,value:p.value,currency:GA_CURRENCY});
   gaPurchaseInFlight.delete(id);finish(true);
 };
 if(!gaEvent('purchase',{transaction_id:id,currency:GA_CURRENCY,value:p.value,shipping:p.shipping,items:p.items,order_total:p.orderTotal,free_shipping:p.shipping===0?'yes':'no',smart_cart_used:p.smartCartUsed?'yes':'no',transport_type:'beacon',event_callback:callback})){gaPurchaseInFlight.delete(id);finish(false)}
 return completion;
}
function checkoutEventParams(c,shipping){return {currency:GA_CURRENCY,value:cartTotal(c),shipping,order_total:cartTotal(c)+shipping,items:gaItemsFromCart(c)}}
function trackShippingQuote(c,shipping,stage){
 if(!Number.isFinite(shipping)||!Object.keys(c).length)return false;
 return gaPageOnce(`shipping:${stage}:${cartFingerprint(Object.entries(c))}:${shipping}`,'view_shipping_cost',{...checkoutEventParams(c,shipping),stage});
}
function trackCheckoutCommerce(c,shipping){
 if(!Number.isFinite(shipping)||!Object.keys(c).length)return;
 gaOnce(`ga_begin_checkout:${cartFingerprint(Object.entries(c))}`,'begin_checkout',checkoutEventParams(c,shipping));
 trackShippingQuote(c,shipping,'checkout');
}
function trackCurrentCommerce(){
 if(!gaAllowed()||!shippingPolicy)return;
 const c=getCart(),entries=Object.entries(c);
 if(!entries.length||checkoutNotice(entries))return;
 const shipping=cartShippingFee(entries);
 if(location.pathname==='/korpa.html')trackShippingQuote(c,shipping,'cart');
 if(location.pathname==='/checkout.html'&&!document.querySelector('[data-order-form]')?.classList.contains('hidden'))trackCheckoutCommerce(c,shipping);
}
const GA_ORDER_ERRORS=new Set(['PRODUCT_UNAVAILABLE','SALES_PAUSED','STOCK_UNKNOWN','SHIPPING_QUOTE_CHANGED','SUBMISSION_CONFLICT','INTAKE_UNAVAILABLE']);
function checkoutFailureReason(code,status){
 if(GA_ORDER_ERRORS.has(code))return code.toLowerCase();
 if(status===429)return 'rate_limit';
 if(status===403)return 'security_rejected';
 if(status>=500)return 'server_error';
 if(status>=400)return 'request_rejected';
 return 'network_or_security';
}
const PROMOTIONS={
 '10240':{regularPrice:550,promoPrice:499,start:'2026-09-27',end:'2026-10-27',label:'WEB AKCIJA',validUntil:'26.10.2026.'}
};
function belgradeDateKey(date=new Date()){
 const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Belgrade',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date);
 const m=Object.fromEntries(parts.map(p=>[p.type,p.value]));return `${m.year}-${m.month}-${m.day}`;
}
function promoActive(promo,dateKey=belgradeDateKey()){return Boolean(promo&&dateKey>=promo.start&&dateKey<promo.end)}
function applyScheduledPrices(){Object.entries(PROMOTIONS).forEach(([sku,promo])=>{if(PRODUCTS[sku])PRODUCTS[sku].price=promoActive(promo)?promo.promoPrice:promo.regularPrice})}
function applyPromoDisplay(){
 Object.entries(PROMOTIONS).forEach(([sku,promo])=>{
   const active=promoActive(promo),price=active?promo.promoPrice:promo.regularPrice;
   document.querySelectorAll(`[data-live-price="${sku}"]`).forEach(el=>{
     if(active)el.innerHTML=`<span class="price-sale-wrap"><span class="price-old">${fmt(promo.regularPrice)}</span><span class="price-sale">${fmt(promo.promoPrice)}</span></span><small>${promo.label} · važi do ${promo.validUntil} · sa PDV-om</small>`;
     else if(!el.dataset.regularRendered){el.innerHTML=`${fmt(price)}<small>sa PDV-om</small>`;el.dataset.regularRendered='1'}
   });
   document.querySelectorAll(`[data-promo-badge="${sku}"]`).forEach(el=>el.classList.toggle('hidden',!active));
   const jsonLd=document.querySelector(`[data-product-jsonld="${sku}"]`);
   if(jsonLd){try{const data=JSON.parse(jsonLd.textContent);if(data.offers){data.offers.price=String(price);if(active)data.offers.priceValidUntil='2026-10-26';else delete data.offers.priceValidUntil}jsonLd.textContent=JSON.stringify(data)}catch(e){}}
 })
}
applyScheduledPrices();
const WORKER_ENDPOINT='https://adriatic-trade-orders.lakifinance.workers.dev';
const ORDER_ENDPOINT=WORKER_ENDPOINT+'/order';
async function loadCheckoutAvailability(){
 try{
   const res=await fetch(WORKER_ENDPOINT+'/availability',{cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(5000)});
   const data=await res.json();
   if(!res.ok||data.ok!==true||!['open','paused'].includes(data.mode)||!data.products||Array.isArray(data.products)||typeof data.products!=='object')throw Error('Availability');
   const {shipping,products}=data;
   const tiers=shipping?.tiers;
   if(!Array.isArray(tiers)||!tiers.length||!tiers.every(({maxGrams,fee},i)=>
     Number.isSafeInteger(maxGrams)&&maxGrams>(tiers[i-1]?.maxGrams??0)&&Number.isSafeInteger(fee)&&fee>0)||
     !Object.keys(PRODUCTS).every(sku=>Number.isSafeInteger(shipping.netGramsBySku?.[sku])&&shipping.netGramsBySku[sku]>0))throw Error('Shipping');
   shippingPolicy=shipping;
   checkoutLimits=products;
   salesMode=data.mode;
 }catch{salesMode='unavailable'}
}
function stockLimit(sku){
 const limit=checkoutLimits[sku];
 return salesMode==='open'&&Number.isSafeInteger(limit)&&limit>0?limit:0;
}
function stockCaption(sku){
 if(!Object.hasOwn(checkoutLimits,sku)&&salesMode==='paused')return STOCK_NOTICE;
 if(salesMode==='paused')return 'Poručivanje je pauzirano';
 if(salesMode==='unavailable')return 'Dostupnost nije potvrđena';
 return STOCK_NOTICE;
}
const fmt=n=>new Intl.NumberFormat('sr-RS',{minimumFractionDigits:0,maximumFractionDigits:0}).format(n)+' RSD';
const getCart=()=>{
 try{
   const saved=JSON.parse(localStorage.getItem('at_cart')||'{}');
   return Object.fromEntries(Object.entries(saved).filter(([sku,qty])=>Object.hasOwn(PRODUCTS,sku)&&Number.isSafeInteger(qty)&&qty>0));
 }catch{return {}}
};
const saveCart=c=>{localStorage.setItem('at_cart',JSON.stringify(c));updateCartCount();updateProductQuantityControls()};
const cartTotal=c=>Object.entries(c).reduce((s,[sku,q])=>s+(PRODUCTS[sku]?.price||0)*q,0);
function updateCartCount(){const c=getCart();const n=Object.values(c).reduce((a,b)=>a+b,0);document.querySelectorAll('[data-cart-count]').forEach(x=>{x.textContent=n;x.classList.toggle('is-empty',n===0)});document.querySelectorAll('.mobile-cart-link').forEach(a=>a.setAttribute('aria-label',n?`Korpa, ${n} proizvoda`:'Korpa'))}
function setCartQuantity(sku,qty){const c=getCart();if(qty>0)c[sku]=qty;else delete c[sku];saveCart(c)}
function changeCartQuantity(sku,delta,source='quantity_control'){
 const c=getCart(),current=Number(c[sku])||0,next=Math.max(0,current+delta);
 if(delta>0&&next>stockLimit(sku))return;
 if(delta>0)trackAddToCart(sku,next-current,source);
 else if(current>0)trackRemoveFromCart(sku,current-next,source);
 setCartQuantity(sku,next);
}
function inlineQtyControlHtml(sku){const p=PRODUCTS[sku];return `<div class="inline-cart-control hidden" data-inline-cart="${sku}" aria-label="Količina ${p?.name||sku} u korpi"><span class="inline-cart-label">U korpi</span><div class="inline-cart-stepper"><button type="button" data-inline-minus="${sku}" aria-label="Smanji količinu ${p?.name||'stavke'}">−</button><strong data-inline-qty="${sku}" aria-live="polite">1</strong><button type="button" data-inline-plus="${sku}" aria-label="Povećaj količinu ${p?.name||'stavke'}">+</button></div></div>`}
function bindProductQuantityControls(){
 document.querySelectorAll('[data-add-cart]').forEach(button=>{
   const sku=button.dataset.addCart;if(!PRODUCTS[sku]||button.dataset.qtyControlBound==='1')return;
   button.dataset.qtyControlBound='1';button.insertAdjacentHTML('afterend',inlineQtyControlHtml(sku));
 });
 document.querySelectorAll('[data-inline-minus]').forEach(b=>b.addEventListener('click',()=>changeCartQuantity(b.dataset.inlineMinus,-1)));
 document.querySelectorAll('[data-inline-plus]').forEach(b=>b.addEventListener('click',()=>changeCartQuantity(b.dataset.inlinePlus,1)));
 updateProductQuantityControls();
}
function updateProductQuantityControls(){
 const c=getCart();
 document.querySelectorAll('[data-add-cart],[data-mobile-add]').forEach(button=>{
   const sku=button.dataset.addCart||button.dataset.mobileAdd;
   const type=button.hasAttribute('data-mobile-add')?'mobile':'inline';
   const limit=stockLimit(sku),qty=Number(c[sku])||0;
   const inCart=limit>0&&qty>0;
   button.disabled=limit===0;
   button.textContent=limit?'Dodaj u korpu':stockCaption(sku);
   button.classList.toggle('hidden',inCart);
   const control=button.parentElement?.querySelector(`[data-${type}-cart="${sku}"]`);
   if(control){
     control.classList.toggle('hidden',!inCart);
     control.querySelector(`[data-${type}-qty="${sku}"]`).textContent=qty;
     control.querySelector(`[data-${type}-plus="${sku}"]`).disabled=qty>=limit;
   }
 });
}
function addToCart(sku,qty=1,source='product'){
 const next=(getCart()[sku]||0)+qty;
 if(next>stockLimit(sku))return;
 setCartQuantity(sku,next);
 trackAddToCart(sku,qty,source);
 showToast('Dodato u korpu.');
}
function showToast(msg){let t=document.querySelector('.toast');if(!t){t=document.createElement('div');t.className='toast';Object.assign(t.style,{position:'fixed',right:'20px',bottom:'20px',zIndex:100,background:'#0e3f67',color:'#fff',padding:'13px 18px',borderRadius:'14px',boxShadow:'0 14px 35px rgba(0,0,0,.2)',fontWeight:'750'});document.body.appendChild(t)}t.innerHTML=`${msg} <a href="/korpa.html">Otvori korpu →</a>`;t.style.display='block';clearTimeout(window.__toast);window.__toast=setTimeout(()=>t.style.display='none',2200)}
function bindAddButtons(){document.querySelectorAll('[data-add-cart]').forEach(b=>b.addEventListener('click',()=>addToCart(b.dataset.addCart,Number(b.dataset.qty||1),'product_button')))}
function renderCart(){const root=document.querySelector('[data-cart-list]');if(!root)return;const c=getCart();const entries=Object.entries(c).filter(([s,q])=>PRODUCTS[s]&&q>0);if(!entries.length){root.innerHTML='<div class="card"><h2 class="h3">Korpa je prazna.</h2><p class="muted">Dodajte proizvod iz našeg asortimana.</p><a class="btn btn-primary" href="/proizvodi.html">Pogledaj proizvode</a></div>';document.querySelector('[data-cart-summary]').innerHTML='';return}root.innerHTML=entries.map(([sku,q])=>{const p=PRODUCTS[sku],limit=stockLimit(sku);return `<div class="cart-item"><img src="${p.img}" alt=""><div><b>${p.name}</b><div class="muted">${p.detail?p.detail+' · ':''}${fmt(p.price)} / kom</div>${salesMode==='open'&&q>limit?`<p class="muted">${limit?'Smanjite količinu na najviše '+limit+' kom.':STOCK_NOTICE}</p>`:''}<div class="qty" style="margin-top:8px"><button data-minus="${sku}" aria-label="Smanji količinu">−</button><strong>${q}</strong><button data-plus="${sku}" aria-label="Povećaj količinu" ${q>=limit?'disabled':''}>+</button><button class="btn btn-danger btn-small" data-remove="${sku}">Ukloni</button></div></div><strong>${fmt(p.price*q)}</strong></div>`}).join('');root.querySelectorAll('[data-minus]').forEach(b=>b.onclick=()=>{changeCartQuantity(b.dataset.minus,-1,'cart');renderCart()});root.querySelectorAll('[data-plus]').forEach(b=>b.onclick=()=>{changeCartQuantity(b.dataset.plus,1,'cart');renderCart()});root.querySelectorAll('[data-remove]').forEach(b=>b.onclick=()=>{const c=getCart(),sku=b.dataset.remove,qty=Number(c[sku])||0;if(qty)trackRemoveFromCart(sku,qty,'cart_remove');setCartQuantity(sku,0);renderCart()});renderSummary()}
function cartShippingFee(entries){
 if(!shippingPolicy)return null;
 const grams=entries.reduce((sum,[sku,qty])=>sum+shippingPolicy.netGramsBySku[sku]*qty,0);
 return shippingPolicy.tiers.find(tier=>grams<=tier.maxGrams)?.fee??null;
}
function renderSummary(){
 const box=document.querySelector('[data-cart-summary]');
 if(!box)return;
 const cart=getCart(),notice=checkoutNotice(Object.entries(cart));
 if(notice){box.innerHTML=`<div class="notice">${notice}</div>`;return;}
 const goods=cartTotal(cart),shipping=cartShippingFee(Object.entries(cart));
 trackShippingQuote(cart,shipping,'cart');
 box.innerHTML=`<div class="order-box"><h2 class="h3">Pregled porudžbine</h2><div class="order-line"><span>Vrednost robe</span><b>${fmt(goods)}</b></div>
 <div class="order-line"><span>Dostava</span><b>${fmt(shipping)}</b></div><div class="order-total"><span>Ukupno za plaćanje</span><span>${fmt(goods+shipping)}</span></div>
 <a class="btn btn-primary" style="width:100%;margin-top:18px" href="/checkout.html">Nastavi na poručivanje</a><p class="muted" style="font-size:.78rem;margin-bottom:0">Plaćanje pouzećem.</p></div>`;
}
function checkoutNotice(entries){
 if(salesMode==='paused')return SALES_NOTICE;
 if(salesMode!=='open')return STOCK_CHECK_FAILED;
 if(entries.some(([sku,qty])=>qty>stockLimit(sku)))return 'Prilagodite količinu ili uklonite nedostupne stavke iz korpe.';
 if(entries.reduce((sum,[,qty])=>sum+qty,0)>50)return 'Možete poručiti najviše 50 pakovanja po porudžbini.';
 if(cartShippingFee(entries)===null)return 'Smanjite količinu u korpi da bismo mogli da obračunamo dostavu.';
 return '';
}
function cartFingerprint(entries){return entries.map(([sku,q])=>`${sku}:${q}`).sort().join('|')}
function makeSubmissionId(){const d=new Date(),date=`${d.getFullYear()}${String(d.getMonth()+1).padStart(2,'0')}${String(d.getDate()).padStart(2,'0')}`;let token='';if(window.crypto?.randomUUID)token=crypto.randomUUID();else if(window.crypto?.getRandomValues){const a=new Uint32Array(4);crypto.getRandomValues(a);token=Array.from(a,x=>x.toString(16).padStart(8,'0')).join('-')}else token=`${Date.now().toString(36)}-${Math.random().toString(36).slice(2,12)}`;return `${date}-${token}`}
function getSubmissionId(fingerprint){try{const saved=JSON.parse(sessionStorage.getItem('at_pending_order')||'null');if(saved?.id&&saved?.fingerprint===fingerprint)return saved.id}catch(e){}const id=makeSubmissionId();try{sessionStorage.setItem('at_pending_order',JSON.stringify({id,fingerprint}))}catch(e){}return id}
function clearSubmissionId(){try{sessionStorage.removeItem('at_pending_order')}catch(e){}}
function setOrderStatus(el,message,type=''){if(!el)return;el.textContent=message;el.className=`order-status${type?' '+type:''}`}
function renderCheckout(){
 const root=document.querySelector('[data-checkout-summary]'),form=document.querySelector('[data-order-form]');if(!root||!form)return;
 const c=getCart(),entries=Object.entries(c);
 if(!entries.length){root.innerHTML='<div class="notice">Korpa je prazna. <a href="/proizvodi.html">Vratite se na proizvode.</a></div>';return;}
 const notice=checkoutNotice(entries);
 let pending;
 try{pending=JSON.parse(sessionStorage.getItem('at_pending_order')||'null');}catch{}
 const shipping=cartShippingFee(entries);
 if(shipping===null||notice&&!(pending?.id&&pending.fingerprint===cartFingerprint(entries))){
  root.innerHTML=`<div class="notice">${notice} <a href="/korpa.html">Nazad u korpu.</a></div>`;return;
 }
 form.classList.remove('hidden');
 const t=cartTotal(c),total=t+shipping;
 trackCheckoutCommerce(c,shipping);
 if(META_ENABLED&&getMarketingConsent()==='granted'&&sessionOnce(`meta_checkout:${cartFingerprint(entries)}`))metaEvent('InitiateCheckout',metaCommerceParams(entries,t));
 root.innerHTML=`<div class="checkout-summary"><h3 class="h3">Vaša porudžbina</h3><p class="muted">Broj porudžbine biće dodeljen nakon uspešnog slanja.</p>${entries.map(([sku,q])=>`<div class="order-line"><span>${PRODUCTS[sku].name} × ${q}</span><b>${fmt(PRODUCTS[sku].price*q)}</b></div>`).join('')}<div class="order-line"><span>Dostava</span><b>${fmt(shipping)}</b></div><div class="order-total"><span>Ukupno za plaćanje</span><span>${fmt(total)}</span></div></div>`;
 const address=form.querySelector('[name="Adresa"]'),addressLabel=document.querySelector('[data-address-label]'),addressField=document.querySelector('[data-address-field]'),deliveryRadios=form.querySelectorAll('[name="Nacin isporuke"]'),parcelNote=document.querySelector('[data-parcel-note]');
 function syncDelivery(){const method=form.querySelector('[name="Nacin isporuke"]:checked')?.value||'Dostava na adresu',parcel=method==='Paketomat';if(address){address.required=!parcel;address.placeholder='Ulica i broj';if(parcel)address.value=''}if(addressLabel)addressLabel.textContent='Adresa i broj *';if(addressField)addressField.classList.toggle('hidden',parcel);if(parcelNote)parcelNote.classList.toggle('hidden',!parcel)}
 const shippingTier=()=>form.querySelector('[name="Nacin isporuke"]:checked')?.value==='Paketomat'?'parcel_locker':'address';
 const trackDelivery=()=>gaPageOnce('shipping_tier:'+shippingTier(),'add_shipping_info',{...checkoutEventParams(c,shipping),shipping_tier:shippingTier()});
 deliveryRadios.forEach(r=>r.addEventListener('change',()=>{syncDelivery();trackDelivery()}));syncDelivery();
 form.addEventListener('invalid',()=>gaPageOnce('checkout_validation_error','checkout_validation_error',{stage:'checkout'}),true);
 const button=form.querySelector('[data-order-submit]')||form.querySelector('[type="submit"]'),hint=document.querySelector('[data-checkout-hint]'),status=document.querySelector('[data-order-status]');
 button.textContent='Naruči uz obavezu plaćanja - pouzećem';if(hint)hint.textContent=`Klikom na dugme potvrđujete porudžbinu i obavezu plaćanja ukupnog iznosa ${fmt(total)}. Dostava je ${fmt(shipping)}.`;
 form.addEventListener('submit',async e=>{
   e.preventDefault();if(form.dataset.submitting==='1')return;
   const fingerprint=cartFingerprint(entries),submissionId=getSubmissionId(fingerprint),method=form.querySelector('[name="Nacin isporuke"]:checked')?.value||'Dostava na adresu';
   const payload={submissionId,printedReceiptCopy:form.querySelector('[name="printedReceiptCopy"]')?.checked===true,shippingQuote:shipping,customer:{firstName:form.querySelector('[name="Ime"]').value.trim(),lastName:form.querySelector('[name="Prezime"]').value.trim(),email:form.querySelector('[name="email"]').value.trim(),phone:form.querySelector('[name="Telefon"]').value.trim()},delivery:{method,address:method==='Dostava na adresu'?(address?.value.trim()||''):'',postalCode:form.querySelector('[name="Postanski broj"]').value.trim(),city:form.querySelector('[name="Mesto"]').value.trim(),note:form.querySelector('[name="Napomena"]').value.trim()},items:entries.map(([sku,qty])=>({sku,qty}))};
   const attribution=readMarketingAttribution();if(attribution)payload.attribution=attribution;
   form.dataset.submitting='1';button.disabled=true;
    if(gaAllowed())try{trackDelivery();gaEvent('checkout_submit',{...checkoutEventParams(c,shipping),shipping_tier:shippingTier()})}catch{}
    let failureReason='network_or_security';
    const oldText=button.textContent;button.textContent='Porudžbina se šalje…';setOrderStatus(status,'Šaljemo porudžbinu. Molimo sačekajte…','sending');
   try{
     const response=await fetch(ORDER_ENDPOINT,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),credentials:'omit'});let data={};try{data=await response.json()}catch(err){}
     if(!response.ok||!data.ok||!data.orderId){
        failureReason=checkoutFailureReason(data.code,response.status);
       if(['PRODUCT_UNAVAILABLE','SALES_PAUSED','STOCK_UNKNOWN','SHIPPING_QUOTE_CHANGED'].includes(data.code))clearSubmissionId();
       throw new Error(data.error||'Porudžbina nije potvrđena od servera. Molimo pokušajte ponovo.');
     }
     try{sessionStorage.setItem('at_last_order_id',data.orderId)}catch(e){}
     const pendingStored=storePendingPurchase(data,entries);storeMetaPurchase(data,entries);
      const tracking=pendingStored?trackPendingPurchase(data.orderId):Promise.resolve(false);
     localStorage.removeItem('at_cart');clearSubmissionId();setOrderStatus(status,`Porudžbina ${data.orderId} je uspešno primljena.`,'success-message');
      clearSmartCartUsed();
      // Never block the accepted order on analytics. The thank-you page retries the same transaction ID if the tag callback did not run.
      if(pendingStored)await Promise.race([tracking,new Promise(resolve=>setTimeout(resolve,800))]);
      window.location.href=`/hvala.html?order=${encodeURIComponent(data.orderId)}`;
   }catch(err){gaEvent('checkout_error',{reason:failureReason,stage:'checkout'});console.error('Order submit failed',err);setOrderStatus(status,err?.message||'Došlo je do greške. Molimo pokušajte ponovo.','error');form.dataset.submitting='0';button.disabled=false;button.textContent=oldText;}
 });
}

function setupMobileOrderBar(){
 const path=location.pathname||'/';
 const generalShopPaths=new Set(['/','/index.html','/proizvodi.html','/solana-nin.html']);
 const isProductDetail=path.startsWith('/proizvodi/');
 if(!generalShopPaths.has(path)&&!isProductDetail)return;
 const bar=document.createElement('div');bar.className='mobile-order-bar';
 const sku=document.body.dataset.productSku;const p=sku?PRODUCTS[sku]:null;
 if(p&&!stockLimit(sku)){bar.innerHTML=`<div class="mobile-order-copy"><b>${stockCaption(sku)}</b></div><a class="btn btn-primary" href="/proizvodi.html">Proizvodi</a>`;}
 else if(p){bar.innerHTML=`<div class="mobile-order-copy"><b>${fmt(p.price)}</b><small>${p.name}</small></div><div class="mobile-order-action"><button class="btn btn-primary" data-mobile-add="${p.sku}">Dodaj u korpu</button><div class="mobile-cart-control hidden" data-mobile-cart="${p.sku}"><button type="button" data-mobile-minus="${p.sku}" aria-label="Smanji količinu ${p.name}">−</button><strong data-mobile-qty="${p.sku}" aria-live="polite">1</strong><button type="button" data-mobile-plus="${p.sku}" aria-label="Povećaj količinu ${p.name}">+</button><span>u korpi</span></div></div>`;bar.querySelector('[data-mobile-add]').onclick=()=>addToCart(p.sku,1,'mobile_sticky');bar.querySelector('[data-mobile-minus]').onclick=()=>changeCartQuantity(p.sku,-1);bar.querySelector('[data-mobile-plus]').onclick=()=>changeCartQuantity(p.sku,1)}
 else if(!Object.keys(checkoutLimits).some(stockLimit)){bar.innerHTML='<div class="mobile-order-copy"><b>Prodajni asortiman</b></div><a class="btn btn-primary" href="/proizvodi.html">Proizvodi</a>';}
 else{bar.innerHTML=`<div class="mobile-order-copy"><b>Poručite online</b><small>Plaćanje pouzećem</small></div><a class="btn btn-primary" href="/proizvodi.html">Poruči</a>`}
 document.body.classList.add('has-mobile-order-bar');document.body.appendChild(bar)
}

function showThankYouOrder(){const el=document.querySelector('[data-order-id]');if(!el)return;let id=new URLSearchParams(location.search).get('order');if(!id||id==='undefined'||id==='null'){try{id=sessionStorage.getItem('at_last_order_id')||''}catch(e){id=''}}if(id&&id!=='undefined'&&id!=='null'){el.textContent=id;document.querySelector('[data-order-id-wrap]')?.classList.remove('hidden')}}
const toggle=document.querySelector('.nav-toggle'),links=document.querySelector('.nav-links');
if(toggle&&links){
 const setNavOpen=open=>{links.classList.toggle('open',open);toggle.setAttribute('aria-expanded',String(open));toggle.setAttribute('aria-label',open?'Zatvori meni':'Otvori meni');toggle.textContent=open?'×':'☰'};
 toggle.onclick=e=>{e.stopPropagation();setNavOpen(!links.classList.contains('open'))};
 document.addEventListener('click',e=>{if(links.classList.contains('open')&&!links.contains(e.target))setNavOpen(false)});
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&links.classList.contains('open')){setNavOpen(false);toggle.focus()}});
 links.querySelectorAll('a').forEach(a=>a.addEventListener('click',()=>setNavOpen(false)));
}
document.querySelectorAll('[data-year]').forEach(x=>x.textContent=new Date().getFullYear());applyPromoDisplay();setupAnalyticsConsent();updateCartCount();showThankYouOrder();trackPageCommerce();trackPendingPurchase();
async function setupShop(){
 const path=location.pathname;
 if(!document.querySelector('[data-add-cart],[data-cart-list],[data-order-form]')&&path!=='/solana-nin.html')return;
 await loadCheckoutAvailability();
 bindAddButtons();setupMobileOrderBar();bindProductQuantityControls();renderCart();renderCheckout();
}
setupShop();

/* v3.16.0 — Solana Nin film modal on homepage */
(function(){
  const modal=document.querySelector('[data-solana-video-modal]');
  const openBtn=document.querySelector('[data-solana-video-open]');
  if(!modal||!openBtn) return;
  const closeBtn=modal.querySelector('[data-solana-video-close]');
  const video=modal.querySelector('[data-solana-video]');
  let lastFocus=null;

  function closeModal(reset=true){
    if(modal.hidden) return;
    if(video){
      video.pause();
      if(reset){ try{ video.currentTime=0; }catch(e){} }
    }
    modal.hidden=true;
    modal.setAttribute('aria-hidden','true');
    document.body.classList.remove('solana-video-modal-open');
    if(lastFocus&&typeof lastFocus.focus==='function') lastFocus.focus();
  }

  function openModal(){
    lastFocus=document.activeElement;
    modal.hidden=false;
    modal.setAttribute('aria-hidden','false');
    document.body.classList.add('solana-video-modal-open');
    if(closeBtn) closeBtn.focus();
    if(video){
      try{ video.currentTime=0; }catch(e){}
      const playPromise=video.play();
      if(playPromise&&typeof playPromise.catch==='function') playPromise.catch(()=>{});
    }
  }

  openBtn.addEventListener('click',openModal);
  if(closeBtn) closeBtn.addEventListener('click',()=>closeModal());
  modal.addEventListener('click',(e)=>{ if(e.target===modal) closeModal(); });
  document.addEventListener('keydown',(e)=>{ if(e.key==='Escape'&&!modal.hidden) closeModal(); });
  if(video) video.addEventListener('ended',()=>closeModal(false));
})();
