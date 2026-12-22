import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import { bank, harness } from './helpers/local-delivery-harness.mjs';

const orderId='AT-20261218-456123';
const prefix='https://moj.minimax.rs/RS/API/api/';
const apiId=26001234;
const itemCatalog={
  13473518:{Code:'10086',ItemType:'B'},13473554:{Code:'10012',ItemType:'B'},
  13473557:{Code:'10306',ItemType:'B'},13473586:{Code:'DOSTAVA',ItemType:'S'}
};

function scenario(){
  const h=harness();
  h.sql.exec(readFileSync('cloudflare-d1-minimax-sale-drafts-v1.sql','utf8'));
  Object.assign(h.ctx.env,{FIRST_SALE_MODE:'manual-minimax',WEBSHOP_ADVANCE_DISABLED:'yes',MINIMAX_AUTO_DRAFTS:'yes',
    MINIMAX_CLIENT_ID:'synthetic',MINIMAX_CLIENT_SECRET:'synthetic',
    MINIMAX_USERNAME:'adriatic-webshop',MINIMAX_PASSWORD:'synthetic'});
  h.ctx.URLSearchParams=URLSearchParams;
  vm.runInContext('globalThis.flush=id=>flushMinimaxSaleDrafts(env,id);',h.ctx);
  const external={requests:[],payload:null,loseReply:false,wrongMethod:false,wrongItem:false,missingCustomerAddress:false,beforeWrite:null};
  let activeDirectoryReads=0;
  const original=h.ctx.fetch;
  const response=value=>Response.json(value);
  h.ctx.fetch=async (url,options)=>{
    if(!url.startsWith('https://moj.minimax.rs'))return original(url,options);
    external.requests.push({url,method:options.method});
    if(url==='https://moj.minimax.rs/RS/AUT/oauth20/token'){
      if(external.oauthStatus)return new Response(null,{status:external.oauthStatus});
      return response({access_token:'test',token_type:'bearer'});
    }
    const path=url.slice(prefix.length).split('?')[0];
    if(external.rejectConcurrentDirectoryReads && options.method==='GET'){
      const overlappingRead=activeDirectoryReads++>0;
      await new Promise(setImmediate);
      activeDirectoryReads--;
      if(overlappingRead)return Response.json({error:'Directory service unavailable'},{status:503});
    }
    if(path==='currentuser/orgs')return response({Rows:[{Organisation:{ID:81179},APIAccess:'D'}]});
    if(path==='orgs/81179/issuedinvoices/paymentmethods')return response({Rows:[
      {PaymentMethodId:622053,Name:'Tekući račun'},{PaymentMethodId:external.wrongMethod?1:622057,Name:'Drugo'}]});
    if(path==='orgs/81179/document-numbering')return response({Rows:[
      {DocumentNumberingId:77630,Code:'1428454-1',Document:'IR',Usage:'D'}]});
    if(path==='orgs/81179/customers/9775669')return response({CustomerId:9775669,Name:'Fizičko lice',
      Address:external.missingCustomerAddress?'':'/',PostalCode:'21208',City:'Sremska Kamenica',Country:{ID:3}});
    if(path.startsWith('orgs/81179/items/')){
      const id=Number(path.split('/').at(-1));
      if(external.beforeWrite)await external.beforeWrite();
      return response({...itemCatalog[id],ItemId:id,Usage:'D',VatRate:{ID:external.wrongItem?2:4},UnitOfMeasurement:'kom'});
    }
    if(path==='orgs/81179/issuedinvoices'&&options.method==='POST'){
      external.payload=JSON.parse(options.body);
      if(['AddresseeName','AddresseeAddress','AddresseePostalCode','AddresseeCity'].some(key=>!external.payload[key])){
        return Response.json({error:'Required addressee field'},{status:400});
      }
      if(external.loseReply)throw Error('Network failure after Minimax accepted the draft');
      return new Response(null,{status:201,headers:{Location:`${prefix}orgs/81179/issuedinvoices/${apiId}?id=${apiId}`}});
    }
    if(path===`orgs/81179/issuedinvoices/${apiId}`){
      if(external.invoiceReadStatus)return new Response(null,{status:external.invoiceReadStatus});
      return response({...external.payload,IssuedInvoiceId:apiId,InvoiceNumber:0,...external.issued});
    }
    if(path===`orgs/81179/issuedinvoices/${apiId}/attachments`)return response(external.attachments||[]);
    if(path==='orgs/81179/documents/101/attachments/202')return response(external.documentAttachment||{});
    throw Error('Unexpected API route');
  };
  const job=()=>h.sql.prepare('SELECT * FROM minimax_sale_drafts WHERE order_id=?').get(orderId);
  const countPosts=()=>external.requests.filter(x=>x.url===prefix+'orgs/81179/issuedinvoices'&&x.method==='POST').length;
  const confirm=()=>h.call(orderId,'confirm',{},'POST');
  return {...h,external,job,countPosts,confirm,flush:()=>h.ctx.flush(orderId)};
}

test('confirmation creates one draft with saved goods and COD delivery; repeat clicks never issue or send a fiscal PDF',async()=>{
  const h=scenario();
  await h.add(orderId,{local:false});
  h.sql.prepare('UPDATE orders SET shipping=524,total=1122 WHERE id=?').run(orderId);
  assert.equal((await h.confirm()).status,200);
  assert.equal(h.job().status,'queued');
  await Promise.all([h.flush(),h.flush(),h.flush()]);
  const o=await h.get(orderId),p=h.external.payload;
  assert.equal(h.countPosts(),1);
  assert.equal(h.job().status,'verified');
  assert.equal(o.minimaxSaleDraft.link.includes(String(apiId)),true);
  assert.equal(p.Status,'O');
  assert.equal(p.DocumentNumbering.ID,77630);
  assert.equal(p.Customer.ID,9775669);
  assert.deepEqual([p.AddresseeName,p.AddresseeAddress,p.AddresseePostalCode,p.AddresseeCity,p.AddresseeCountry.ID],
    ['Fizičko lice','/','21208','Sremska Kamenica',3]);
  assert.equal(p.DocumentReference,'WEBSHOP:'+orderId);
  assert.deepEqual(p.IssuedInvoiceRows.map(r=>[r.ItemCode,r.Quantity,r.PriceWithVAT,r.Warehouse?.ID??null]),[['10306',2,299,40999],['DOSTAVA',1,524,null]]);
  assert.deepEqual(p.IssuedInvoicePaymentMethods,[{PaymentMethod:{ID:622057},Amount:1122,AmountInDomesticCurrency:1122,AlreadyPaid:'N'}]);
  assert.equal(o.fiscalControl.sale,null);
  assert.equal(h.state.emails.length,1);
  assert.equal(h.state.emails[0].attachments.length,2);
  assert.match(h.state.emails[0].html,/\+381 69 444 2121/);
  assert.match(h.state.emails[0].html,/tel:\+381694442121/);
  assert.doesNotMatch(h.state.emails[0].html,/\+381 65 216 9764|\+381652169764/);
  assert.deepEqual(h.state.emails[0].attachments.map(a=>a.path),[
    'https://adriatictrade.rs/dokumenti/adriatic-trade-obavestenje-prodaja-na-daljinu.pdf?v=20261218',
    'https://adriatictrade.rs/dokumenti/adriatic-trade-obrazac-odustanak.pdf?v=20261218']);
  assert.equal((await h.confirm()).status,200);
  await h.flush();
  assert.equal(h.countPosts(),1);
});

test('cancelled orders preserve their Minimax link until the specific draft is confirmed missing',async()=>{
  const h=scenario();
  await h.add(orderId,{local:false});
  await h.confirm();
  await h.flush();
  assert.equal(h.job().status,'verified');
  assert.equal((await h.call(orderId,'cancel',{reasonCode:'duplicate'})).status,200);
  const existing=await h.get(orderId);
  assert.equal(existing.minimaxSaleDraft.status,'verified');
  assert.ok(existing.minimaxSaleDraft.link.endsWith(`iracid=${apiId}&pgat=pgatv`));

  h.external.oauthStatus=404;
  const failedLogin=await h.get(orderId);
  assert.equal(failedLogin.minimaxSaleDraft.deletionCheckFailed,true);
  assert.equal(failedLogin.minimaxSaleDraft.status,'verified');
  h.external.oauthStatus=null;

  h.external.invoiceReadStatus=503;
  const unavailable=await h.get(orderId);
  assert.equal(unavailable.minimaxSaleDraft.deletionCheckFailed,true);
  assert.equal(unavailable.minimaxSaleDraft.status,'verified');
  assert.equal(unavailable.minimaxSaleDraft.link,null);
  assert.ok(unavailable.events.every(event=>event.event_type!=='minimax_sale_draft_deleted'));

  h.external.invoiceReadStatus=404;
  const [first,second]=await Promise.all([h.get(orderId),h.get(orderId)]);
  for(const found of [first,second]){
    assert.equal(found.minimaxSaleDraft.status,'deleted');
    assert.equal(found.minimaxSaleDraft.link,null);
  }
  const requestCount=h.external.requests.length;
  const cached=await h.get(orderId);
  assert.equal(cached.minimaxSaleDraft.status,'deleted');
  assert.equal(cached.events.filter(event=>event.event_type==='minimax_sale_draft_deleted').length,1);
  assert.equal(h.external.requests.length,requestCount);
  assert.equal(h.job().external_id,apiId);
  assert.equal(h.countPosts(),1);
});

test('local IPS prepares a draft without overlapping Minimax directory reads',async()=>{
  const h=scenario();
  h.external.rejectConcurrentDirectoryReads=true;
  await h.add(orderId);
  assert.equal((await h.get(orderId)).payment,'Lična dostava — IPS pri preuzimanju');
  assert.equal((await h.call(orderId,'local-payment',{method:'bank_transfer'})).status,409);
  assert.equal((await h.call(orderId,'local-payment',{method:'ips'})).status,409);
  assert.equal((await h.confirm()).status,200);
  await h.flush();
  assert.equal(h.job().status,'verified');
  assert.equal(h.external.payload.IssuedInvoiceRows.length,1);
  assert.equal(h.external.payload.IssuedInvoicePaymentMethods[0].PaymentMethod.ID,622053);
  assert.equal(h.external.payload.IssuedInvoicePaymentMethods[0].Amount,598);
  assert.equal(h.state.qrRequests.length,0);
  assert.equal(h.state.emails[0].attachments.length,2);
});

test('Sombor pickup creates exactly one unissued Minimax draft, without delivery line and with bank payment',async()=>{
  const h=scenario();await h.add(orderId,{local:false});
  h.sql.prepare("UPDATE orders SET city='Sombor',postal_code='25000',address='Test 12' WHERE id=?").run(orderId);
  assert.equal((await h.call(orderId,'local-delivery',{mode:'pickup'})).status,200);
  assert.equal((await h.confirm()).status,200);await h.flush();
  assert.equal(h.job().status,'verified');assert.equal(h.countPosts(),1);
  assert.equal(h.external.payload.Status,'O');assert.deepEqual(h.external.payload.IssuedInvoiceRows.map(r=>r.ItemCode),['10306']);
  assert.equal(h.external.payload.IssuedInvoicePaymentMethods[0].PaymentMethod.ID,622053);
  assert.equal(h.external.payload.IssuedInvoicePaymentMethods[0].Amount,598);
  assert.equal((await h.confirm()).status,200);await h.flush();assert.equal(h.countPosts(),1);
  assert.equal((await h.get(orderId)).delivery.city,'Sombor');assert.equal((await h.get(orderId)).operations.paymentStatus,'unpaid');
});
test('a sale awaiting prepayment must be switched before confirmation; an existing confirmed advance stays in its historical flow',async()=>{
  const h=scenario();
  await h.add(orderId,{payment:bank});
  assert.equal((await h.confirm()).status,409);
  assert.equal(h.job(),undefined);
  assert.equal(h.state.emails.length,0);
  assert.equal((await h.call(orderId,'local-payment',{method:'ips_at_handover'})).status,200);
  assert.equal((await h.confirm()).status,200);
  assert.equal(h.job().status,'queued');

  const historical=scenario();
  await historical.add(orderId,{payment:bank,status:'confirmed'});
  assert.equal((await historical.confirm()).status,200);
  assert.equal(historical.job(),undefined);
  assert.equal((await historical.get(orderId)).payment,bank);
});

test('lost Minimax reply locks creation; reconciliation verifies the original by ID and does not send another POST',async()=>{
  const h=scenario();
  await h.add(orderId,{local:false});
  await h.confirm();
  h.external.loseReply=true;
  await h.flush();
  assert.equal(h.job().status,'attention');
  assert.equal(h.job().external_id,null);
  await h.confirm();
  await h.flush();
  assert.equal(h.countPosts(),1);
  assert.equal((await h.call(orderId,'minimax-sale-draft',{action:'retry'})).status,409);
  assert.equal((await h.call(orderId,'minimax-sale-draft',{action:'verify',invoiceId:apiId})).status,200);
  assert.equal(h.job().status,'verified');
  assert.equal(h.job().external_id,apiId);
  assert.equal(h.countPosts(),1);
});

for(const [setting,error] of [['wrongMethod','MINIMAX_PAYMENT_MAPPING'],['wrongItem','MINIMAX_ITEM_MAPPING'],
  ['missingCustomerAddress','MINIMAX_CUSTOMER_ADDRESS_REQUIRED']]){
  test(`failed read-only validation ${setting} does not write a draft; explicit retry can continue`,async()=>{
    const h=scenario();
    await h.add(orderId,{local:false});
    await h.confirm();
    h.external[setting]=true;
    await h.flush();
    assert.equal(h.job().status,'blocked');
    assert.equal(h.job().last_error,error);
    assert.equal(h.countPosts(),0);
    h.external[setting]=false;
    assert.equal((await h.call(orderId,'minimax-sale-draft',{action:'retry'})).status,200);
    await h.flush();
    assert.equal(h.job().status,'verified');
    assert.equal(h.countPosts(),1);
  });
}

test('cancellation during preflight and manual fallback both prevent a draft already queued for transfer',async()=>{
  const h=scenario();
  await h.add(orderId,{local:false});
  await h.confirm();
  h.external.beforeWrite=async()=>{
    h.external.beforeWrite=null;
    assert.equal((await h.call(orderId,'cancel',{reasonCode:'customer_request'})).status,200);
  };
  await h.flush();
  await h.flush();
  assert.equal(h.job().status,'skipped');
  assert.equal(h.countPosts(),0);

  const manual=scenario();
  await manual.add(orderId,{local:false});
  await manual.confirm();
  assert.equal((await manual.call(orderId,'minimax-sale-draft',{action:'manual'})).status,200);
  await manual.flush();
  assert.equal(manual.job().status,'skipped');
  assert.equal(manual.countPosts(),0);
});

test('confirmation and email still work without Minimax credentials or when production draft creation is disabled',async()=>{
  for(const overrides of [{MINIMAX_PASSWORD:''},{MINIMAX_ENV:'staging'},{MINIMAX_AUTO_DRAFTS:'no'}]){
    const h=scenario();
    Object.assign(h.ctx.env,overrides);
    await h.add(orderId,{local:false});
    assert.equal((await h.confirm()).status,200);
    assert.equal((await h.get(orderId)).status,'confirmed');
    assert.equal(h.state.emails.length,1);
    assert.equal(h.job(),undefined);
    assert.equal(h.external.requests.length,0);
  }
});

test('the dedicated live application can create one draft and stays unavailable in the staging environment',async()=>{
  const production=scenario();
  production.ctx.env.MINIMAX_USERNAME='adriatic-webshop-live';
  await production.add(orderId,{local:false});
  assert.equal((await production.confirm()).status,200);
  await production.flush();
  assert.equal(production.job().status,'verified');
  assert.equal(production.countPosts(),1);
  assert.equal((await production.get(orderId)).fiscalControl.sale,null);

  const staging=scenario();
  Object.assign(staging.ctx.env,{MINIMAX_USERNAME:'adriatic-webshop-live',MINIMAX_ENV:'staging'});
  await staging.add(orderId,{local:false});
  assert.equal((await staging.confirm()).status,200);
  assert.equal(staging.job(),undefined);
  assert.equal(staging.external.requests.length,0);
});

test('33 and 50 packages create exactly one unissued Minimax draft with correct quantity and saved shipping',async()=>{
  for(const [qty,shipping] of [[33,1247],[50,1436]]){
    const h=scenario();await h.add(orderId,{local:false});
    const goods=qty*299;
    h.sql.prepare('UPDATE orders SET items_json=?,goods_total=?,shipping=?,total=? WHERE id=?').run(
      JSON.stringify([{sku:'10306',name:'So',qty,unitPrice:299,lineTotal:goods}]),goods,shipping,goods+shipping,orderId);
    assert.equal((await h.confirm()).status,200);
    await Promise.all([h.flush(),h.flush()]);
    assert.equal(h.job().status,'verified');assert.equal(h.countPosts(),1);
    const p=h.external.payload;
    assert.equal(p.Status,'O');
    assert.deepEqual(p.IssuedInvoiceRows.map(r=>[r.ItemCode,r.Quantity,r.PriceWithVAT]),[['10306',qty,299],['DOSTAVA',1,shipping]]);
    assert.equal(p.IssuedInvoicePaymentMethods[0].Amount,goods+shipping);
    assert.equal((await h.get(orderId)).fiscalControl.sale,null);
  }
});

const syntheticPdf={FileName:'synthetic-original.pdf',MimeType:'application/pdf',AttachmentData:Buffer.from('%PDF-1.4 SYNTHETIC NOT A REAL INVOICE').toString('base64')};
async function issuedScenario(){
  const h=scenario();await h.add(orderId,{local:false});
  h.sql.prepare('UPDATE orders SET shipping=524,total=1122 WHERE id=?').run(orderId);
  await h.confirm();await h.flush();
  assert.equal(h.job().status,'verified');
  h.external.issued={Status:'I',InvoiceNumber:3,InvoiceValue:1122,InvoiceAttachment:syntheticPdf};
  return h;
}
test('fiscal import only reads verified order invoice, returns original bytes, never issues, archives or sends',async()=>{
  const h=await issuedScenario(),emails=h.state.emails.length,requests=h.external.requests.length;
  const response=await h.call(orderId,'fiscal-import',undefined,'GET');assert.equal(response.status,200);
  assert.deepEqual((await response.json()).pdf,{filename:syntheticPdf.FileName,data:syntheticPdf.AttachmentData});
  assert.match(response.headers.get('Cache-Control'),/no-store/);
  assert.deepEqual(h.external.requests.slice(requests).map(r=>r.method),['POST','GET'],'Only OAuth POST then invoice GET');
  assert.equal(h.state.emails.length,emails);assert.equal(h.receiptFiles.size,0);assert.equal((await h.get(orderId)).fiscalControl.sale,null);
  assert.equal(h.countPosts(),1);
});
test('fiscal import can read the unique invoice attachment via documented document IDs, rejects ambiguity',async()=>{
  const h=await issuedScenario();
  h.external.issued.InvoiceAttachment=null;
  const metadata={FileName:syntheticPdf.FileName,MimeType:'application/pdf',Document:{ID:101},DocumentAttachmentId:202};
  h.external.attachments=[metadata];
  h.external.documentAttachment={...metadata,...syntheticPdf};
  const response=await h.call(orderId,'fiscal-import',undefined,'GET');assert.equal(response.status,200);
  assert.equal((await response.json()).pdf.data,syntheticPdf.AttachmentData);
  h.external.attachments=[metadata,{...metadata,DocumentAttachmentId:203}];
  assert.equal((await h.call(orderId,'fiscal-import',undefined,'GET')).status,409);
});
test('fiscal import follows the specific documented invoice attachment FK, not an arbitrary URL or attachment list',async()=>{
  const h=await issuedScenario(),before=h.external.requests.length,emails=h.state.emails.length;
  h.external.issued.Document={ID:101};
  h.external.issued.InvoiceAttachment={ID:202,ResourceUrl:'https://example.invalid/never-follow'};
  h.external.attachments=[{...syntheticPdf,DocumentAttachmentId:999,Document:{ID:101}}];
  h.external.documentAttachment={...syntheticPdf,DocumentAttachmentId:202,Document:{ID:101}};
  const r=await h.call(orderId,'fiscal-import',undefined,'GET');
  assert.equal(r.status,200);
  assert.equal((await r.json()).pdf.data,syntheticPdf.AttachmentData);
  assert.deepEqual(h.external.requests.slice(before).map(x=>[x.method,x.url]),[
    ['POST','https://moj.minimax.rs/RS/AUT/oauth20/token'],
    ['GET',prefix+'orgs/81179/issuedinvoices/'+apiId],
    ['GET',prefix+'orgs/81179/documents/101/attachments/202']
  ]);
  assert.equal(h.state.emails.length,emails);
  assert.equal(h.receiptFiles.size,0);
  assert.equal((await h.get(orderId)).fiscalControl.sale,null);
  h.external.documentAttachment.Document={ID:999};
  const wrong=await h.call(orderId,'fiscal-import',undefined,'GET');
  assert.equal(wrong.status,409);
  assert.equal((await wrong.json()).code,'MINIMAX_PDF_ATTACHMENT_MISMATCH');
});
test('fiscal import with FK but no document ID selects only the pointed attachment and rejects an unrelated PDF',async()=>{
  const h=await issuedScenario();
  h.external.issued.InvoiceAttachment={ID:202};
  h.external.attachments=[{...syntheticPdf,DocumentAttachmentId:999,Document:{ID:101}}];
  let r=await h.call(orderId,'fiscal-import',undefined,'GET');
  assert.equal(r.status,409);
  assert.equal((await r.json()).code,'MINIMAX_PDF_UNAVAILABLE');
  h.external.attachments.push({...syntheticPdf,DocumentAttachmentId:202,Document:{ID:101}});
  r=await h.call(orderId,'fiscal-import',undefined,'GET');
  assert.equal(r.status,200);
  assert.equal((await r.json()).pdf.data,syntheticPdf.AttachmentData);
});
test('fiscal import reports upstream HTTP failure without leaking bodies or changing the order',async()=>{
  const h=await issuedScenario(),before=h.state.emails.length;
  h.external.invoiceReadStatus=503;
  const r=await h.call(orderId,'fiscal-import',undefined,'GET');
  assert.equal(r.status,409);
  const body=await r.json();
  assert.match(body.error,/HTTP 503/);
  assert.equal(body.code,'MINIMAX_HTTP_ERROR');
  assert.equal(h.state.emails.length,before);
  assert.equal(h.receiptFiles.size,0);
});
test('fiscal import rejects draft, changed order reference, amount, SKU and malformed PDF; no writes',async()=>{
  const h=await issuedScenario(),before=h.state.emails.length;
  const original={...h.external.issued};const cases=[
    {Status:'O'}, {DocumentReference:'WEBSHOP:OTHER'}, {InvoiceValue:1000},
    {IssuedInvoiceRows:[...h.external.payload.IssuedInvoiceRows.slice(1)]},
    {InvoiceAttachment:{...syntheticPdf,AttachmentData:'not-pdf'}},
    {InvoiceAttachment:null}
  ];
  for(const change of cases){
    h.external.issued={...original,...change};
    assert.equal((await h.call(orderId,'fiscal-import',undefined,'GET')).status,409);
  }
  h.external.issued=original;
  assert.equal((await h.call(orderId,'fiscal-import',{},'POST')).status,405);
  assert.equal(h.state.emails.length,before);assert.equal(h.receiptFiles.size,0);assert.equal((await h.get(orderId)).fiscalControl.sale,null);
});
test('a manually closed order never reads Minimax again or creates a duplicate fiscal record or notification',async()=>{
  const h=await issuedScenario();
  h.sql.prepare("UPDATE orders SET status='shipped' WHERE id=?").run(orderId);
  const before=h.external.requests.length,emails=h.state.emails.length,files=h.receiptFiles.size;
  const r=await h.call(orderId,'fiscal-import',undefined,'GET');
  assert.equal(r.status,409);
  assert.equal(h.external.requests.length,before);
  assert.equal(h.state.emails.length,emails);
  assert.equal(h.receiptFiles.size,files);
  assert.equal((await h.get(orderId)).status,'shipped');
});
test('fiscal PDF import requires admin authentication and allowed origin',async()=>{
  const h=await issuedScenario(),before=h.external.requests.length,url='https://test/admin/orders/'+orderId+'/fiscal-import';
  const unauthorized=await h.ctx.run(new Request(url,{headers:{Origin:'https://adriatictrade.rs'}}));
  assert.equal(unauthorized.status,401);
  const foreign=await h.ctx.run(new Request(url,{headers:{Origin:'https://foreign.example',Authorization:'Bearer synthetic-admin-token-for-tests-only'}}));
  assert.ok([401,403].includes(foreign.status));
  assert.equal(h.external.requests.length,before);
});
