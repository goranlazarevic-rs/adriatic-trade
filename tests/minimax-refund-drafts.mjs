import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { harness } from './helpers/local-delivery-harness.mjs';
import { reviewFields } from './helpers/fiscal-review-fixture.mjs';

const originalPfr = '7AF4D923-E3B30A31-234';
const api = 'https://moj.minimax.rs/RS/API/api/orgs/81179/issuedinvoices/';
const sourceId = 30001;
const draftId = 30002;

async function returnedOrder({ returned = true, linked = true, enabled = true } = {}) {
  const h = harness();
  // D1 serializes transactions. The fixture uses a single SQLite connection.
  const runBatch = h.db.batch.bind(h.db);
  let transactions = Promise.resolve();
  h.db.batch = statements => {
    const next = transactions.then(() => runBatch(statements));
    transactions = next.catch(() => {});
    return next;
  };
  Object.assign(h.ctx.env, {
    FIRST_SALE_MODE: 'manual-minimax', MINIMAX_AUTO_DRAFTS: 'yes', MINIMAX_REFUND_DRAFTS: enabled ? 'yes' : 'no',
    MINIMAX_CLIENT_ID: 'synthetic', MINIMAX_CLIENT_SECRET: 'synthetic',
    MINIMAX_USERNAME: 'adriatic-webshop-live', MINIMAX_PASSWORD: 'synthetic'
  });
  h.ctx.URLSearchParams = URLSearchParams;
  for (const migration of ['cloudflare-d1-minimax-sale-drafts-v1.sql', 'cloudflare-d1-minimax-refund-drafts-v1.sql']) {
    h.sql.exec(readFileSync(migration, 'utf8'));
  }
  const id = await h.add(undefined, { local: false, status: 'confirmed' });
  const order = await h.get(id);
  const issuedAt = new Date(Date.now() - 60000);
  const issueDate = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Belgrade', year: 'numeric', month: '2-digit', day: '2-digit'
  }).format(issuedAt);
  const fiscal = new FormData();
  const fields = {
    operationId: crypto.randomUUID(), revision: String(order.operationsRevision), kind: 'sale',
    pfrNumber: originalPfr, issuedAt: issuedAt.toISOString(), amount: order.total.toFixed(2),
    deliveryMode: 'minimax', deliveredAt: new Date().toISOString(), recipient: order.customer.email,
    reason: 'Synthetic original document check', confirmed: 'yes', ...reviewFields('sale', false)
  };
  for (const [key, value] of Object.entries(fields)) fiscal.set(key, value);
  fiscal.set('receipt', new Blob(['%PDF-1.4\nSynthetic, not fiscalized'], { type: 'application/pdf' }), 'synthetic.pdf');
  assert.equal((await h.call(id, 'fiscal', fiscal)).status, 200);
  const shipment = new FormData();
  shipment.set('courier', 'Synthetic courier');
  shipment.set('trackingNumber', 'SYNTHETIC-1');
  assert.equal((await h.call(id, 'ship', shipment)).status, 200);
  if (returned) assert.equal((await h.operations(id, { fulfillment: 'returned' })).status, 200);
  if (linked) h.sql.prepare("INSERT INTO minimax_sale_drafts(order_id,status,created_at,updated_at,external_id) VALUES(?,'verified',?,?,?)")
    .run(id, issuedAt.toISOString(), issuedAt.toISOString(), sourceId);
  const fiscalRows = (await h.get(id)).fiscalControl.invoiceRows;
  const itemIds = { '10306': 13473557, DOSTAVA: 13473586 };
  const source = {
    IssuedInvoiceId: sourceId, Status: 'I', InvoiceNumber: 42, DocumentReference: 'WEBSHOP:' + id,
    DateIssued: issueDate + 'T00:00:00', RowVersion: 'original+/=', PaidValue: 0,
    DocumentNumbering: { ID: 77630 }, Customer: { ID: 9775669 }, Currency: { ID: 2 },
    IssuedInvoiceRows: fiscalRows.map(row => ({
      Item: { ID: itemIds[row.sku] }, ItemCode: row.sku, Quantity: row.qty, PriceWithVAT: row.price,
      Value: row.value, VATPercent: 20, UnitOfMeasurement: 'kom', VatRate: { ID: 1 },
      Warehouse: row.sku === 'DOSTAVA' ? null : { ID: 19 }
    })),
    IssuedInvoicePaymentMethods: [{
      PaymentMethod: { ID: 622057 }, Amount: order.total, AmountInDomesticCurrency: order.total, AlreadyPaid: 'N'
    }]
  };
  const upstream = { calls: [], source, copy: 'ok', update: 'ok', draft: null };
  const fallbackFetch = h.ctx.fetch;
  h.ctx.fetch = async (rawUrl, init) => {
    const url = new URL(rawUrl);
    if (url.host !== 'moj.minimax.rs') return fallbackFetch(rawUrl, init);
    if (url.pathname === '/RS/AUT/oauth20/token' && init.method === 'POST') {
      return Response.json({ access_token: 'synthetic', token_type: 'bearer' });
    }
    const endpoint = rawUrl.split('?')[0];
    upstream.calls.push([init.method, endpoint]);
    if (endpoint === api + sourceId && init.method === 'GET') return Response.json(source);
    if (endpoint === api + sourceId + '/actions/copytocreditnote' && init.method === 'PUT') {
      assert.equal(url.searchParams.get('rowVersion'), source.RowVersion);
      assert.equal(upstream.draft, null);
      upstream.draft = {
        ...structuredClone(source), IssuedInvoiceId: draftId, Status: 'O', InvoiceNumber: 0, RowVersion: 'refund-v1',
        IssuedInvoiceRows: source.IssuedInvoiceRows.map(row => ({ ...row, Quantity: -row.Quantity, Value: -row.Value }))
      };
      if (upstream.copy === 'lost') throw new Error('Connection lost after copying');
      if (upstream.copy === 'no-location') return new Response(null, { status: 204 });
      if (upstream.copy === 'invalid-draft') upstream.draft.IssuedInvoiceRows.pop();
      return new Response(null, { status: 201, headers: { Location: api + draftId } });
    }
    if (endpoint === api + draftId && init.method === 'GET') return Response.json(upstream.draft);
    if (endpoint === api + draftId && init.method === 'PUT') {
      const update = JSON.parse(init.body);
      assert.equal(update.RowVersion, 'refund-v1');
      assert.equal(update.CustomerIDType, '10');
      assert.equal(update.CustomerID, '115051176');
      assert.equal(update.Status, 'O');
      assert.deepEqual(update.IssuedInvoiceRows, upstream.draft.IssuedInvoiceRows);
      if (upstream.update === 'ignored') return new Response(null, { status: 204 });
      upstream.draft = { ...update, RowVersion: 'refund-v2' };
      return new Response(null, { status: 204 });
    }
    return new Response('Unexpected Minimax request', { status: 400 });
  };
  const prepare = async (overrides = {}) => h.call(id, 'minimax-refund-draft', {
    revision: (await h.get(id)).operationsRevision, reason: 'Pošta: dokaz 123, otkupnina 0', confirmed: true, ...overrides
  });
  return { ...h, id, prepare, upstream };
}

function writes(h) {
  return h.upstream.calls.filter(([method]) => method !== 'GET');
}

test('concurrent requests create one full unissued refund draft, preserve payment and attach the company PIB', async () => {
  const h = await returnedOrder();
  const before = await h.get(h.id);
  assert.equal(before.minimaxRefundDraft.status, 'available');
  const emailCount = h.state.emails.length;
  const receiptCount = h.receiptFiles.size;
  const responses = await Promise.all([h.prepare(), h.prepare(), h.prepare()]);
  for (const response of responses) assert.equal(response.status, 200);
  const after = await h.get(h.id);
  assert.equal(after.minimaxRefundDraft.status, 'ready');
  assert.match(after.minimaxRefundDraft.link, /iracid=30002\b/);
  assert.equal(h.upstream.draft.Status, 'O');
  assert.equal(h.upstream.draft.InvoiceNumber, 0);
  assert.equal(h.upstream.draft.IssuedInvoiceRows.reduce((sum, row) => sum + row.Value, 0), -1018);
  assert.deepEqual(h.upstream.draft.IssuedInvoicePaymentMethods, h.upstream.source.IssuedInvoicePaymentMethods);
  assert.deepEqual(after.operations, before.operations);
  assert.deepEqual(after.fiscalControl, before.fiscalControl);
  assert.equal(h.state.emails.length, emailCount);
  assert.equal(h.receiptFiles.size, receiptCount);
  assert.equal(h.sql.prepare("SELECT count(*) AS n FROM fiscal_documents WHERE kind='refund'").get().n, 0);
  assert.equal(h.sql.prepare("SELECT count(*) AS n FROM order_events WHERE event_type='minimax_refund_requested'").get().n, 1);
  assert.equal((await h.prepare()).status, 200);
  assert.deepEqual(writes(h), [['PUT', api + sourceId + '/actions/copytocreditnote'], ['PUT', api + draftId]]);
});

test('requires feature enablement, linked sale, confirmed return, evidence and current revision', async () => {
  const disabled = await returnedOrder({ enabled: false });
  assert.equal((await disabled.prepare()).status, 404);
  assert.deepEqual(disabled.upstream.calls, []);
  const shipped = await returnedOrder({ returned: false });
  assert.equal((await shipped.prepare()).status, 409);
  assert.deepEqual(shipped.upstream.calls, []);
  const manual = await returnedOrder({ linked: false });
  assert.equal((await manual.get(manual.id)).minimaxRefundDraft.status, 'manual');
  assert.equal((await manual.prepare()).status, 409);
  assert.deepEqual(manual.upstream.calls, []);
  const h = await returnedOrder();
  assert.equal((await h.prepare({ confirmed: false })).status, 400);
  assert.equal((await h.prepare({ reason: '1' })).status, 400);
  assert.equal((await h.prepare({ revision: 0 })).status, 409);
  assert.deepEqual(h.upstream.calls, []);
});

test('blocks nonmatching originals and stops if payment changes before the D1 claim', async () => {
  for (const modify of [
    source => { source.DateIssued = '2000-01-01T00:00:00'; },
    source => { source.DocumentReference = 'WEBSHOP:OTHER'; },
    source => { source.IssuedInvoiceRows.pop(); },
    source => { source.IssuedInvoicePaymentMethods[0].AlreadyPaid = 'D'; }
  ]) {
    const h = await returnedOrder();
    modify(h.upstream.source);
    assert.equal((await h.prepare()).status, 409);
    assert.deepEqual(writes(h), []);
  }
  const h = await returnedOrder();
  h.state.onCommit = () => h.sql.exec("UPDATE order_operations SET data_json=json_set(data_json,'$.paymentStatus','paid'),revision=revision+1");
  assert.equal((await h.prepare()).status, 409);
  assert.equal((await h.get(h.id)).minimaxRefundDraft, undefined);
  assert.deepEqual(writes(h), []);
});

test('ambiguous or invalid upstream outcomes never launch another copy', async () => {
  for (const [copy, update, linked, expectedWrites] of [
    ['lost', 'ok', false, 1], ['no-location', 'ok', false, 1], ['invalid-draft', 'ok', true, 1], ['ok', 'ignored', true, 2]
  ]) {
    const h = await returnedOrder();
    Object.assign(h.upstream, { copy, update });
    assert.equal((await h.prepare()).status, 200);
    const draft = (await h.get(h.id)).minimaxRefundDraft;
    assert.equal(draft.status, 'attention');
    assert.equal(Boolean(draft.link), linked);
    assert.equal((await h.prepare()).status, 200);
    assert.equal(writes(h).length, expectedWrites);
  }
});
