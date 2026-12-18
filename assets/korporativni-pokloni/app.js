import { buildInquiryMailto } from './mailto.mjs';
import { bags, mugs, mugName, packages, quoteLabel, singles, smallPackages } from './catalog.mjs';

const $ = selector => document.querySelector(selector);
const assetPath = new URL('./assets/', import.meta.url).pathname;
const imageUrl = name => `${assetPath}${name}?v=premijum-3`;
const quoteKey = 'adriatic-quote-v1';
const makerPhotos = [
  { match: /Deurić Merlot/i, image: 'deuric-merlot-original.webp', alt: 'Originalna boca vina Deurić Merlot',
    name: 'Deurić Merlot, 0,75 l', caption: 'Fotografija vinarije', url: 'https://shop.vinarijadeuric.com/proizvod/merlot/' },
  { match: /r[eé]el/i, image: 'reel-chocolate-original.webp', alt: 'Originalna Réel čokolada sa zlatnim logotipom na pakovanju',
    name: 'Réel Chocolate', caption: 'Primer originalne ambalaže', url: 'https://www.reelchocolate.com/cokolade/cokoladne-table/crna-cokolada/100-ljubav' },
];
const products = new Map([
  ...packages.map(item => [item.id, { ...item, type: 'package' }]),
  ...smallPackages.map(item => [item.id, { ...item, type: 'small' }]),
  ...singles.map(item => [item.id, { ...item, type: 'single', mug: item.mug_models }]),
]);

function getMug(id) {
  return mugs.find(mug => mug.id === id) ?? mugs[0];
}

function normalizeSelection(id, qty, bag, mugId) {
  const item = products.get(id);
  return {
    id, qty,
    bag: item.packaging?.includes(bag) ? bag : item.packaging?.[0],
    mug: item.mug ? getMug(mugId).id : '',
  };
}

const selection = [];
function remember(row) {
  const matching = selection.find(saved => saved.id === row.id && saved.bag === row.bag && saved.mug === row.mug);
  if (matching) matching.qty = Math.min(100000, matching.qty + row.qty);
  else selection.push(row);
}

try {
  const saved = JSON.parse(localStorage.getItem(quoteKey) || '[]');
  if (Array.isArray(saved)) {
    for (const row of saved) {
      if (row && products.has(row.id) && Number.isInteger(row.qty) && row.qty > 0 && row.qty <= 100000) {
        // Older drafts stored numeric bag choices. Use the current default for these rows.
        remember(normalizeSelection(row.id, row.qty, row.bag, row.mug));
      }
    }
  }
} catch {}

const describe = row => [bags[row.bag], row.mug && mugName(getMug(row.mug))].filter(Boolean);

function drawPackages(filter = 'all') {
  const list = packages.filter(item => filter === 'all' ||
    (filter === 'no-alcohol' && !item.alcohol) || (filter === 'calendar' && item.calendar));
  $('#packages').innerHTML = list.map(item => `
    <article class="package-card">
      <a href="#${item.id}" class="card-photo" data-open="${item.id}" aria-label="Pogledajte paket ${item.name}">
        <img src="${imageUrl(item.image)}" width="1150" height="768" alt="Predlog paketa ${item.name} sa oznakom Tvoj brend" loading="lazy">
        <span class="code">${item.id} / ${item.alcohol ? 'GURMANSKI POKLON' : 'BEZ ALKOHOLA'}</span>
      </a>
      <div class="card-title"><h3>${item.name}</h3><span class="arrow" aria-hidden="true">→</span></div>
      <p class="card-desc">${item.subtitle}</p>
      <div class="card-foot"><strong>${quoteLabel}</strong>
        <button class="detail-button" data-open="${item.id}">Sadržaj i ambalaža</button>
      </div>
    </article>`).join('');
}

$('#small-packages').innerHTML = smallPackages.map(item => `
  <article class="small-row">
    <span class="small-code">${item.id}</span><div><h3>${item.name}</h3><p>${item.desc}</p></div>
    <div class="small-price"><strong>${quoteLabel}</strong>
      ${item.mug
        ? `<button data-open="${item.id}" aria-label="Izaberi šolju za paket ${item.name}">Izaberi šolju</button>`
        : `<button data-add="${item.id}" aria-label="Dodaj ${item.name} u upit">Dodaj u upit +</button>`}
    </div>
  </article>`).join('');

$('#singles').innerHTML = singles.map(item => `
  <article class="single-card${item.image ? '' : ' text-only'}">
    ${item.image ? `<img src="${imageUrl(item.image)}" width="495" height="495" alt="${item.name} sa oznakom Tvoj brend" loading="lazy">` : ''}
    <div><h3>${item.name}</h3><p>${item.description}</p><strong>${quoteLabel}</strong>
      <button class="detail-button" ${item.packaging ? 'data-open' : 'data-add'}="${item.id}">${item.packaging ? 'Izaberi i dodaj' : 'Dodaj u upit +'}</button>
      ${item.id === 'S01' ? '<a class="detail-button" href="#kalendar">Pogledaj primer</a>' : ''}
    </div>
  </article>`).join('');

$('#mugs').innerHTML = mugs.map(mug => `
  <article class="mug-card">
    <img src="${imageUrl(mug.image)}" width="600" height="600" alt="${mugName(mug)} sa oznakom Tvoj brend" loading="lazy">
    <h3>${mug.name}</h3><p>${mug.variant} · 300 ml</p>
    <button class="detail-button" data-open="S02" data-mug="${mug.id}" aria-label="Izaberi ${mugName(mug)} za upit">Izaberi i dodaj</button>
  </article>`).join('');

function openDetail(id, mugId) {
  const item = products.get(id);
  if (!item) return;
  const isPackage = item.type === 'package';
  const mug = getMug(mugId);
  const showMugImage = id === 'S02' || item.type === 'small';
  const image = showMugImage ? mug.image : item.image;
  const references = makerPhotos.filter(photo => item.items?.some(entry => photo.match.test(entry)));
  $('#detail-content').innerHTML = `
    <div class="detail-layout${image ? '' : ' text-only'}">
      ${image ? `<img id="detail-image" src="${imageUrl(image)}" width="1150" height="768" alt="${showMugImage ? mugName(mug) : item.name}">` : ''}
      <div class="detail-info">
        <p class="eyebrow">${item.id} / PERSONALIZOVANI POKLON</p>
        <h2 id="detail-title">${item.name}</h2>
        ${isPackage ? `<ul>${item.items.map((entry, index) => `<li${item.mug && index === 0 ? ' id="package-mug"' : ''}>${entry}</li>`).join('')}</ul>` : `<p>${item.description ?? item.desc}</p>`}
        ${references.length ? `<div class="product-references">${references.map(photo => `
          <a class="product-reference" href="${photo.url}" target="_blank" rel="noopener">
            <img src="${imageUrl(photo.image)}" alt="${photo.alt}">
            <span>${photo.name}<small>${photo.caption}</small></span>
          </a>`).join('')}</div>` : ''}
        ${item.packaging.length > 1
          ? `<label>Izaberite ambalažu<select id="bag-select">${item.packaging.map(bag => `<option value="${bag}">${bags[bag]}</option>`).join('')}</select></label>`
          : `<p class="fine">${bags[item.packaging[0]]}</p>`}
        ${item.mug ? `<label>Izaberite šolju<select id="mug-select">
          ${mugs.map(model => `<option value="${model.id}"${model.id === mug.id ? ' selected' : ''}>${mugName(model)}</option>`).join('')}
        </select></label><a class="detail-button" id="see-models" href="#solje">Pogledaj modele</a>` : ''}
        <div class="detail-price">${quoteLabel}</div>
        <label>Okvirna količina<input id="detail-qty" type="number" min="1" max="100000" step="1" value="1" inputmode="numeric"></label>
        <button class="button" id="add-package">Dodaj u upit <span>+</span></button>
        <p class="fine">Sadržaj, brendiranje i izabranu ambalažu potvrđujemo u ponudi.</p>
      </div>
    </div>`;
  const mugSelect = $('#mug-select');
  if (mugSelect) {
    $('#see-models').onclick = () => $('#details').close();
    mugSelect.onchange = () => {
      const model = getMug(mugSelect.value);
      if (showMugImage) {
        $('#detail-image').src = imageUrl(model.image);
        $('#detail-image').alt = mugName(model);
      }
      const packageMug = $('#package-mug');
      if (packageMug) packageMug.textContent = model.id === mugs[0].id ? item.items[0] : `${mugName(model)} · 300 ml`;
    };
  }
  $('#add-package').onclick = () => {
    const qty = $('#detail-qty');
    if (!qty.reportValidity()) return;
    add(id, $('#bag-select')?.value, Number(qty.value), mugSelect?.value);
    $('#details').close();
  };
  $('#details').showModal();
}

function add(id, bag, qty = 1, mugId) {
  remember(normalizeSelection(id, qty, bag, mugId));
  renderSelection();
  toast('Dodato u vaš upit');
}

function renderSelection() {
  try { localStorage.setItem(quoteKey, JSON.stringify(selection)); } catch {}
  $('#count').textContent = selection.length;
  $('#selection').innerHTML = selection.length ? selection.map((row, i) => {
    const item = products.get(row.id);
    const details = describe(row);
    return `
      <div class="selection-item">
        <div>${item.id} · ${item.name}${details.length ? `<small>${details.join('<br>')}</small>` : ''}</div>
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
      return [`${item.id} — ${item.name}`, ...describe(row), `Količina: ${row.qty}\n`].join('\n');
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
    openDetail(open.dataset.open, open.dataset.mug);
  }
  const addButton = event.target.closest('[data-add]');
  if (addButton) add(addButton.dataset.add);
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
