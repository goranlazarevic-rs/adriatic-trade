import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {harness,schedule} from './helpers/local-delivery-harness.mjs';

const require=createRequire(import.meta.url),{chromium}=require(process.env.PLAYWRIGHT_MODULE_PATH||'playwright');
const root=process.cwd(),apiHost='adriatic-trade-orders.lakifinance.workers.dev';
const pdf=kind=>fs.readFileSync('tests/fixtures/fiscal-qr-'+kind+'.base64','utf8').trim();
const server=http.createServer((req,res)=>{
 const file=path.join(root,new URL(req.url,'http://localhost').pathname);
 if(!file.startsWith(root+path.sep)){res.writeHead(403).end();return;}
 try{res.setHeader('Content-Type',/\.m?js$/.test(file)?'application/javascript':file.endsWith('.css')?'text/css':file.endsWith('.html')?'text/html':'image/png');res.end(fs.readFileSync(file));}
 catch{res.writeHead(404).end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage','--no-zygote','--single-process','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--in-process-gpu']}:{})});
try{
 for(const [width,payment] of [[1440,'Lična dostava — IPS pri preuzimanju'],[390,'Lična dostava — uplata na račun (NBS IPS QR)'],[320,'Lična dostava — IPS na račun']]){
  const h=harness();h.ctx.env.FIRST_SALE_MODE='manual-minimax';
  const id=await h.add('AT-20261223-QRTEST',{local:true,status:'confirmed',payment,operations:{localDelivery:{...schedule,scheduledAt:"2026-12-23T08:00:00Z"}}});
  const before=await h.get(id);
  assert.equal(before.total,598);
  const beforeEmails=h.state.emails.length,requests=[],errors=[];
  let kind='pos';
  const page=await browser.newPage({viewport:{width,height:1000}});
  page.on('pageerror',error=>errors.push(error.message));page.on('dialog',d=>d.accept());
  await page.route('https://**/*',async route=>{
   const r=route.request(),u=new URL(r.url());
   if(u.hostname!==apiHost)return route.abort();
   requests.push({method:r.method(),path:u.pathname});
   const headers={...r.headers()};delete headers.origin;headers.Origin='https://adriatictrade.rs';
   if(u.pathname==='/admin/orders/'+id+'/fiscal-import'){
    assert.equal(r.method(),'GET');
    return route.fulfill({status:200,headers:{'Access-Control-Allow-Origin':'*','Content-Type':'application/json'},body:JSON.stringify({ok:true,pdf:{filename:'synthetic-qr.pdf',data:pdf(kind)}})});
   }
   const response=await h.ctx.run(new Request(r.url(),{method:r.method(),headers,...(['GET','HEAD'].includes(r.method())?{}:{body:r.postDataBuffer()})}));
   if(u.pathname==='/admin/orders/'+id&&response.ok){
    const data=await response.json();data.order.minimaxSaleDraft={status:'verified',connected:true,reference:'WEBSHOP:'+id,link:null};
    return route.fulfill({status:response.status,headers:{...Object.fromEntries(response.headers),'Access-Control-Allow-Origin':'*'},body:JSON.stringify(data)});
   }
   return route.fulfill({status:response.status,headers:{...Object.fromEntries(response.headers),'Access-Control-Allow-Origin':'*'},body:Buffer.from(await response.arrayBuffer())});
  });
  await page.addInitScript(()=>sessionStorage.setItem('at_admin_token','synthetic-admin-token-for-tests-only'));
  await page.goto('http://127.0.0.1:'+server.address().port+'/admin.html');
  const fiscal=page.locator('[data-fiscal-form]'),message=fiscal.locator('[data-fiscal-import-message]'),pull=fiscal.locator('[data-fiscal-import]'),receipt=fiscal.locator('[name="receipt"]');
  await pull.waitFor();
  const click=async locator=>{await locator.evaluate(el=>el.scrollIntoView({behavior:'instant',block:'center'}));await locator.click();};
  // A POS instant payment is NOT an NBS invoice QR transfer, even at handover.
  await click(pull);await message.filter({hasText:'očekuje se „Prenos na račun“'}).waitFor();
  assert.match(await message.textContent(),/Instant plaćanje/);
  assert.equal(await fiscal.locator('[name="pfrNumber"]').inputValue(),'');
  assert.equal(await receipt.evaluate(input=>input.files.length),0);
  kind='transfer';
  await click(pull);await message.filter({hasText:'Očitano: Prenos na račun'}).waitFor();
  assert.equal(await fiscal.locator('[name="pfrNumber"]').inputValue(),'TEST0001-TEST0002-904');
  assert.match(await fiscal.locator('[name="issuedAt"]').inputValue(),/^2026-12-23T10:00(?::00)?$/);
  assert.equal(Number(await fiscal.locator('[name="amount"]').inputValue()),598);
  assert.equal(await receipt.evaluate(async input=>btoa(String.fromCharCode(...new Uint8Array(await input.files[0].arrayBuffer())))),pdf('transfer'));
  // The same rule applies to an original selected from disk.
  await receipt.setInputFiles({name:'synthetic-pos.pdf',mimeType:'application/pdf',buffer:Buffer.from(pdf('pos'),'base64')});
  await click(fiscal.locator('[data-fiscal-read]'));await message.filter({hasText:'očekuje se „Prenos na račun“'}).waitFor();
  assert.equal(await fiscal.locator('[name="pfrNumber"]').inputValue(),'');
  await receipt.setInputFiles({name:'synthetic-transfer.pdf',mimeType:'application/pdf',buffer:Buffer.from(pdf('transfer'),'base64')});
  await click(fiscal.locator('[data-fiscal-read]'));await message.filter({hasText:'Očitano: Prenos na račun'}).waitFor();
  assert.equal(await fiscal.locator('[name="pfrNumber"]').inputValue(),'TEST0001-TEST0002-904');
  for(const name of ['confirmed','originalUnchanged','advanceResolved'])assert.equal(await fiscal.locator('[name="'+name+'"]').isChecked(),false);
  assert.equal(requests.filter(r=>r.method==='POST').length,0);
  assert.equal(requests.filter(r=>r.path.endsWith('/fiscal-import')).length,2);
  assert.equal(h.sql.prepare('SELECT count(*) n FROM fiscal_documents').get().n,0);
  assert.equal(h.receiptFiles.size,0);assert.equal(h.state.emails.length,beforeEmails);assert.deepEqual(await h.get(id),before);
  assert.deepEqual(errors,[]);
  await page.close();console.log('PASS fiscal QR '+width+'px: transfer accepted, POS rejected, original unchanged, imported and uploaded PDF, no mutations or email');
 }
}finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
