// Extract text only; the uploaded/preloaded original is never rendered,
// regenerated, rewritten or sent by this module. No external service receives it.
const limit=5*1024*1024;
const amountPattern='(?:[0-9]{1,3}(?:\\.[0-9]{3})+|[0-9]+),[0-9]{2}';
const cents=s=>Number(s.replace(/\./g,'').replace(',',''));
const unique=(lines,pattern)=>{
  const matches=lines.map(line=>line.match(pattern)).filter(Boolean);
  if(matches.length!==1)throw new Error('Nedostaje ili se ponavlja obavezni podatak na originalu.');
  return matches[0];
};
const zone=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Belgrade',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
export function belgradeLocalToIso(value){
  const m=/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(value);
  if(!m)throw Error('Neispravno vreme izdavanja (Beograd).');
  const parts=m.slice(1).map(x=>Number(x||0)),[year,month,day,hour,minute,second]=parts;
  const naive=Date.UTC(year,month-1,day,hour,minute,second);
  // Serbian civil time can have two offsets at a DST transition. Do not guess.
  const matches=[60,120].map(offset=>new Date(naive-offset*60000)).filter(d=>{
    const fields=Object.fromEntries(zone.formatToParts(d).map(p=>[p.type,p.value]));
    return ['year','month','day','hour','minute','second'].every((key,i)=>Number(fields[key])===parts[i]);
  });
  if(matches.length!==1)throw Error('Neispravno ili nejednoznačno vreme izdavanja (Beograd).');
  return matches[0].toISOString();
}
export function parseFiscalText(text,expectedAmount){
  const lines=String(text).normalize('NFC').split(/\r?\n/).map(s=>s.replace(/\s+/g,' ').trim()).filter(Boolean);
  unique(lines,/^=+\s*FISKALNI RAČUN\s*=+$/i);
  unique(lines,/^-+\s*PROMET PRODAJA\s*-+$/i);
  unique(lines,/^=+\s*KRAJ FISKALNOG RAČUNA\s*=+$/i);
  unique(lines,/^PIB:\s*115051176$/i);
  unique(lines,/^Mesto prodaje:\s*1428454-\s*Adriatic Trade Webshop$/i);
  const [,pfrNumber]=unique(lines,/^PFR broj računa:\s*([a-z0-9]{8}-[a-z0-9]{8}-[1-9]\d{0,21})$/i);
  const [,day,month,year,hour,minute,second]=unique(lines,/^PFR vreme:\s*(\d{2})\.(\d{2})\.(\d{4})\.?\s+(\d{2}):(\d{2}):(\d{2})$/i);
  const dateTime=`${year}-${month}-${day}T${hour}:${minute}:${second}`;
  const issuedAt=belgradeLocalToIso(dateTime);
  const [,gross]=unique(lines,new RegExp('^Ukupan iznos:\\s*('+amountPattern+')$','i'));
  const amountCents=cents(gross);
  if(!Number.isSafeInteger(amountCents)||amountCents<=0||amountCents!==Math.round(expectedAmount*100))throw Error('Iznos na originalu ne odgovara iznosu porudžbine.');
  const payments=lines.map(s=>s.match(new RegExp('^(Instant plaćanje|Gotovina|Platna kartica|Ček|Prenos na račun|Vaučer|Drugo bezgotovinsko plaćanje|Drugo):\\s*('+amountPattern+')$','i'))).filter(Boolean);
  if(payments.length!==1||cents(payments[0][2])!==amountCents)throw Error('Način plaćanja na originalu nije jednoznačno očitan.');
  return {pfrNumber,issuedAt,dateTime,amount:amountCents/100,payment:payments[0][1]};
}
// The webshop's NBS IPS QR contains a transfer instruction, not a
// merchant-acquiring payment at a point of sale. Match the fiscal label strictly.
export function assertFiscalPayment(payment,kind){
  if(kind==='nbs-qr'&&!/^prenos na račun$/i.test(payment))
    throw Error('Za uplatu preko našeg NBS IPS QR koda očekuje se „Prenos na račun“; očitano je „'+payment+'“. Proverite original.');
  if(kind==='cod'&&!/^drugo(?: bezgotovinsko plaćanje)?$/i.test(payment))
    throw Error('Proverite način plaćanja za pouzeće. Unesite podatke ručno ako je ispravan.');
}
export async function readFiscalPdf(file,expectedAmount){
  if(!file||!file.size||file.size>limit)throw Error('Originalni PDF mora imati najviše 5 MB.');
  const lib=await import('../vendor/pdfjs/pdf.min.mjs');
  lib.GlobalWorkerOptions.workerSrc=new URL('../vendor/pdfjs/pdf.worker.min.mjs',import.meta.url).href;
  const loading=lib.getDocument({data:new Uint8Array(await file.arrayBuffer()),isEvalSupported:false,useSystemFonts:false,disableFontFace:true,verbosity:0,enableXfa:false,useWasm:false});
  let timer;
  try{
    return await Promise.race([(async()=>{
      const doc=await loading.promise;if(doc.numPages<1||doc.numPages>20)throw Error('Nepodržan broj stranica originala.');
      const pages=[];
      for(let n=1;n<=doc.numPages;n++){
        const page=await doc.getPage(n),content=await page.getTextContent();
        pages.push(content.items.map(i=>typeof i.str==='string'?i.str+(i.hasEOL?'\n':' '):'').join(''));
      }
      return parseFiscalText(pages.join('\n'),expectedAmount);
    })(),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Očitavanje PDF-a je predugo trajalo.')),15000);})]);
  }finally{clearTimeout(timer);await loading.destroy().catch(()=>{});}
}
export function originalPdfFile(pdf){
  if(!pdf||typeof pdf.filename!=='string'||typeof pdf.data!=='string'||pdf.data.length>Math.ceil(limit/3)*4)throw Error('Nepouzdan PDF prilog.');
  const bytes=Uint8Array.from(atob(pdf.data),c=>c.charCodeAt(0));
  if(bytes.length>limit||!['%', 'P','D','F','-'].every((v,i)=>bytes[i]===v.charCodeAt(0)))throw Error('Neispravan PDF prilog.');
  return new File([bytes],pdf.filename,{type:'application/pdf'});
}
