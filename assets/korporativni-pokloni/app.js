import { buildInquiryMailto } from './mailto.mjs';
import { bags, mugs, mugName, packages, quoteLabel, singles, smallPackages } from './catalog.mjs';

const $ = selector => document.querySelector(selector);
const withReelLogo=s=>s.replaceAll('Reel Chocolate','<span class="reel-brand" style="display:inline-flex;align-items:center;gap:.35em;vertical-align:middle;white-space:nowrap"><img src="https://www.reelchocolate.com/themes/custom/reel/logo.svg" alt="" width="30" height="30" loading="lazy" referrerpolicy="no-referrer" style="width:30px;height:30px;object-fit:contain;flex:none">Reel Chocolate</span>');
const assetPath = new URL('./assets/', import.meta.url).pathname;
const productImage = item => `${assetPath}paket-${Number(item.id.slice(1))}.webp`;
const quoteKey = 'adriatic-quote-v1';
const products = new Map([
  ...packages.map(item => [item.id, { ...item, type: 'package' }]),
  ...smallPackages.map(item => [item.id, { ...item, type: 'small' }]),
  ...singles.map(item => [item.id, { ...item, type: 'single' }]),
]);

function getMug(id) {
  return mugs.find(mug => mug.id === id) ?? mugs[0];
}

let selection = [];
try {
  const saved = JSON.parse(localStorage.getItem(quoteKey) || '[]');
  if (Array.isArray(saved)) {
    selection = saved.filter(row => row && products.has(row.id) &&
      Number.isInteger(row.qty) && row.qty > 0 && row.qty <= 100000).map(row => {
      const bag = Number(row.bag);
      return {
        id: row.id, qty: row.qty,
        bag: Object.hasOwn(bags, bag) && Number.isInteger(bag) ? bag : 0,
        mug: products.get(row.id).mug ? getMug(row.mug).id : '',
      };
    });
  }
} catch {}

function describe(row) {
  const item = products.get(row.id);
  const packaging = item.type === 'package' ? bags[row.bag]
    : item.type === 'small' ? bags[0] : 'Bez dodatne poklon ambalaže';
  return item.mug ? [packaging, mugName(getMug(row.mug))] : [packaging];
}

function drawPackages(filter = 'all') {
  const list = packages.filter(item => filter === 'all' ||
    (filter === 'no-alcohol' && !item.alcohol) || (filter === 'calendar' && item.calendar));
  $('#packages').innerHTML = list.map(item => `
    <article class="package-card">
      <a href="#${item.id}" class="card-photo" data-open="${item.id}" aria-label="Pogledajte paket ${item.name}">
        <img src="${productImage(item)}" width="1150" height="768" alt="Predlog paketa ${item.name} sa oznakom Tvoj brend" loading="lazy">
        <span class="code">${item.id} / ${item.alcohol ? 'GURMANSKI POKLON' : 'BEZ ALKOHOLA'}</span>
      </a>
      <div class="card-title"><h3>${item.name}</h3><span class="arrow" aria-hidden="true">→</span></div>
      <p class="card-desc">${withReelLogo(item.short)}</p>
      <div class="card-foot"><strong>${quoteLabel}</strong>
        <button class="detail-button" data-open="${item.id}">Sadržaj i ambalaža</button>
      </div>
    </article>`).join('');
}

$('#small-packages').innerHTML = smallPackages.map(item => `
  <article class="small-row">
    <span class="small-code">${item.id}</span><h3>${item.name}</h3>
    <div class="small-price"><strong>${quoteLabel}</strong>
      ${item.mug
        ? `<button data-open="${item.id}" aria-label="Izaberi šolju za paket ${item.name}">Izaberi šolju</button>`
        : `<button data-add="${item.id}" aria-label="Dodaj ${item.name} u upit">Dodaj u upit +</button>`}
    </div>
  </article>`).join('');

$('#singles').innerHTML = singles.map(item => `
  <article class="single-card">
    <img src="${assetPath}${item.image}" width="495" height="495" alt="${item.name} sa oznakom Tvoj brend" loading="lazy">
    <div><h3>${item.name}</h3><p>${item.desc}</p><strong>${quoteLabel}</strong>
      ${item.mug
        ? '<a class="detail-button" href="#solje">Pogledaj modele</a>'
        : `<button class="detail-button" data-add="${item.id}">Dodaj u upit +</button>`}
      ${item.id === 'S01' ? '<a class="detail-button" href="#kalendar">Pogledaj primer</a>' : ''}
    </div>
  </article>`).join('');

$('#mugs').innerHTML = mugs.map(mug => `
  <article class="mug-card">
    <img src="${assetPath}${mug.image}" width="600" height="600" alt="${mugName(mug)} sa oznakom Tvoj brend" loading="lazy">
    <h3>${mug.name}</h3><p>${mug.variant} · 300 ml</p>
    <button class="detail-button" data-add="S02" data-mug="${mug.id}" aria-label="Dodaj ${mugName(mug)} u upit">Dodaj u upit +</button>
  </article>`).join('');

function openDetail(id) {
  const item = products.get(id);
  if (!item) return;
  const isPackage = item.type === 'package';
  const image = isPackage ? productImage(item) : `${assetPath}${mugs[0].image}`;
  $('#detail-content').innerHTML = `
    <div class="detail-layout">
      <img id="detail-image" src="${image}" width="1150" height="768" alt="${isPackage ? `Predlog paketa ${item.name}` : mugName(mugs[0])}">
      <div class="detail-info">
        <p class="eyebrow">${item.id} / PERSONALIZOVANI POKLON</p>
        <h2 id="detail-title">${item.name}</h2>
        ${isPackage ? `<ul>${item.items.map(entry => `<li>${withReelLogo(entry)}</li>`).join('')}</ul>` : `<p>${item.desc}</p>`}
        ${isPackage
          ? `<label>Izaberite ambalažu<select id="bag-select">${bags.map((bag, i) => `<option value="${i}">${bag}</option>`).join('')}</select></label>`
          : `<p class="fine">${bags[0]}</p>`}
        ${item.mug ? `<label>Izaberite šolju<select id="mug-select">
          ${mugs.map(mug => `<option value="${mug.id}">${mugName(mug)}</option>`).join('')}
        </select></label><a class="detail-button" id="see-models" href="#solje">Pogledaj modele</a>` : ''}
        <div class="detail-price">${quoteLabel}</div>
        <label>Okvirna količina paketa<input id="detail-qty" type="number" min="1" max="100000" step="1" value="1" inputmode="numeric"></label>
        <button class="button" id="add-package">Dodaj u upit <span>+</span></button>
        <p class="fine">Sadržaj, brendiranje i izabranu ambalažu potvrđujemo u ponudi.</p>
      </div>
    </div>`;
  const mugSelect = $('#mug-select');
  if (mugSelect) {
    $('#see-models').onclick = () => $('#details').close();
    if (!isPackage) mugSelect.onchange = () => {
      const mug = getMug(mugSelect.value);
      $('#detail-image').src = `${assetPath}${mug.image}`;
      $('#detail-image').alt = mugName(mug);
    };
  }
  $('#add-package').onclick = () => {
    const qty = $('#detail-qty');
    if (!qty.reportValidity()) return;
    add(id, Number($('#bag-select')?.value ?? 0), Number(qty.value), mugSelect?.value);
    $('#details').close();
  };
  $('#details').showModal();
}

function add(id, bag = 0, qty = 1, mugId) {
  const mug = products.get(id).mug ? getMug(mugId).id : '';
  const matching = selection.find(row => row.id === id && row.bag === bag && row.mug === mug);
  if (matching) matching.qty = Math.min(100000, matching.qty + qty);
  else selection.push({ id, bag, qty, mug });
  renderSelection();
  toast('Dodato u vaš upit');
}

function renderSelection() {
  try { localStorage.setItem(quoteKey, JSON.stringify(selection)); } catch {}
  $('#count').textContent = selection.length;
  $('#selection').innerHTML = selection.length ? selection.map((row, i) => {
    const item = products.get(row.id);
    return `
      <div class="selection-item">
        <div>${item.id} · ${item.name}<small>${describe(row).join('<br>')}</small></div>
        <label>Količina<input type="number" min="1" max="100000" step="1" inputmode="numeric" data-qty="${i}" value="${row.qty}" aria-label="Količina za ${item.name}"></label>
        <button class="remove" data-remove="${i}" aria-label="Ukloni ${item.name}">×</button>
      </div>`;
  }).join('') + `<p class="quote-total">${quoteLabel}</p>`
    : '<p class="empty">Dodajte pakete iz kolekcije ili nam opišite svoju ideju u napomeni.</p>';
}

function inquiry() {
  const data = new FormData($('#quote-form'));
  let body = `Poštovani,\n\nMolim vas za ponudu korporativnih poklona.\n\nIme i prezime: ${data.get('name')}\nKompanija: ${data.get('company')}\nMejl: ${data.get('email')}\n\n`;
  if (selection.length) {
    body += 'Odabrani pokloni:\n' + selection.map(row => {
      const item = products.get(row.id);
      return `${item.id} — ${item.name}\n${describe(row).join('\n')}\nKoličina: ${row.qty}\n`;
    }).join('\n');
  }
  return body + `\nNapomena: ${data.get('note') || '—'}\n\nMolim vas da navedete cenu i potvrdite raspoloživost, rok i mogućnosti personalizacije.\n\nSrdačan pozdrav,\n${data.get('name')}`;
}

let toastTimer;
function toast(message) {
  $('#toast').textContent = message;
  $('#toast').classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('#toast').classList.remove('visible'), 2800);
}

async function copy(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.createElement('textarea');
    area.value = text;
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.append(area);
    area.select();
    const done = document.execCommand('copy');
    area.remove();
    return done;
  }
}

document.addEventListener('click', event => {
  const open = event.target.closest('[data-open]');
  if (open) {
    event.preventDefault();
    openDetail(open.dataset.open);
  }
  const addButton = event.target.closest('[data-add]');
  if (addButton) add(addButton.dataset.add, 0, 1, addButton.dataset.mug);
  const remove = event.target.closest('[data-remove]');
  if (remove) {
    selection.splice(Number(remove.dataset.remove), 1);
    renderSelection();
  }
});

document.addEventListener('change', event => {
  if (!event.target.matches('[data-qty]')) return;
  if (event.target.checkValidity()) {
    selection[Number(event.target.dataset.qty)].qty = Number(event.target.value);
    renderSelection();
  } else event.target.reportValidity();
});

document.querySelectorAll('[data-filter]').forEach(button => {
  button.onclick = () => {
    document.querySelectorAll('[data-filter]').forEach(filter => {
      filter.classList.toggle('active', filter === button);
      filter.setAttribute('aria-pressed', String(filter === button));
    });
    drawPackages(button.dataset.filter);
  };
});

$('.close').onclick = () => $('#details').close();
$('#details').addEventListener('click', event => {
  if (event.target !== $('#details')) return;
  const rect = $('#details').getBoundingClientRect();
  if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) {
    $('#details').close();
  }
});

$('#quote-form').addEventListener('submit', event => {
  event.preventDefault();
  location.href = buildInquiryMailto(new FormData(event.target).get('company'), inquiry());
  $('#form-status').textContent = 'Upit je pripremljen za vaš program za mejl, latinicom bez kvačica radi pouzdanog prikaza. Za originalan tekst sa srpskim slovima koristite „Kopiraj tekst upita”.';
});

$('.copy-inquiry').onclick = async () => {
  if (!$('#quote-form').reportValidity()) return;
  const ok = await copy(inquiry());
  $('#form-status').textContent = ok
    ? 'Tekst upita je kopiran. Pošaljite ga na info@adriatictrade.rs.'
    : 'Kopiranje nije uspelo. Koristite dugme za pripremu mejla.';
};

$('#share').onclick = async () => {
  const url='https://adriatictrade.rs/korporativni-pokloni';
  if (navigator.share) {
    try {
      await navigator.share({ title: 'Korporativni pokloni — Adriatic Trade', url });
    } catch (error) {
      if (error.name !== 'AbortError') toast(await copy(url) ? 'Link kolekcije je kopiran.' : 'Link je u adresnoj traci.');
    }
  } else toast(await copy(url) ? 'Link kolekcije je kopiran.' : 'Link je u adresnoj traci.');
};

drawPackages();
renderSelection();
