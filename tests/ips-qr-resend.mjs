import test from 'node:test';
import assert from 'node:assert/strict';
import {harness,schedule} from './helpers/local-delivery-harness.mjs';

async function setup({pickup=true,scheduled=true,qr='ok'}={}) {
  const h=harness();h.ctx.env.FIRST_SALE_MODE='manual-minimax';h.ctx.env.WEBSHOP_ADVANCE_DISABLED='yes';
  const id=await h.add(undefined,{local:false});
  if(pickup)h.sql.prepare("UPDATE orders SET city='Sombor',postal_code='25000' WHERE id=?").run(id);
  assert.equal((await h.call(id,'local-delivery',pickup?{mode:'pickup'}:{})).status,200);
  assert.equal((await h.call(id,'local-payment',{method:'ips_at_handover'})).status,200);
  assert.equal((await h.call(id,'confirm',{})).status,200);
  h.state.qr=qr;
  if(scheduled)assert.equal((await h.call(id,'local-schedule',schedule)).status,200);
  return {...h,id,resend:()=>h.call(id,'ips-qr-resend',{})};
}
for(const pickup of [true,false])test('resend attaches exactly one current IPS QR: '+(pickup?'remote pickup':'local delivery'),async()=>{
  const h=await setup({pickup,qr:'error'});
  assert.equal(h.state.emails.at(-1).attachments,undefined);
  h.state.qr='ok';const before=await h.get(h.id),emailCount=h.state.emails.length;
  const out=await h.resend();assert.equal(out.status,200);const body=await out.json();assert.equal(body.emailPending,false);
  const after=body.order;assert.deepEqual(after.operations,before.operations);assert.equal(after.operationsRevision,before.operationsRevision);
  for(const key of ['status','total','shipping','payment','items','customer','delivery','fiscalControl','bankTransfer'])assert.deepEqual(after[key],before[key]);
  assert.equal(h.state.emails.length,emailCount+1);
  const mail=h.state.emails.at(-1);assert.equal(mail.to[0],before.customer.email);
  assert.equal(mail.attachments.length,1);assert.equal(mail.attachments[0].filename,'IPS-'+h.id+'.png');
  assert.equal(mail.subject,'IPS QR za plaćanje — '+h.id);assert.match(mail.html,/Uplatu izvršite prilikom preuzimanja robe, a ne unapred/);assert.match(mail.html,/nemojte ponavljati uplatu/);
  assert.equal(h.state.qrRequests.at(-1).I,'RSD598,00');
  await h.call(h.id,'ips-qr',undefined,'GET');assert.deepEqual(h.state.qrRequests.at(-1),h.state.qrRequests.at(-2));
  assert.equal(after.events.filter(e=>e.event_type==='ips_qr_resend_requested').length,1);
  assert.equal((await h.resend()).status,409);assert.equal(h.state.emails.length,emailCount+1);
  assert.equal(h.receiptFiles.size,0);
});
test('rejects unauthenticated, foreign origin, nonlocal, unscheduled, paid and closed orders',async()=>{
  const h=await setup({scheduled:false}); const n=h.state.emails.length;
  assert.equal((await h.resend()).status,409);
  for(const headers of [{Origin:'https://adriatictrade.rs'},{Origin:'https://example.invalid',Authorization:'Bearer synthetic-admin-token-for-tests-only'}]){
    assert.ok([401,403].includes((await h.ctx.run(new Request('https://test/admin/orders/'+h.id+'/ips-qr-resend',{method:'POST',headers}))).status));
  }
  const other=await h.add('AT-OTHER',{local:false,status:'confirmed'});
  assert.equal((await h.call(other,'ips-qr-resend',{})).status,409);assert.equal(h.state.emails.length,n);
  assert.equal((await h.call(h.id,'local-schedule',schedule)).status,200);
  const prior=h.state.emails.length;
  const ops=(await h.get(h.id)).operations;
  h.sql.prepare('UPDATE order_operations SET data_json=?, revision=revision+1 WHERE order_id=?').run(JSON.stringify({...ops,paymentStatus:'paid'}),h.id);
  assert.equal((await h.resend()).status,409);
  h.sql.prepare('UPDATE order_operations SET data_json=?, revision=revision+1 WHERE order_id=?').run(JSON.stringify(ops),h.id);
  h.sql.prepare("UPDATE orders SET status='cancelled' WHERE id=?").run(h.id);
  assert.equal((await h.resend()).status,409);assert.equal(h.state.emails.length,prior);
});
test('NBS failure never sends an email without QR; recovery sends normally',async()=>{
  const h=await setup({qr:'error'}),before=await h.get(h.id),count=h.state.emails.length;
  assert.equal((await h.resend()).status,502);assert.deepEqual(await h.get(h.id),before);assert.equal(h.state.emails.length,count);
  h.state.qr='ok';assert.equal((await h.resend()).status,200);assert.equal(h.state.emails.length,count+1);
});
test('failed provider submission queues same attachment and key; no duplicate job',async()=>{
  const h=await setup();h.state.email='error';const r=await h.resend();assert.equal(r.status,200);assert.equal((await r.json()).emailPending,true);
  const key=h.state.emailKeys.at(-1),mail=h.state.emails.at(-1),n=h.state.emails.length;
  assert.equal((await h.resend()).status,409);assert.equal(h.state.emails.length,n);
  h.state.email='ok';await h.call(h.id,'email-retry',{});
  assert.equal(h.state.emailKeys.at(-1),key);assert.deepEqual(h.state.emails.at(-1),mail);assert.equal((await h.get(h.id)).notifications.length,0);
});
test('queued QR email is skipped if order has since been paid, no provider retry',async()=>{
  const h=await setup();h.state.email='error';assert.equal((await h.resend()).status,200);
  const n=h.state.emails.length,ops=(await h.get(h.id)).operations;
  h.sql.prepare('UPDATE order_operations SET data_json=?,revision=revision+1 WHERE order_id=?').run(JSON.stringify({...ops,paymentStatus:'paid'}),h.id);
  h.state.email='ok';await h.call(h.id,'email-retry',{});
  assert.equal(h.state.emails.length,n);const final=await h.get(h.id);assert.equal(final.notifications.length,0);
  assert.equal(final.events.at(-1).event_type,'ips_qr_resend_skipped');
  assert.equal(h.sql.prepare("SELECT status FROM notification_outbox ORDER BY id DESC LIMIT 1").get().status,'skipped');
});
test('transaction-time order mutation prevents queueing',async()=>{
  const h=await setup(),n=h.state.emails.length;
  h.state.onCommit=()=>h.sql.prepare("UPDATE orders SET total=1 WHERE id=?").run(h.id);
  assert.equal((await h.resend()).status,409);assert.equal(h.state.emails.length,n);
  assert.equal((await h.get(h.id)).events.filter(e=>e.event_type==='ips_qr_resend_requested').length,0);
});
