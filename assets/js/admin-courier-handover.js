// Local, read-only printout. No courier API calls, payment records or order mutations.
const sender = {
  name: 'Adriatic Trade d.o.o.',
  address: 'Cvetna 6, 21208 Sremska Kamenica',
  identifiers: 'PIB 115051176 · MB 22109529',
  phone: '+381 69 444 2121',
  email: 'webshop@adriatictrade.rs',
  account: '265-2010310011358-31', // Same business account as the webshop IPS configuration.
};
const gramsBySku = {10086:100,10012:125,10306:600,10307:600,10240:500};
const positiveInteger = n => Number.isSafeInteger(n) && n > 0;
const text = v => String(v ?? '').trim();
const esc = v => text(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[c]));
const money = v => new Intl.NumberFormat('sr-Latn-RS',{minimumFractionDigits:2,maximumFractionDigits:2}).format(v)+' RSD';
const kg = grams => new Intl.NumberFormat('sr-Latn-RS',{maximumFractionDigits:3}).format(grams/1000)+' kg';
const date = new Intl.DateTimeFormat('sr-Latn-RS',{day:'2-digit',month:'2-digit',year:'numeric',timeZone:'Europe/Belgrade'});

export function canPrintCourierHandover(order) {
  const ops = order.operations || {};
  return order.status === 'confirmed' && order.payment === 'Pouzećem'
    && ['Dostava na adresu','Paketomat'].includes(order.delivery?.method)
    && ['unpaid','paid'].includes(ops.paymentStatus)
    && !['returned','failed','delivered','shipped'].includes(ops.fulfillment)
    && order.courier !== 'Lična dostava'
    && !(order.events || []).some(e=>['local_pickup_approved','local_delivery_approved'].includes(e.event_type));
}

export function netGrams(items) {
  if (!Array.isArray(items) || !items.length) return null;
  let sum=0;
  for (const item of items) {
    if (!positiveInteger(item.qty)) return null;
    if (Object.hasOwn(gramsBySku,item.sku)) sum+=gramsBySku[item.sku]*item.qty;
    else if (typeof item.sku==='string' && item.sku.startsWith('PKT-') && Array.isArray(item.bundleComponents) && item.bundleComponents.length) {
      for (const c of item.bundleComponents) {
        if (!Object.hasOwn(gramsBySku,c.sku) || !positiveInteger(c.units)) return null;
        sum+=gramsBySku[c.sku]*c.units*item.qty;
      }
    } else return null; // Unknown/historical SKU: never invent a weight.
  }
  return Number.isSafeInteger(sum)&&sum>0?sum:null;
}

export function courierHandoverHtml(order,{origin,lockerAddress,grossKg='',parcels='1',courier='',trackingNumber=''}={}) {
  if (!canPrintCourierHandover(order)) throw new Error('Podaci za kurira dostupni su samo za potvrđenu porudžbinu spremnu za kurirsku dostavu.');
  const customer=order.customer||{}, delivery=order.delivery||{};
  const address=text(delivery.address);
  if (!text(origin)) throw new Error('Unesite mesto otpreme.');
  if (!address) throw new Error('Dopunite adresu kupca pre štampanja.');
  if (![customer.firstName,customer.lastName,customer.phone,delivery.postalCode,delivery.city].every(v=>text(v))) {
    throw new Error('Nedostaju podaci primaoca. Proverite porudžbinu.');
  }
  const toCents=num=>typeof num==='number'&&Number.isFinite(num)&&num>=0&&Math.abs(num*100-Math.round(num*100))<0.000001?Math.round(num*100):NaN;
  const goods=toCents(order.goodsTotal), shipping=toCents(order.shipping), total=toCents(order.total);
  if (![goods,shipping,total].every(Number.isSafeInteger)||goods+shipping!==total) throw new Error('Proverite iznose porudžbine pre štampanja.');
  const cod=order.operations.paymentStatus==='paid'?0:total;
  const net=netGrams(order.items);
  const count=Number(parcels);
  if (!positiveInteger(count)||count>99) throw new Error('Unesite broj paketa od 1 do 99.');
  const rawGross=text(grossKg).replace(',','.');
  const gross=rawGross?Number(rawGross):null;
  if (gross!==null&&(!Number.isFinite(gross)||gross<=0||gross>999||Math.abs(gross*1000-Math.round(gross*1000))>0.000001)) throw new Error('Unesite važeću ukupnu masu u kg (do tri decimale).');
  if (gross!==null&&net!==null&&Math.round(gross*1000)<net) throw new Error('Izmerena masa paketa ne može biti manja od neto mase robe.');

  const longContent=[origin,address,customer.firstName,customer.lastName,customer.phone,delivery.city,delivery.note,courier,trackingNumber].reduce((n,v)=>n+text(v).length,0)>430;
  const cell=(label,value)=>`<div class="entry"><span class="label">${esc(label)}</span><span class="value">${esc(value)}</span></div>`;
  return `<!doctype html><html lang="sr-Latn"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Podaci za kurirsku službu – ${esc(order.id)}</title><style>
@page{size:A4 portrait;margin:10mm}
*{box-sizing:border-box}
body{font:11pt/1.35 Arial,sans-serif;color:#192c36;background:white;margin:0;overflow-wrap:anywhere}
main{max-width:186mm;margin:0 auto;padding:4mm}
@media print{main{max-width:none;padding:0}body{margin:0;font-size:10pt;line-height:1.25}section{padding:2.5mm;margin-bottom:2.5mm}.entry{padding:1mm 0}
main.compact{font-size:9pt;line-height:1.18}
main.compact header{padding-bottom:1.5mm;margin-bottom:2mm}
main.compact h1{font-size:16pt;margin:0}
main.compact h2{font-size:10pt;margin:0 0 1mm}
main.compact p{margin:.5mm 0}
main.compact section{padding:1.7mm;margin-bottom:1.5mm}
main.compact .columns{gap:3mm}
main.compact .entry{padding:.4mm 0}
main.compact .label{flex-basis:34%}
main.compact .cod{font-size:16pt;margin:1mm 0}
main.compact footer{font-size:8pt;margin-top:1mm}
}
header{border-bottom:2px solid #193741;padding-bottom:3mm;margin-bottom:4mm}
h1{font-size:19pt;margin:0 0 1mm}h2{font-size:11pt;text-transform:uppercase;letter-spacing:.04em;margin:0 0 2mm;color:#334a55}
p{margin:1mm 0}
.columns{display:grid;grid-template-columns:1fr 1fr;gap:4mm}
section{border:1px solid #b7c3c8;padding:3mm;margin:0 0 3mm;break-inside:avoid}
.entry{display:flex;gap:3mm;justify-content:space-between;border-bottom:1px solid #e1e7e9;padding:1.3mm 0}
.entry:last-child{border-bottom:0}
.label{color:#40535c;flex:0 0 42%}.value{font-weight:600;text-align:right}
.cod{font-size:20pt;color:#172e36;font-weight:bold;margin:2mm 0}
footer{margin-top:2mm;color:#41535a;font-size:9pt}
@media screen and (max-width:600px){.columns{grid-template-columns:1fr}}
</style></head><body><main${longContent?' class="compact"':''}>
<header><h1>Podaci za kurirsku službu</h1><p><strong>Porudžbina: ${esc(order.id)}</strong> &nbsp; · &nbsp; Datum pripreme: ${esc(date.format(new Date()))}</p></header>
<div class="columns">
<section><h2>Pošiljalac</h2><p><strong>${esc(sender.name)}</strong></p><p>${esc(sender.identifiers)}</p><p>Sedište: ${esc(sender.address)}</p><p><strong>Preuzimanje:</strong> ${esc(origin)}</p><p>Telefon: ${esc(sender.phone)}</p><p>${esc(sender.email)}</p></section>
<section><h2>Primalac</h2><p><strong>${esc(customer.firstName+' '+customer.lastName)}</strong></p><p>${esc(delivery.method==='Paketomat'?'Dostava na adresu · želja za naknadnim preusmeravanjem na paketomat':delivery.method)}</p><p>${esc(address)}</p><p>${esc(delivery.postalCode+' '+delivery.city)}</p><p>Telefon: ${esc(customer.phone)}</p></section>
</div>
<section><h2>Otkupnina za celu pošiljku</h2><div class="cod">${esc(money(cod/100))}</div>
${cell('Roba',money(goods/100))}${cell('Dostava u porudžbini',money(shipping/100))}${cell('Ukupno potvrđeno',money(total/100))}
${cell('Način naplate',cod?'Pouzećem':'Bez otkupnine – naplata evidentirana')}
${cod?`${cell('Uplatiti na račun',sender.account)}${cell('Primalac otkupnine',sender.name)}${cell('Referenca / broj porudžbine',order.id)}`:''}
<p>Trošak prevoza tereti pošiljaoca. Kupcu ne naplaćivati dostavu dodatno preko navedenog iznosa otkupnine.</p></section>
<section><h2>Pošiljka</h2>
${cell('Sadržaj','Morska so – prehrambeni proizvodi')}${cell('Broj paketa u pošiljci',count)}
${cell('Neto masa robe (bez ambalaže)',net===null?'Nije izračunata':kg(net))}
${cell('Ukupna izmerena masa sa ambalažom',gross===null?'________ kg (izmeriti)':kg(Math.round(gross*1000)))}
${cell('Kurirska služba',text(courier)||'_________________')}
${cell('Broj pošiljke',text(trackingNumber)||'_________________')}
<p><strong>Napomena za dostavu:</strong> ${esc(delivery.note)||'—'}</p></section>
<footer>Pomoćni dokument za predaju podataka kuriru. Nije zvanična kurirska nalepnica, tovarni list ni fiskalni račun. Proveriti masu, način naplate, paketomat i referencu sa izabranim prevoznikom.</footer></main></body></html>`;
}
