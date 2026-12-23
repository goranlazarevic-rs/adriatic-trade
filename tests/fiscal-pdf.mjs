import test from 'node:test';
import assert from 'node:assert/strict';
import {parseFiscalText,belgradeLocalToIso,originalPdfFile,assertFiscalPayment} from '../assets/js/fiscal-pdf.js';
const sample=`==== FISKALNI RAČUN ====
PIB: 115051176
Mesto prodaje: 1428454-Adriatic Trade Webshop
----- PROMET PRODAJA -----
Ukupan iznos: 2.093,00
Instant plaćanje: 2.093,00
PFR vreme: 21.12.2026 10:46:22
PFR broj računa: TEST0001-TEST0002-1
==== KRAJ FISKALNOG RAČUNA ====`;
test('reads unique fields and converts Beograd civil time independently of browser timezone',()=>{
 const fields=parseFiscalText(sample,2093);
 assert.deepEqual(fields,{pfrNumber:'TEST0001-TEST0002-1',issuedAt:'2026-12-21T09:46:22.000Z',dateTime:'2026-12-21T10:46:22',amount:2093,payment:'Instant plaćanje'});
 assert.equal(belgradeLocalToIso('2026-07-21T10:46:22'),'2026-07-21T08:46:22.000Z');
 for(const date of ['2026-02-30T11:00:00','2026-03-29T02:30:00','2026-10-25T02:30:00'])assert.throws(()=>belgradeLocalToIso(date));
});
test('rejects wrong issuer, location, kind, mismatched amount, missing payment, invalid or duplicate PFR',()=>{
 for(const text of [
  sample.replace('115051176','111111111'),sample.replace('1428454-','9999999-'),
  sample.replace('PROMET PRODAJA','PROMET REFUNDACIJA'),sample.replace('FISKALNI RAČUN','PREDRAČUN'),
  sample.replace('Ukupan iznos: 2.093','Ukupan iznos: 3.093'),
  sample.replace('Instant plaćanje: 2.093','Instant plaćanje: 2.094'),
  sample.replace('TEST0001-TEST0002-1','3-2026'),
  sample+'\nPFR broj računa: TEST0001-TEST0002-2'
 ])assert.throws(()=>parseFiscalText(text,2093));
});
test('original byte stream is kept unchanged in PDF file',async()=>{
 const source=Buffer.from('%PDF-1.4 SYNTHETIC');
 const file=originalPdfFile({filename:'test.pdf',data:source.toString('base64')});
 assert.deepEqual(Buffer.from(await file.arrayBuffer()),source);
 assert.throws(()=>originalPdfFile({filename:'test.pdf',data:Buffer.from('NOT A PDF').toString('base64')}));
});

test('NBS IPS QR bank-transfer receipt matches the real Minimax fiscal label, not POS instant payment',()=>{
 const transfer=sample.replaceAll('2.093,00','1.400,00').replace('Instant plaćanje:','Prenos na račun:');
 const fields=parseFiscalText(transfer,1400);
 assert.equal(fields.amount,1400);
 assert.equal(fields.payment,'Prenos na račun');
 assert.doesNotThrow(()=>assertFiscalPayment(fields.payment,'nbs-qr'));
 for(const wrong of ['Instant plaćanje','Gotovina','Platna kartica','Ček','Vaučer','Drugo','Drugo bezgotovinsko plaćanje']){
  const parsed=parseFiscalText(transfer.replace('Prenos na račun:',wrong+':'),1400);
  assert.throws(()=>assertFiscalPayment(parsed.payment,'nbs-qr'),/Prenos na račun/);
 }
 assert.throws(()=>parseFiscalText(transfer+'\nGotovina: 1.400,00',1400));
 assert.throws(()=>parseFiscalText(transfer.replace('Prenos na račun: 1.400','Prenos na račun: 1.401'),1400));
 assert.throws(()=>parseFiscalText(transfer,1399));
 assert.doesNotThrow(()=>assertFiscalPayment('Drugo','cod'));
 assert.doesNotThrow(()=>assertFiscalPayment('Drugo bezgotovinsko plaćanje','cod'));
 assert.throws(()=>assertFiscalPayment(fields.payment,'cod'));
});
