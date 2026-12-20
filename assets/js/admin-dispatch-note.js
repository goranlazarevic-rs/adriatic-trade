const sender = {
  name: 'Adriatic Trade d.o.o.',
  address: 'Cvetna 6, 21208 Sremska Kamenica',
  identifiers: 'PIB 115051176 · MB 22109529',
  phone: '+381 69 444 2121',
};

const documentFont = 'Otpremnica';
const pdfScript = '/assets/vendor/jspdf-4.2.1.umd.min.js';
const fontFile = '/assets/vendor/dispatch-note-font.v1.base64';
const dateFormat = new Intl.DateTimeFormat('sr-Latn-RS', {
  day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Europe/Belgrade',
});
const statusLabels = { new: 'Nova', confirmed: 'Potvrđena', shipped: 'Poslata', rejected: 'Odbijena', cancelled: 'Otkazana' };
const componentNames = {
  10086: 'Cvet soli 100 g – natron vrećica – BIO',
  10012: 'Cvet soli 125 g – kutija sa plutanim poklopcem',
  10240: 'Nerafinisana sitna morska so 500 g',
  10306: 'Nerafinisana sitna morska so 600 g ZIP',
  10307: 'Nerafinisana krupna morska so 600 g ZIP',
};
let resources;

function loadPdfResources() {
  if (!resources) {
    const pdf = new Promise((resolve, reject) => {
      if (window.jspdf?.jsPDF) {
        resolve(window.jspdf.jsPDF);
        return;
      }
      const script = document.createElement('script');
      script.src = pdfScript;
      script.onload = () => {
        if (window.jspdf?.jsPDF) resolve(window.jspdf.jsPDF);
        else reject(new Error('Biblioteka za PDF nije učitana.'));
      };
      script.onerror = () => {
        script.remove();
        reject(new Error('Biblioteka za PDF nije dostupna.'));
      };
      document.head.append(script);
    });
    const font = fetch(fontFile).then(response => {
      if (!response.ok) throw new Error('Font za otpremnicu nije dostupan.');
      return response.text();
    });
    resources = Promise.all([pdf, font]).catch(error => {
      resources = null;
      throw error;
    });
  }
  return resources;
}

const textValue = value => String(value ?? '').replace(/\s+/gu, ' ').trim().normalize('NFC');

export async function createDispatchNote(order, { origin, lockerAddress, courier, trackingNumber } = {}) {
  const [Pdf, font] = await loadPdfResources();
  const doc = new Pdf({ format: 'a4', unit: 'mm', compress: true, putOnlyUsedFonts: true });
  const title = `Otpremnica OT-${textValue(order.id)}`;
  doc.setProperties({ title, author: sender.name });
  doc.addFileToVFS('Otpremnica.ttf', font.trim());
  doc.addFont('Otpremnica.ttf', documentFont, 'normal');
  doc.setFont(documentFont);

  const glyphs = doc.internal.getFont().metadata;
  const fallbackCanvas = document.createElement('canvas');
  const context = fallbackCanvas.getContext('2d');
  const mmToRaster = 300 / 25.4;
  const ink = '#172e36';
  const muted = '#41535a';
  const left = 16;
  const right = 194;
  const contentWidth = right - left;
  const lineHeight = 5;
  const bottom = 269;

  // Keep Serbian and other supported characters as selectable PDF text.
  // When the embedded font lacks a character, preserve it using browser font fallback.
  const vectorSafe = value => [...value].every(character => glyphs.characterToGlyph(character.codePointAt(0)) > 0);
  function measureFallback(value, size) {
    context.font = `${size * 300 / 72}px "DejaVu Sans", Arial, sans-serif`;
    return context.measureText(value).width / mmToRaster;
  }
  function linesFor(value, width, size = 10) {
    const text = textValue(value);
    doc.setFontSize(size);
    if (!text || vectorSafe(text)) return doc.splitTextToSize(text, width);
    const lines = [];
    let line = '';
    for (const word of text.split(' ')) {
      const candidate = line ? line + ' ' + word : word;
      if (measureFallback(candidate, size) <= width) {
        line = candidate;
        continue;
      }
      if (line) lines.push(line);
      line = '';
      for (const character of word) {
        if (line && measureFallback(line + character, size) > width) {
          lines.push(line);
          line = '';
        }
        line += character;
      }
    }
    if (line) lines.push(line);
    return lines;
  }
  function lineAt(value, x, y, size = 10, color = ink, align = 'left') {
    const text = textValue(value);
    if (!text) return;
    if (vectorSafe(text)) {
      doc.setFontSize(size);
      doc.setTextColor(color);
      doc.text(text, x, y, { align });
      return;
    }
    const width = measureFallback(text, size);
    const height = size * 25.4 / 72;
    fallbackCanvas.width = Math.ceil(width * mmToRaster) + 4;
    fallbackCanvas.height = Math.ceil(height * mmToRaster * 1.5);
    measureFallback(text, size);
    context.fillStyle = color;
    context.fillText(text, 2, height * mmToRaster);
    doc.addImage(fallbackCanvas, 'PNG', x, y - height, fallbackCanvas.width / mmToRaster, fallbackCanvas.height / mmToRaster);
  }
  function block(lines, x, y, width) {
    for (const value of lines.filter(Boolean)) {
      for (const line of linesFor(value, width)) {
        lineAt(line, x, y);
        y += lineHeight;
      }
    }
    return y;
  }

  const customer = order.customer ?? {};
  const delivery = order.delivery ?? {};
  const pickup = order.events?.some(event => event.event_type === 'local_pickup_approved');
  const local = pickup || order.courier === 'Lična dostava' || order.events?.some(event => event.event_type === 'local_delivery_approved');
  const toLocker = !local && delivery.method === 'Paketomat';
  const localAddress = local && order.operations?.localDelivery?.location;
  const address = pickup ? localAddress || 'Mesto preuzimanja: dogovoriti u Novom Sadu' : localAddress || delivery.address || (toLocker ? lockerAddress : '');
  const outgoing = ['rejected', 'cancelled'].includes(order.status) || order.operations?.fulfillment === 'returned';
  const issued = dateFormat.format(order.shippedAt ? new Date(order.shippedAt) : new Date());

  lineAt('OTPREMNICA', left, 27, 24);
  lineAt(`Br. OT-${order.id}`, right, 21, 11, ink, 'right');
  lineAt(`Datum: ${issued}`, right, 27, 10, muted, 'right');
  lineAt(`Porudžbina: ${order.id}`, left, 37, 10, muted);
  const status = order.operations?.fulfillment === 'returned' ? 'Vraćena' : statusLabels[order.status];
  if (status) lineAt(outgoing ? `${status.toLocaleUpperCase('sr-Latn')} • Van upotrebe za otpremu` : status, right, 37, 10, outgoing ? '#a42a27' : muted, 'right');

  const cardWidth = 82;
  const recipientX = 108;
  lineAt('POŠILJALAC', left, 51, 10, muted);
  lineAt(pickup?'PRIMALAC I MESTO PREUZIMANJA':'PRIMALAC I ADRESA DOSTAVE', recipientX, 51, 10, muted);
  const senderBottom = block([
    sender.name, sender.address, sender.identifiers, sender.phone,
    origin && `Mesto otpreme: ${origin}`,
  ], left, 58, cardWidth);
  const recipientBottom = block([
    `${customer.firstName ?? ''} ${customer.lastName ?? ''}`,
    toLocker && 'Paketomat',
    address || (toLocker && 'Lokacija paketomata: __________________'),
    pickup ? 'Novi Sad' : `${delivery.postalCode ?? ''} ${delivery.city ?? ''}`,
    customer.phone,
  ], recipientX, 58, cardWidth);

  let y = Math.max(senderBottom, recipientBottom) + 6;
  if (!local) {
    lineAt('Prevoznik', left, y, 10, muted);
    y = block([
      textValue(courier || order.courier) || 'Naziv: __________________________',
      'Adresa, PIB i MB prevoznika: __________________________',
      (trackingNumber || order.trackingNumber) && `Broj pošiljke: ${trackingNumber || order.trackingNumber}`,
    ], left + 30, y, contentWidth - 30);
  } else {
    lineAt(pickup?'Lično preuzimanje':'Lična dostava', left, y, 10, muted);
    y += lineHeight;
  }
  y += 5;

  function tableHeader() {
    doc.setFillColor('#e9eef0');
    doc.rect(left, y, contentWidth, 9, 'F');
    lineAt('Šifra', left + 3, y + 6);
    lineAt('Artikal', left + 28, y + 6);
    lineAt('Kol. (kom.)', right - 5, y + 6, 10, ink, 'right');
    y += 9;
  }
  function startNextPage() {
    doc.addPage();
    lineAt(title, left, 24, 12);
    y = 31;
  }
  tableHeader();
  function printRow(sku, name, qty, component = false) {
    const label = linesFor(name || sku, 121, component ? 9 : 10);
    const height = Math.max(9, label.length * lineHeight + 4);
    if (y + height > bottom) {
      startNextPage();
      tableHeader();
    }
    lineAt(sku, left + 3, y + 6, 9, muted);
    label.forEach((line, index) => lineAt(line, left + (component ? 32 : 28), y + 6 + index * lineHeight, component ? 9 : 10));
    lineAt(qty, right - 5, y + 6, 10, ink, 'right');
    y += height;
    doc.setDrawColor('#d5dee1');
    doc.line(left, y, right, y);
  }
  for (const item of order.items ?? []) {
    printRow(item.sku, item.name, item.qty);
    for (const component of item.bundleComponents ?? []) {
      printRow(component.sku, componentNames[component.sku] || `Artikal ${component.sku}`, item.qty * component.units, true);
    }
  }
  if (y + 28 > bottom) startNextPage();
  y += 19;
  doc.setDrawColor('#809097');
  doc.line(left, y, left + 72, y);
  doc.line(recipientX, y, recipientX + 72, y);
  lineAt('Predao robu · ime i potpis', left, y + 6, 9, muted);
  lineAt(local ? 'Primio robu · ime i potpis' : 'Preuzeo za prevoz · ime i potpis', recipientX, y + 6, 9, muted);

  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page++) {
    doc.setPage(page);
    lineAt(`${page} / ${pages}`, right, 284, 9, muted, 'right');
  }
  return doc.output('blob');
}
