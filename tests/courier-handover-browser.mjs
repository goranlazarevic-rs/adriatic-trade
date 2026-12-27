import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {harness} from './helpers/local-delivery-harness.mjs';
import {courierHandoverHtml} from '../assets/js/admin-courier-handover.js';

const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_MODULE_PATH||'playwright');
const root=process.cwd(), artifactDir=process.env.QA_SCREENSHOT_DIR;
if(artifactDir)fs.mkdirSync(artifactDir,{recursive:true});
const server=http.createServer((req,res)=>{
  const file=path.join(root,new URL(req.url,'http://localhost').pathname);
  if(!file.startsWith(root+path.sep)){res.writeHead(403).end();return;}
  try{res.setHeader('Content-Type',file.endsWith('.js')?'application/javascript':file.endsWith('.css')?'text/css':file.endsWith('.html')?'text/html':'application/octet-stream');res.end(fs.readFileSync(file));}catch{res.writeHead(404).end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage']}:{} )});
try{
  for(const [name,width,height] of [['desktop',1440,1000],['mobile',390,844]]){
    const h=harness(),id=await h.add('AT-20261220-TEST01',{local:false,status:'confirmed'});
    await h.add('AT-20261220-TEST02',{status:'confirmed'});
    const before=await h.get(id);
    const page=await browser.newPage({viewport:{width,height}}),calls=[],errors=[];
    page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
    await page.route('https://**/*',async route=>{
      const r=route.request(),url=new URL(r.url());
      if(url.hostname!=='adriatic-trade-orders.lakifinance.workers.dev')return route.abort();
      calls.push({method:r.method(),path:url.pathname});
      const headers={...r.headers(),Origin:'https://adriatictrade.rs'};delete headers.origin;
      const response=await h.ctx.run(new Request(r.url(),{method:r.method(),headers,...(['GET','HEAD'].includes(r.method())?{}:{body:r.postDataBuffer()})}));
      await route.fulfill({status:response.status,headers:{...Object.fromEntries(response.headers),'Access-Control-Allow-Origin':'*'},body:Buffer.from(await response.arrayBuffer())});
    });
    await page.addInitScript(()=>sessionStorage.setItem('at_admin_token','synthetic-admin-token-for-tests-only'));
    await page.goto(`http://127.0.0.1:${server.address().port}/admin.html`);
    await page.locator('[data-order-id="'+id+'"]').click();
    const button=page.getByRole('button',{name:'Štampaj podatke za kurirsku službu',exact:true});
    await button.waitFor();
    await page.locator('[data-courier-gross]').fill('1.5');
    await page.evaluate(()=>{
      const open=window.open;
      window.open=(...args)=>{
        const w=open.apply(window,args);window.printedWindow=w;
        w.print=()=>{window.printRequested=true;};
        return w;
      };
    });
    await button.click();
    await page.waitForFunction(()=>window.printRequested===true);
    const html=await page.evaluate(()=>window.printedWindow.document.documentElement.outerHTML);
    assert.match(html,/1\.018,00 RSD/);assert.match(html,/1,5 kg/);assert.match(html,/1,2 kg/);
    assert.match(html,/Test Kupac/);assert.match(html,/Bulevar oslobođenja 30A/);
    assert.doesNotMatch(html,/65 216 9764/);
    // Render exactly the print preview's HTML, no external assets used.
    const print=await browser.newPage({viewport:{width:794,height:1123}});
    await print.setContent(html);
    const pdf=await print.pdf({preferCSSPageSize:true,printBackground:true});
    assert.equal((pdf.toString('latin1').match(/\/Type\s*\/Page\b/g)||[]).length,1);
    if(artifactDir){fs.writeFileSync(path.join(artifactDir,'courier-'+name+'.pdf'),pdf);await print.screenshot({path:path.join(artifactDir,'courier-'+name+'.png'),fullPage:true});}
    // Worst-case legal field lengths still fit on a single printed page.
    const longest={...before,customer:{...before.customer,firstName:'Ž'.repeat(60),lastName:'Č'.repeat(80),phone:'0'.repeat(40)},delivery:{...before.delivery,address:'Đ'.repeat(140),city:'Ć'.repeat(80),note:'Ž'.repeat(500)}};
    await print.setContent(courierHandoverHtml(longest,{origin:'Č'.repeat(160),grossKg:'1.5',courier:'D'.repeat(160),trackingNumber:'T'.repeat(160)}));
    const maxPdf=await print.pdf({preferCSSPageSize:true});
    assert.equal((maxPdf.toString('latin1').match(/\/Type\s*\/Page\b/g)||[]).length,1,'Maximum-length values must fit on A4');
    await print.close();
    assert.equal(calls.filter(c=>c.method==='POST').length,0);
    assert.equal((await h.get(id)).status,before.status);
    assert.equal((await h.get(id)).operations.paymentStatus,before.operations.paymentStatus);
    assert.equal(h.state.emails.length,0);
    await page.locator('[data-order-id="AT-20261220-TEST02"]').click();
    await page.getByText('Besplatna lična dostava je odobrena.',{exact:false}).first().waitFor();
    assert.equal(await button.count(),0);
    assert.deepEqual(errors,[]);
    await page.close();
    console.log('PASS',name,': A4 courier print, local exclusion, zero order mutations');
  }
}finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
