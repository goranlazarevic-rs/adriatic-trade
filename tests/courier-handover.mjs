import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {canPrintCourierHandover,netGrams,courierHandoverHtml} from '../assets/js/admin-courier-handover.js';

const order={
  id:'AT-20261220-TEST',status:'confirmed',payment:'Pouzećem',events:[],
  operations:{paymentStatus:'unpaid',fulfillment:'ready'},
  customer:{firstName:'Željko',lastName:'Čolić',phone:'0601234567',email:'private@example.invalid'},
  delivery:{method:'Dostava na adresu',address:'Đorđa 12',postalCode:'25000',city:'Sombor',note:'Pozvati pre dolaska <script>alert(1)</script>'},
  items:[{sku:'10306',qty:3},{sku:'10012',qty:2}],
  goodsTotal:2497,shipping:524,total:3021
};
const opts={origin:'Bulevar oslobođenja 30A, kancelarija 15, Novi Sad',grossKg:'2.5',parcels:'2'};
test('shipment uses saved amounts, verified account, new phone and measured weight; safely escapes customer data',()=>{
  const html=courierHandoverHtml(order,opts);
  assert.match(html,/3\.021,00 RSD/);
  assert.match(html,/2\.497,00 RSD/);assert.match(html,/524,00 RSD/);
  assert.match(html,/\+381 69 444 2121/);assert.match(html,/Bulevar oslobođenja 30A/);
  assert.match(html,/Željko Čolić/);assert.match(html,/Đorđa 12/);assert.match(html,/25000 Sombor/);
  assert.match(html,/2,05 kg/);assert.match(html,/2,5 kg/);assert.match(html,/Broj paketa u pošiljci<\/span><span class="value">2/);
  assert.match(html,/&lt;script&gt;alert\(1\)&lt;\/script&gt;/);assert.doesNotMatch(html,/<script>/);
  assert.doesNotMatch(html,/private@example.invalid/); // no unnecessary customer email
  const worker=readFileSync('worker/adriatic-trade-worker-v4.5.0.js','utf8');
  const account=worker.match(/const IPS_ACCOUNT = "(\d+)"/)[1];
  assert.equal(html.match(/265-\d+-\d+/)[0].replaceAll('-',''),account);
  assert.match(html,/ne naplaćivati dostavu dodatno/i);
});
test('paid order has zero COD; refunded/local/terminal orders cannot print',()=>{
  const paid=courierHandoverHtml({...order,operations:{...order.operations,paymentStatus:'paid'}},opts);
  assert.match(paid,/class="cod">0,00 RSD/);assert.doesNotMatch(paid,/Uplatiti na račun/);
  for(const o of [
    {...order,status:'new'},{...order,status:'cancelled'},{...order,status:'rejected'},{...order,status:'shipped'},
    {...order,operations:{paymentStatus:'refunded'}},{...order,operations:{paymentStatus:'unpaid',fulfillment:'returned'}},
    {...order,events:[{event_type:'local_pickup_approved'}]},{...order,events:[{event_type:'local_delivery_approved'}]},
    {...order,courier:'Lična dostava'}, {...order,payment:'Lična dostava — IPS pri preuzimanju'}
  ]){assert.equal(canPrintCourierHandover(o),false);assert.throws(()=>courierHandoverHtml(o,opts));}
});
test('locker requires saved customer address, no guessed gross weight',()=>{
  const locker={...order,delivery:{...order.delivery,method:'Paketomat',address:''}};
  assert.throws(()=>courierHandoverHtml(locker,opts),/adresu kupca/);
  assert.throws(()=>courierHandoverHtml(locker,{...opts,lockerAddress:'Paketomat kod stanice'}),/adresu kupca/);
  locker.delivery.address='Test ulica 12';
  assert.match(courierHandoverHtml(locker,{...opts,grossKg:''}),/Test ulica 12/);
  assert.match(courierHandoverHtml(locker,{...opts,grossKg:''}),/izmeriti/);
  assert.throws(()=>courierHandoverHtml(order,{...opts,grossKg:'2'}),/manja od neto/);
  assert.throws(()=>courierHandoverHtml(order,{...opts,parcels:'0'}),/broj paketa/);
  assert.throws(()=>courierHandoverHtml({...order,total:1},opts),/iznose/);
});
test('weight counts saved bundle components and rejects unknown SKUs',()=>{
  assert.equal(netGrams([{sku:'PKT-PROBA',qty:2,bundleComponents:[{sku:'10086',units:1},{sku:'10306',units:1},{sku:'10307',units:1}]}]),2600);
  assert.equal(netGrams([{sku:'10306',qty:50}]),30000);
  assert.equal(netGrams([{sku:'PKT-PROBA',qty:2}]),null);
  assert.equal(netGrams([{sku:'unknown',qty:2}]),null);
  assert.equal(netGrams([{qty:2}]),null);
});
