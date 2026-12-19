import { METALS, findProduct, describeResult, latestTest, daysSince, normalizeBarcode } from './lib.js';

const $ = (sel) => document.querySelector(sel);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let products = [];

async function init() {
  const res = await fetch('data/sample-products.json');
  products = (await res.json()).products;

  $('#sample-list').innerHTML = products
    .map((p) => `<li><button type="button" class="secondary" data-code="${esc(p.barcode)}">${esc(p.brand)}: ${esc(p.name)}</button></li>`)
    .join('');
  $('#sample-list').addEventListener('click', (e) => {
    const code = e.target.closest('button')?.dataset.code;
    if (code) lookup(code);
  });

  $('#manual-form').addEventListener('submit', (e) => {
    e.preventDefault();
    lookup($('#barcode-input').value);
  });

  $('#start-camera').addEventListener('click', startCamera);
  $('#stop-camera').addEventListener('click', stopCamera);

  const fromUrl = new URLSearchParams(location.search).get('barcode');
  if (fromUrl) lookup(fromUrl);
}

function lookup(raw) {
  const code = normalizeBarcode(raw);
  const out = $('#result');
  if (!code) {
    out.innerHTML = `<div class="card empty"><p>That doesn't look like a barcode. Barcodes are 8 to 14 digits.</p></div>`;
    return;
  }
  $('#barcode-input').value = code;
  const product = findProduct(products, code);
  out.innerHTML = product ? renderProduct(product) : renderNotFound(code);
  out.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function renderNotFound(code) {
  return `<div class="card empty">
    <h2>We don't have this product yet</h2>
    <p class="meta">Barcode ${esc(code)}</p>
    <p>SafePlate covers baby foods whose makers publish heavy-metal test results under California AB 899.
      If this is a baby food, its maker's results may be reachable through the QR code on the package.</p>
  </div>`;
}

function renderProduct(p) {
  return `<article class="card">
    <h2>${esc(p.name)}</h2>
    <p class="meta">${esc(p.brand)} · ${esc(p.ageBand)} · Barcode ${esc(p.barcode)}</p>
    ${renderMetals(p)}
    ${renderNutrition(p)}
    ${renderSafety(p)}
  </article>`;
}

function renderMetals(p) {
  const test = latestTest(p);
  if (!test) {
    return `<h3>Heavy-metal test results</h3>
      <p>No published test results on file for this product.${p.disclosureUrl ? '' : ' We found no AB 899 disclosure page for it.'}
      Missing results are not the same as "nothing found".</p>`;
  }
  const age = daysSince(test.testedOn);
  const rows = METALS.map(({ key, label }) => {
    const d = describeResult(key, test.results[key], p.category);
    const refLine = d.ref
      ? `<div class="ref">FDA action level for this food type: ${d.ref.value} ppb${d.pctOfRef != null ? ` · this lot: ${d.pctOfRef}% of it` : ''} (<a href="${esc(d.ref.url)}" target="_blank" rel="noopener">${esc(d.ref.source)}</a>)</div>`
      : `<div class="ref">No FDA action level for this metal in this food type.</div>`;
    const bar = d.pctOfRef != null
      ? `<div class="bar" aria-hidden="true"><span style="width:${Math.min(d.pctOfRef, 100)}%"></span></div>`
      : '';
    return `<tr><td>${esc(label)}</td><td>${esc(d.text)}${bar}${refLine}</td></tr>`;
  }).join('');

  const older = p.metalTests.length > 1
    ? `<p class="note">${p.metalTests.length - 1} earlier lot${p.metalTests.length > 2 ? 's' : ''} on file.</p>`
    : '';

  return `<h3>Heavy-metal test results</h3>
    <p class="meta">Lot ${esc(test.lot)} · tested ${esc(test.testedOn)} (${age} days ago)</p>
    <table>
      <thead><tr><th>Metal</th><th>Result (parts per billion)</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
    ${older}
    <p class="note">These are the maker's results for one tested lot, not your exact jar or pouch.
      FDA action levels are legal enforcement limits, not health thresholds.
      ${p.disclosureUrl ? `<a href="${esc(p.disclosureUrl)}" target="_blank" rel="noopener">See the maker's disclosure</a>.` : ''}</p>`;
}

function renderNutrition(p) {
  const n = p.nutrition;
  if (!n) return '';
  const items = [
    ['Serving size', n.servingSize],
    ['Calories', n.calories],
    ['Total sugars', n.sugarsG != null ? `${n.sugarsG} g` : null],
    ['Added sugars', n.addedSugarsG != null ? `${n.addedSugarsG} g` : null],
    ['Sodium', n.sodiumMg != null ? `${n.sodiumMg} mg` : null],
    ['Protein', n.proteinG != null ? `${n.proteinG} g` : null],
    ['Fiber', n.fiberG != null ? `${n.fiberG} g` : null],
    ['Iron', n.ironMg != null ? `${n.ironMg} mg` : null],
  ].filter(([, v]) => v != null);
  const addedSugarNote = n.addedSugarsG > 0
    ? `<p class="note">Contains added sugar. US dietary guidelines advise no added sugars for children under 2.</p>`
    : '';
  return `<h3>Nutrition (per serving)</h3>
    <dl class="nutrition">${items.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
    ${addedSugarNote}`;
}

function renderSafety(p) {
  const allergens = p.allergens?.length
    ? `Contains: ${p.allergens.map(esc).join(', ')}.`
    : 'No major allergens listed.';
  return `<h3>Safety notes</h3>
    <p>${allergens}</p>
    ${p.choking ? `<p>${esc(p.choking)}</p>` : ''}`;
}

// ---- Camera scanning (BarcodeDetector: Chrome/Edge on Android, some desktops; not iOS Safari) ----
let stream = null;
let scanning = false;

async function startCamera() {
  const note = $('#camera-note');
  if (!('BarcodeDetector' in window)) {
    note.textContent = "This browser can't read barcodes from the camera yet. Type the number under the barcode instead.";
    note.hidden = false;
    return;
  }
  try {
    const detector = new window.BarcodeDetector({ formats: ['upc_a', 'upc_e', 'ean_13', 'ean_8'] });
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
    const video = $('#camera');
    video.srcObject = stream;
    await video.play();
    $('#camera-wrap').hidden = false;
    $('#start-camera').hidden = true;
    note.hidden = true;
    scanning = true;
    const tick = async () => {
      if (!scanning) return;
      try {
        const codes = await detector.detect(video);
        if (codes.length) {
          stopCamera();
          lookup(codes[0].rawValue);
          return;
        }
      } catch { /* frame not ready */ }
      setTimeout(tick, 250);
    };
    tick();
  } catch (err) {
    note.textContent = `Couldn't open the camera (${err.message}). Type the barcode number instead.`;
    note.hidden = false;
    stopCamera();
  }
}

function stopCamera() {
  scanning = false;
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
  $('#camera-wrap').hidden = true;
  $('#start-camera').hidden = false;
}

init();
