import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import {createRequire} from 'node:module';
import {harness} from './helpers/local-delivery-harness.mjs';

const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_MODULE_PATH||'playwright');
const assets=path.resolve('.web-dist');
const server=http.createServer((request,response)=>{
 const url=new URL(request.url,'http://localhost');
 const file=path.join(assets,url.pathname==='/'?'index.html':url.pathname);
 if(!file.startsWith(assets+path.sep)){response.writeHead(403).end();return;}
 const contentTypes={'.html':'text/html','.js':'application/javascript','.css':'text/css'};
 try{const data=fs.readFileSync(file);response.writeHead(200,{'Content-Type':contentTypes[path.extname(file)]||'application/octet-stream'}).end(data);}
 catch{response.writeHead(404).end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const local='http://127.0.0.1:'+server.address().port;
let browser;
try{
 browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_EXECUTABLE});
 for(const width of [1440,390]){
  const h=harness();
  Object.assign(h.ctx.env,{CHECKOUT_SKUS:'10086,10012,10306',TURNSTILE_SITE_KEY:'synthetic',TURNSTILE_SECRET_KEY:'synthetic',SECURITY_PEPPER:'synthetic'});
  for(const file of ['cloudflare-d1-checkout-availability-v1.sql','cloudflare-d1-admin-availability-v1.sql'])h.sql.exec(fs.readFileSync(file,'utf8'));
  h.sql.exec("UPDATE checkout_intake SET mode='open';");
  for(const sku of ['10086','10012','10306','10307','10240'])h.sql.prepare("INSERT INTO checkout_stock VALUES (?,'available',1,'2099-01-01','SYNTHETIC')").run(sku);

  const page=await browser.newPage({viewport:{width,height:900}});
  // No traffic or personal data leaves this synthetic browser.
  await page.addInitScript(()=>{
   const dl=[];const push=dl.push.bind(dl);
   dl.push=(args)=>{
    if(args[0]==='event'){
     const events=JSON.parse(sessionStorage.getItem('test_ga_events')||'[]');
     const [,,params]=args;
     events.push({name:args[1],params});sessionStorage.setItem('test_ga_events',JSON.stringify(events));
     if(typeof params?.event_callback==='function')setTimeout(params.event_callback,0);
    }
    return push(args);
   };window.dataLayer=dl;
  });
  const gaEvents=()=>page.evaluate(()=>JSON.parse(sessionStorage.getItem('test_ga_events')||'[]'));
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.route('https://**/*',async route=>{
   const request=route.request(),url=new URL(request.url());
   if(url.hostname==='www.googletagmanager.com')return route.fulfill({contentType:'application/javascript',body:'/* synthetic GA tag */'});
   if(url.hostname==='challenges.cloudflare.com')return route.fulfill({contentType:'application/javascript',body:"window.turnstile={render(el, options){options.callback('synthetic'); return 'widget';}};"});
   if(url.hostname!=='adriatic-trade-orders.lakifinance.workers.dev')return route.abort();
   const headers={Origin:'https://adriatictrade.rs','Content-Type':'application/json','CF-Connecting-IP':'192.0.2.1'};
   const body=request.postData()||undefined;
   const response=await h.ctx.run(new Request(url,{method:request.method(),headers,body}));
   await route.fulfill({status:response.status,headers:{...Object.fromEntries(response.headers),'Access-Control-Allow-Origin':'*'},body:Buffer.from(await response.arrayBuffer())});
  });

  await page.goto(local+'/');
  await page.locator('[data-add-cart="10086"]:enabled').waitFor();
  assert.equal(await page.locator('[data-add-cart]:enabled').count(),3);
  assert.equal(await page.locator('.bundles-section').count(),0);
  assert.doesNotMatch(await page.locator('.topbar').textContent(),/\d+ RSD/);
  assert.equal(await page.locator('script[src*="googletagmanager"]').count(),0);
  await page.locator('[data-analytics-only]').click();
  assert.equal(await page.evaluate(()=>localStorage.getItem('at_analytics_consent')),'granted');
  await page.goto(local+'/proizvodi.html');
  await page.locator('[data-add-cart="10306"]:enabled').waitFor();
  assert.equal(await page.locator('[data-add-cart]:enabled').count(),3);
  assert.equal(await page.locator('.bundles-section').count(),0);
  assert.doesNotMatch(await page.locator('.topbar').textContent(),/\d+ RSD/);
  for(const sku of ['10307','10240']){
   assert.equal(await page.locator('[data-add-cart="'+sku+'"]').innerText(),'Nema na stanju');
  }

  h.sql.exec("UPDATE checkout_stock SET remaining=60 WHERE sku='10306'");
  await page.evaluate(()=>localStorage.setItem('at_cart',JSON.stringify({'10306':32})));
  await page.goto(local+'/korpa.html');
  await page.locator('[data-cart-summary]').getByText('1.247 RSD',{exact:true}).waitFor();
  await page.locator('[data-plus="10306"]').click();
  assert.equal(await page.locator('[data-cart-list] .qty strong').innerText(),'33');
  await page.evaluate(()=>localStorage.setItem('at_cart',JSON.stringify({'10306':49})));
  await page.goto(local+'/korpa.html');
  await page.locator('[data-plus="10306"]:enabled').waitFor();
  await page.locator('[data-plus="10306"]').click();
  assert.equal(await page.locator('[data-cart-list] .qty strong').innerText(),'50');
  assert.equal(await page.locator('[data-plus="10306"]').isDisabled(),true);
  await page.locator('[data-cart-summary]').getByText('1.436 RSD',{exact:true}).waitFor();
  await page.evaluate(()=>localStorage.setItem('at_cart',JSON.stringify({'10306':50,'10086':1})));
  await page.goto(local+'/korpa.html');
  await page.getByText('Možete poručiti najviše 50 pakovanja po porudžbini.').waitFor();
  h.sql.exec("UPDATE checkout_stock SET remaining=10 WHERE sku='10306'");
  await page.evaluate(()=>localStorage.setItem('at_cart',JSON.stringify({'10306':9})));
  await page.goto(local+'/korpa.html');
  await page.locator('[data-cart-summary]').getByText('873 RSD',{exact:true}).waitFor();
  await page.getByRole('link',{name:'Nastavi na poručivanje'}).click();
  await page.locator('[data-order-form]').waitFor();
  await page.locator('[data-checkout-summary]').getByText('873 RSD',{exact:true}).waitFor();
  assert.equal(await page.locator('[data-checkout-summary] .order-total span').last().innerText(),
   new Intl.NumberFormat('sr-RS').format(3564)+' RSD');
  await page.evaluate(()=>localStorage.removeItem('at_cart'));
  h.sql.exec("UPDATE checkout_stock SET remaining=1 WHERE sku='10306'");

  await page.goto(local+'/proizvodi/cvet-soli-100g.html');
  const add=page.locator(width===390?'[data-mobile-add="10086"]':'[data-add-cart="10086"]');
  await add.click();
  assert.equal(await page.locator('[data-inline-plus="10086"]').isDisabled(),true);
  await page.goto(local+'/proizvodi.html');
  for(const sku of ['10012','10306'])await page.locator('[data-add-cart="'+sku+'"]').click();

  await page.evaluate(()=>localStorage.setItem('at_cart',JSON.stringify({...JSON.parse(localStorage.at_cart),'PKT-PROBA':1})));
  await page.goto(local+'/korpa.html');
  await page.getByText('Prilagodite količinu ili uklonite nedostupne stavke iz korpe.').waitFor();
  assert.equal(await page.locator('a[href="/checkout.html"]').count(),0);
  await page.locator('[data-remove="PKT-PROBA"]').click();
  await page.locator('[data-cart-summary]').getByText('438 RSD',{exact:true}).waitFor();
  assert.equal(await page.locator('.free-progress,.smart-topup').count(),0);
  await page.getByRole('link',{name:'Nastavi na poručivanje'}).click();
  const form=page.locator('[data-order-form]');
  await form.waitFor();
  await page.locator('[data-checkout-summary]').getByText('438 RSD',{exact:true}).waitFor();
  assert.equal(await page.locator('[data-checkout-summary] .order-total span').last().innerText(),
   new Intl.NumberFormat('sr-RS').format(2137)+' RSD');
  for(const [field,value] of Object.entries({'Ime':'Test','Prezime':'Kupac','email':'test@example.com','Telefon':'060000000','Adresa':'Test 1','Postanski broj':'21000','Mesto':'Novi Sad'})){
   await form.locator('[name="'+field+'"]').fill(value);
  }
  const address=form.locator('[name="Adresa"]');
  await form.locator('[name="Nacin isporuke"][value="Paketomat"]').check();
  assert.equal(await address.isVisible(),true);
  assert.equal(await address.inputValue(),'Test 1');
  assert.equal(await address.evaluate(el=>el.required),true);
  await address.fill('');
  assert.equal(await address.evaluate(el=>el.validity.valueMissing),true);
  await address.fill('Test 1');
  await form.locator('[name="Nacin isporuke"][value="Dostava na adresu"]').check();
  assert.equal(await address.inputValue(),'Test 1');
  await form.locator('[name="Nacin isporuke"][value="Paketomat"]').check();
  assert.equal(await address.inputValue(),'Test 1');
  const copy=form.getByRole('checkbox',{name:/Želim i štampanu kopiju/});
  assert.equal(await copy.isChecked(),false);
  assert.equal(await copy.evaluate(el=>el.required),false);
  if(width===390)await copy.check();
  await form.getByRole('checkbox',{name:/Pročitao/}).check();
  await form.locator('[data-order-submit]').click();
  await page.waitForURL('**/hvala.html?order=*');
  const events=await gaEvents();
  for(const name of ['view_item_list','view_item','add_to_cart','view_cart','begin_checkout','view_shipping_cost','add_shipping_info','checkout_submit','purchase'])assert.ok(events.some(e=>e.name===name),'missing '+name);
  const purchases=events.filter(e=>e.name==='purchase');
  assert.equal(purchases.length,1);
  assert.equal(purchases[0].params.currency,'RSD');
  assert.equal(purchases[0].params.value,1699);
  assert.equal(purchases[0].params.shipping,438);
  assert.equal(purchases[0].params.order_total,2137);
  assert.doesNotMatch(JSON.stringify(events),/test@example\.com|060000000|Test 1/);
  await page.reload();
  assert.equal((await gaEvents()).filter(e=>e.name==='purchase').length,1);
  const orders=h.sql.prepare('SELECT shipping,total,address,delivery_method FROM orders').all();
  assert.equal(orders.length,1);
  assert.equal(orders[0].shipping,438);
  assert.equal(orders[0].delivery_method,'Paketomat');
  assert.equal(orders[0].address,'Test 1');
  assert.equal(orders[0].total,2137);
  assert.equal(h.state.emails.length,2);
  assert.equal(h.sql.prepare("SELECT note FROM order_events WHERE event_type='receipt_delivery'").get().note,
    width===390?'E-mail i štampana kopija':'E-mail');

  await page.goto(local+'/proizvodi.html');
  await page.locator('[data-add-cart="10086"]').filter({hasText:'Nema na stanju'}).waitFor();
  assert.equal(await page.locator('[data-add-cart]:enabled').count(),0);
  h.sql.exec("UPDATE checkout_intake SET mode='paused'");
  await page.goto(local+'/proizvodi.html');
  await page.getByRole('button',{name:'Poručivanje je pauzirano'}).first().waitFor();
  assert.deepEqual(errors,[]);
  await page.close();
  console.log('PASS storefront '+width+'px: three products, no bundles, retired cart items, checkout, sold-out and paused state');
 }
}finally{
 await browser?.close();
 await new Promise(resolve=>server.close(resolve));
}
