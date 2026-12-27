import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {harness,today} from './helpers/local-delivery-harness.mjs';

// Optional integration test: Playwright must be installed. All Worker requests run
// against isolated SQLite/R2 and captured emails; every other external URL is blocked.
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_MODULE_PATH||'playwright');
const artifactDir=process.env.QA_ARTIFACT_DIR;
if(artifactDir)fs.mkdirSync(artifactDir,{recursive:true});
const root=process.cwd();
const server=http.createServer((req,res)=>{
  const file=path.join(root,new URL(req.url,'http://localhost').pathname);
  if(!file.startsWith(root+path.sep)){res.writeHead(403).end();return;}
  try{res.setHeader('Content-Type',file.endsWith('.js')?'application/javascript':file.endsWith('.css')?'text/css':file.endsWith('.html')?'text/html':'application/octet-stream');res.end(fs.readFileSync(file));}catch{res.writeHead(404).end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const options={headless:true};
if(process.env.CHROMIUM_EXECUTABLE){options.executablePath=process.env.CHROMIUM_EXECUTABLE;options.args=['--no-sandbox','--disable-dev-shm-usage','--no-zygote','--single-process','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--in-process-gpu'];}
const results=[];
try{
 for(const [mode,width,height]of[['ips-offline-desktop',1440,1000],['bank-transfer-mobile',390,844],['ips-at-handover-mobile',390,844],['pickup-sombor-mobile',390,844]]){
  const h=harness(),id=await h.add('AT-20261010-654321',{local:false});h.state.qr='error';
  const pickup=mode.startsWith('pickup');
  if(pickup){h.ctx.env.WEBSHOP_ADVANCE_DISABLED='yes';h.sql.prepare("UPDATE orders SET city='Sombor',postal_code='25000',address='Test adresa 12' WHERE id=?").run(id);}
  const browser=await chromium.launch(options);
  try{
   const page=await browser.newPage({viewport:{width,height}}),errors=[],calls=[];
   page.on('pageerror',error=>errors.push(error.message));page.on('dialog',dialog=>dialog.accept());
   await page.route('https://**/*',async route=>{
    const r=route.request(),url=new URL(r.url());
    if(url.href==='https://adriatictrade.rs/assets/img/adriatic-trade-logo-header.png')return route.fulfill({contentType:'image/png',body:fs.readFileSync('assets/img/adriatic-trade-logo-header.png')});
    if(url.hostname!=='adriatic-trade-orders.lakifinance.workers.dev')return route.abort();
    calls.push({path:url.pathname,method:r.method()});
    const headers={...r.headers(),Origin:'https://adriatictrade.rs'};delete headers.origin;
    const response=await h.ctx.run(new Request(r.url(),{method:r.method(),headers,...(['GET','HEAD'].includes(r.method())?{}:{body:r.postDataBuffer()})}));
    await route.fulfill({status:response.status,headers:{...Object.fromEntries(response.headers),'Access-Control-Allow-Origin':'*'},body:Buffer.from(await response.arrayBuffer())});
   });
   await page.addInitScript(()=>sessionStorage.setItem('at_admin_token','synthetic-admin-token-for-tests-only'));
   await page.goto(`http://127.0.0.1:${server.address().port}/admin.html`);
    if(mode.endsWith('desktop')){
     await page.evaluate(()=>{
      const realOpen=window.open;
      window.open=()=>{
       window.open=realOpen;
       return {document:{title:'',body:{}},closed:false,location:{replace(url){window.testDispatchNoteUrl=url}},close(){}};
      };
     });
     await page.getByText('Otpremnica / priprema dokumenata za pregled',{exact:true}).click();
     await page.getByRole('button',{name:'Štampaj otpremnicu',exact:true}).click();
     await page.waitForFunction(()=>Boolean(window.testDispatchNoteUrl));
     const pdf=await page.evaluate(async()=>{
      const response=await fetch(window.testDispatchNoteUrl);
      const firstPage=await response.text();
      return {type:response.headers.get('Content-Type'),header:firstPage.slice(0,8),pageSize:firstPage.match(/\/MediaBox \[[^\]]+\]/)?.[0]};
     });
     assert.equal(pdf.type,'application/pdf');
     assert.match(pdf.header,/^%PDF-/);
     assert.match(pdf.pageSize,/595\.2.*841\.8/);
     assert.equal(calls.filter(call=>call.method==='POST').length,0);
    }
   if(pickup){
    await page.getByRole('button',{name:'Odobri lično preuzimanje u Novom Sadu',exact:true}).waitFor();
    assert.equal(await page.locator('[data-local-delivery]').count(),0);
    await page.locator('[data-local-pickup]').click();
    await page.locator('[data-admin-detail] .notice').filter({hasText:'Lično preuzimanje u Novom Sadu je odobreno.'}).first().waitFor();
    assert.equal(await page.locator('[data-print-label]').count(),0);
   }else{
    await page.locator('[data-local-delivery]').click();
    await page.locator('[data-local-payment="bank_transfer"]').waitFor();
   }
   assert.equal((await h.get(id)).shipping,0);assert.equal((await h.get(id)).total,598);
   assert.equal(await page.locator('[data-local-payment="cash"]').count(),0);
   const atHandover=mode.startsWith('ips-at-handover')||pickup;
   if(atHandover&&!pickup){
    await page.getByRole('button',{name:'IPS pri preuzimanju',exact:true}).click();
    await page.getByText(/Ako do otpreme nema uplate/).waitFor();
   }
   if(mode.startsWith('bank')){
    await page.locator('[data-local-payment="bank_transfer"]').click();
    await page.locator('[data-local-payment="bank_transfer"][disabled]').waitFor();
   }
   if(mode.startsWith('bank'))h.state.email='error';
   await page.locator('[data-confirm]').click();await page.locator('[data-local-schedule-form]').waitFor();
   if(mode.startsWith('bank')){
    assert.equal((await h.get(id)).status,'confirmed');
    await page.getByText('Slanje emaila nije potvrđeno.',{exact:true}).waitFor();
    const firstKey=h.state.emailKeys[0];h.state.email='ok';await page.locator('[data-email-retry]').click();
    await page.locator('[data-email-retry]').waitFor({state:'detached'});
    assert.equal(h.state.emailKeys[1],firstKey);assert.equal((await h.get(id)).notifications.length,0);
   }
   assert.equal((await h.get(id)).status,'confirmed');assert.equal((await h.get(id)).operations.paymentStatus,'unpaid');
   const confirmation=h.state.emails[0];assert.equal(confirmation.attachments.length,2);
   if(atHandover){
    assert.match(confirmation.html,/IPS QR kodom pri preuzimanju/);
    assert.doesNotMatch(confirmation.html,/265201031001135831|Poziv na broj/);
    assert.equal(await page.locator('[data-local-payment]').count(),0);
   }else{
    assert.match(confirmation.html,/265201031001135831/);
    assert.match(confirmation.html,/Poziv na broj/);
   }
   assert.doesNotMatch(confirmation.html,/U prilogu je PNG/);
   const scheduled=page.locator('[data-local-schedule-form]');assert.equal(await page.locator('[data-workflow-step="2"] [data-local-schedule-form]').count(),1);
   if(pickup){
    assert.equal(await scheduled.locator('[name="location"]').getAttribute('placeholder'),'Upišite tačno dogovoreno mesto u Novom Sadu');
    assert.equal(await scheduled.locator('[name="location"]').inputValue(),'');
    assert.match(confirmation.html,/Lično preuzimanje u Novom Sadu/);
    assert.doesNotMatch(confirmation.html,/Sombor|Test adresa 12/);
   }
   // Available NBS service for one handover flow; simulated outage for pickup.
   if(mode==='ips-at-handover-mobile')h.state.qr='ok';
   await scheduled.locator('[name="date"]').fill('2099-01-01');await scheduled.locator('[name="timeWindow"]').fill('17:00–19:00');await scheduled.locator('[name="location"]').fill('Test lokacija — Novi Sad');await scheduled.locator('button[type="submit"]').click();
   const delivered=page.locator('[data-local-delivered-form]');await delivered.waitFor();assert.equal(await page.locator('[data-workflow-step="4"] [data-local-delivered-form]').count(),1);
   const scheduleEmail=h.state.emails.at(-1);
   assert.match(scheduleEmail.html,/Test lokacija — Novi Sad/);
   if(atHandover){
    assert.match(scheduleEmail.html,/Uplatu izvršite prilikom preuzimanja robe, a ne unapred/);
    if(pickup){
     assert.match(scheduleEmail.html,/IPS QR trenutno nije dostupan u prilogu/);
     assert.equal(scheduleEmail.attachments,undefined);
    }else{
     assert.equal(scheduleEmail.attachments.length,1);
     assert.ok(scheduleEmail.attachments[0].filename.endsWith('.png'));
     assert.match(scheduleEmail.html,/U prilogu je PNG slika NBS IPS QR koda/);
    }
   }else assert.equal(scheduleEmail.attachments,undefined);
   const resend=page.locator('[data-workflow-step="2"] [data-resend-ips]');
   if(atHandover){
    await page.locator('[data-workflow-nav] [data-workflow-go="2"]').click();
    await resend.waitFor();
    const beforeResend=await h.get(id);const emailCount=h.state.emails.length;
    h.state.qr='ok';
    await resend.click();
    await page.getByText('IPS QR email prihvaćen je za slanje.',{exact:true}).waitFor();
    assert.equal(h.state.emails.length,emailCount+1);
    const resendMail=h.state.emails.at(-1);assert.equal(resendMail.attachments.length,1);
    assert.equal(resendMail.subject,'IPS QR za plaćanje — '+id);
    assert.deepEqual((await h.get(id)).operations,beforeResend.operations);
    assert.equal(await resend.isDisabled(),true);
   }else if(mode.startsWith('bank'))assert.equal(await resend.count(),0);
   await page.locator('[data-workflow-nav] [data-workflow-go="4"]').click();
   const before=calls.filter(c=>c.path.endsWith('/local-delivered')).length;
   await delivered.locator('button[type="submit"]').click();assert.equal(calls.filter(c=>c.path.endsWith('/local-delivered')).length,before);assert.equal((await h.get(id)).operations.paymentStatus,'unpaid');
   await delivered.locator('[name="remittanceDate"]').fill(today);await delivered.locator('[name="paymentReference"]').fill('TEST IZVOD 42 / stavka 3');await delivered.locator('[name="paymentConfirmed"]').check();
   // Existing legal PDF is only a valid PDF format fixture, not a real fiscal receipt.
   const receiptFixture=fs.readFileSync('dokumenti/adriatic-trade-obavestenje-prodaja-na-daljinu.pdf');
   await delivered.locator('[name="receipt"]').setInputFiles({name:'test-prilog.pdf',mimeType:'application/pdf',buffer:receiptFixture});
   if(artifactDir)await page.locator('[data-admin-detail]').screenshot({path:path.join(artifactDir,mode+'-before-delivery.png')});
   await delivered.locator('button[type="submit"]').click();await page.getByRole('heading',{name:'Porudžbina je lično isporučena'}).waitFor();
   assert.equal(await page.locator('[data-resend-ips]').count(),0);
   const final=await h.get(id);if(pickup)assert.equal(final.delivery.city,'Sombor');assert.equal(final.operations.paymentStatus,'paid');assert.equal(final.operations.paymentMethod,'bank_transfer');assert.equal(final.operations.paymentReference,'TEST IZVOD 42 / stavka 3');assert.equal(final.operations.fulfillment,'delivered');assert.equal(final.total,598);assert.equal(final.receiptFilename,'test-prilog.pdf');assert.ok(h.receiptFiles.has(final.receiptKey));
   const email=h.state.emails.at(-1);assert.match(email.html,/Fiskalni račun je u prilogu/);assert.equal(email.attachments.length,1);assert.equal(Buffer.from(email.attachments[0].content,'base64').length,receiptFixture.length);
   const download=page.waitForEvent('download');await page.locator('[data-receipt]').click();const file=await download;assert.equal(file.suggestedFilename(),'test-prilog.pdf');
   assert.deepEqual(errors,[]);assert.ok(await page.locator('body').evaluate(el=>el.scrollWidth)<=width);
   if(artifactDir){await page.locator('[data-admin-detail]').screenshot({path:path.join(artifactDir,mode+'-delivered.png')});for(let n=0;n<h.state.emails.length;n++)fs.writeFileSync(path.join(artifactDir,mode+'-email-'+n+'.html'),h.state.emails[n].html);}
   for(let n=0;n<h.state.emails.length;n++){
    await page.setContent(h.state.emails[n].html,{waitUntil:'networkidle'});
    assert.ok(await page.locator('body').evaluate(el=>el.scrollWidth)<=width,mode+': email '+n+' overflows viewport');
    assert.equal(await page.locator('img').evaluateAll(images=>images.every(img=>img.complete&&img.naturalWidth>0)),true);
    if(artifactDir)await page.screenshot({path:path.join(artifactDir,mode+'-email-'+n+'.png'),fullPage:true});
   }
   assert.deepEqual(errors,[]);
   results.push(mode);console.log('PASS '+mode+': approval → confirmation → schedule → verified payment → delivery → PDF download');
  }finally{await browser.close();}
 }
}finally{await new Promise(resolve=>server.close(resolve));}
assert.deepEqual(results,['ips-offline-desktop','bank-transfer-mobile','ips-at-handover-mobile','pickup-sombor-mobile']);
