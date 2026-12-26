// SafePlate baby food lookup prototype. Plain script, no build step.
// Data: data/products.json, built by build_data.py from the cleaned AB 899 database.
{
  const FDA = 'https://www.fda.gov/food/environmental-contaminants-food/';
  const METALS = [
    { key: 'lead', label: 'Lead', short: 'The biggest concern for young children.',
      what: 'A metal found naturally in soil and water, and left behind by old paint, gasoline and industry. Crops take up small amounts as they grow.',
      harm: "There's no known safe level for children. Over time, even low amounts can affect brain development, learning, attention and IQ.",
      url: FDA + 'lead-food-and-foodwares' },
    { key: 'arsenic', label: 'Arsenic', short: 'Highest in rice-based foods.',
      what: 'An element in soil and groundwater. Rice soaks up more of it than most crops. These numbers are total arsenic, which also counts less harmful forms.',
      harm: 'Long-term exposure is linked to effects on brain development, and to cancer, heart and skin problems later in life.',
      url: FDA + 'arsenic-food' },
    { key: 'cadmium', label: 'Cadmium', short: 'Common in leafy greens, root vegetables and grains.',
      what: 'A metal in soil, partly from fertilizers and industry. Leafy greens, root vegetables, grains and cocoa pick up the most.',
      harm: 'It builds up in the body over many years and can harm the kidneys and bones.',
      url: FDA + 'cadmium-food-and-foodwares' },
    { key: 'mercury', label: 'Mercury', short: 'Usually very low in baby food.',
      what: 'A metal that builds up mainly in fish. FDA says mercury is not a concern in processed baby foods it has tested.',
      harm: 'In larger amounts it can harm the developing brain and nervous system.',
      url: FDA + 'mercury-food' },
  ];
  const ZXING_URL = 'https://unpkg.com/@zxing/library@0.21.3/umd/index.min.js';
  const PAGE = 48;

  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = (n) => n.toLocaleString('en-US');
  const ppb = (v) => (v >= 10 ? v.toFixed(0) : v >= 1 ? v.toFixed(1) : v.toFixed(2)).replace(/\.0+$/, '');
  const digits = (s) => String(s || '').replace(/\D/g, '');
  const codeKey = (s) => digits(s).replace(/^0+/, '');

  let D = null; // { brands, metals, products }
  const state = { brand: null, cat: null, shown: PAGE };

  // ---------- data helpers ----------
  const brandOf = (p) => D.brands[p.b];
  const val = (lot, i) => lot[2 + i]; // number, "nd" or null
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const longMonths = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  function dateLabel(iso, monthOnly) {
    if (!iso) return '';
    const [y, m, d] = iso.split('-').map(Number);
    return monthOnly ? `${longMonths[m - 1]} ${y}` : `${months[m - 1]} ${d}, ${y}`;
  }
  function lotLabel(lot, i) {
    const [code, iso] = lot;
    const monthOnly = /^[A-Za-z]+\d{4}$/.test(code);
    if (iso && monthOnly) return `${dateLabel(iso, true)} test`;
    if (iso) return `${dateLabel(iso)} (code ${code})`;
    if (code) return `Batch code ${code}`;
    return `Test ${i + 1} (no date or code published)`;
  }
  function latestDate(p) {
    const l = p.l.find((x) => x[1]);
    return l ? l[1] : null;
  }
  function median(a) {
    if (!a.length) return null;
    const s = [...a].sort((x, y) => x - y), m = s.length >> 1;
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  }

  // ---------- search ----------
  // Relevance search: every typed word must match a word in the brand, name or food type,
  // as a whole word, a word start, inside a word, or with one typo. Higher score = better.
  const norm = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  function near(a, b) { // edit distance <= 1
    if (Math.abs(a.length - b.length) > 1) return false;
    let i = 0, j = 0, e = 0;
    while (i < a.length && j < b.length) {
      if (a[i] === b[j]) { i++; j++; continue; }
      if (++e > 1) return false;
      if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; }
    }
    return e + (a.length - i) + (b.length - j) <= 1;
  }
  function termScore(t, words) {
    let best = 0;
    for (const w of words) {
      let sc = 0;
      if (w === t) sc = 3;
      else if (w.startsWith(t)) sc = 2.5;
      else if (t.length >= 3 && w.includes(t)) sc = 1.5;
      else if (t.length >= 4 && (near(t, w) || near(t, w.slice(0, t.length)))) sc = 1;
      if (sc > best) best = sc;
    }
    return best;
  }
  function score(p, terms) {
    let total = 0;
    for (const t of terms) {
      const sName = termScore(t, p._nw), sBrand = termScore(t, p._bw) * 0.9, sCat = termScore(t, p._cw) * 0.6;
      const s = Math.max(sName, sBrand, sCat);
      if (!s) return 0;
      total += s;
    }
    return total + Math.log10(1 + p.l.length) * 0.3 - p._nw.length * 0.04;
  }
  function search(q) {
    const terms = norm(q).split(' ').filter(Boolean);
    const pool = D.products.filter((p) => (state.brand == null || p.b === state.brand) && (!state.cat || p.c === state.cat));
    if (!terms.length) return pool;
    return pool.map((p) => [p, score(p, terms)]).filter(([, s]) => s > 0).sort((a, b) => b[1] - a[1]).map(([p]) => p);
  }
  function byBarcode(code) {
    const k = codeKey(code);
    if (k.length < 6) return [];
    return D.products.filter((p) => p.u.some(([u]) => codeKey(u) === k));
  }

  // ---------- views ----------
  function renderHome() {
    $('.top').classList.remove('compact');
    const q = $('#q').value.trim();
    if (/^\d{8,14}$/.test(q.replace(/\s/g, ''))) return renderBarcode(q.replace(/\s/g, ''));
    const res = q ? search(q) : search(q).sort((a, b) => b.l.length - a.l.length);
    const filtering = q || state.brand != null || state.cat;
    const totalLots = D._lots;
    const brandCounts = D.brands.map((b, i) => [i, D.products.filter((p) => p.b === i).length]).sort((a, b) => b[1] - a[1]);
    const cats = [...new Set(D.products.map((p) => p.c))].map((c) => [c, D.products.filter((p) => p.c === c).length]).sort((a, b) => b[1] - a[1]);

    let html = '';
    if (!filtering) {
      html += `<ol class="how">
        <li><b>Find your product</b>Search its name or brand, or scan the barcode.</li>
        <li><b>Match the date on your pack</b>Food is made in batches, and each batch has its own date or code printed on the pack.</li>
        <li><b>See what the lab found</b>California requires baby food makers to test every batch for four metals and publish the results.</li>
      </ol>
      <div class="stats">
        <div><b>${fmt(D.products.length)}</b>products</div>
        <div><b>${D.brands.length}</b>brands</div>
        <div><b>${fmt(totalLots)}</b>published lab tests</div>
        <div><b>Apr 2026</b>data last collected</div>
      </div>
      <div class="section"><h3>Try a product with a barcode</h3><p>Scan or type one of these barcodes, or tap to open it.</p>
        <ul class="list">${D._examples.map(card).join('')}</ul></div>`;
    }
    if (!filtering) html += metalGuide() + pestHome();
    html += `<div class="section"><h3>Brands</h3>
      <div class="chips">${brandCounts.map(([i, n]) => `<button type="button" class="chip" data-brand="${i}" aria-pressed="${state.brand === i}">${esc(D.brands[i])}<small>${n}</small></button>`).join('')}</div></div>`;
    html += `<div class="filters"><span class="count">${filtering ? `${fmt(res.length)} matching product${res.length === 1 ? '' : 's'}${q ? ', best matches first' : ''}` : 'All products, most tested first'}</span>
      ${cats.map(([c, n]) => `<button type="button" class="chip" data-cat="${esc(c)}" aria-pressed="${state.cat === c}">${esc(c)}<small>${n}</small></button>`).join('')}</div>`;
    if (!res.length) {
      html += `<div class="empty"><h2>No products match</h2><p>Try a shorter search, such as one ingredient or the brand name.</p></div>`;
    } else {
      html += `<ul class="list">${res.slice(0, state.shown).map(card).join('')}</ul>`;
      if (res.length > state.shown) html += `<p class="more"><button type="button" class="btn" id="more">Show ${fmt(Math.min(PAGE, res.length - state.shown))} more</button></p>`;
    }
    $('#view').innerHTML = html;
  }

  function metalGuide() {
    return `<div class="section"><h3>What the tests look for</h3>
      <p>All four metals occur naturally in soil and water, so tiny amounts end up in many foods, organic and homemade included. They can't be avoided completely. Babies are more sensitive because their brains and bodies are still developing and they eat a lot for their size, so FDA's goal is to keep levels as low as possible.</p>
      <div class="guide">${METALS.map((m) => `<div><h4>${m.label}</h4><p>${esc(m.harm)}</p><a href="${m.url}">FDA: ${m.label.toLowerCase()} in food</a></div>`).join('')}</div>
      <p class="small">A varied diet, and enough iron, zinc and calcium, also help limit how much the body absorbs (FDA).</p></div>`;
  }

  function card(p) {
    const ld = latestDate(p);
    return `<li><a class="item" href="#p${p._i}">
      <div class="brand">${esc(brandOf(p))}</div>
      <div class="name">${esc(p.n)}</div>
      <div class="facts"><span class="tag">${esc(p.c)}</span><span>${fmt(p.l.length)} lab test${p.l.length === 1 ? '' : 's'}</span>${ld ? `<span>latest ${esc(dateLabel(ld))}</span>` : ''}${p.u.length ? `<span>Barcode ${esc(digits(p.u[0][0]).replace(/^00(?=\d{12})/, ''))}</span>` : ''}</div>
    </a></li>`;
  }

  // ---------- pesticides (USDA PDP 2022, by food, not by brand) ----------
  const PEST_FOODS = [
    ['Pears', /\bpears?\b|pear-/i], ['Peaches', /\bpeach(es)?\b/i],
    ['Green beans', /\bgreen beans?\b|\bgrean beans?\b/i], ['Sweet potatoes', /\bsweet potato(es)?\b/i],
  ];
  const pestMatches = (p) => (PEST ? PEST_FOODS.filter(([, re]) => re.test(p.n)).map(([f]) => f) : []);
  function pestBlock(food, inProduct) {
    const f = PEST.foods[food];
    const top = f.pesticides.slice(0, 5);
    const rows = top.map((x) => `<tr><td>${esc(x.name.replace(/,? ?Total.*$/, '').replace(/ \(.*\)$/, ''))}</td>
      <td>${Math.round(x.pct)}%<div class="pbar"><span style="width:${x.pct}%"></span></div></td>
      <td>${x.maxPctLimit != null ? `${x.maxPctLimit < 1 ? '<1' : Math.round(x.maxPctLimit)}%` : esc(x.limitNote || 'no limit')}</td></tr>`).join('');
    const orgLine = f.organicSamples >= 10 ? ` Organic samples weren't residue-free either: ${f.organicWithResidue} of ${f.organicSamples} had some.` : '';
    return `<div class="pest">
      <h4>${inProduct ? `Baby food made from ${food.toLowerCase()}` : esc(food)}</h4>
      <p class="pbig"><b>${Math.round(f.pctWithResidue)}%</b> of ${f.samples} jars and pouches had at least one pesticide residue.</p>
      <p class="ref">${f.overLimit ? `${f.overLimit} were over an EPA limit.` : 'None were over EPA\'s legal limits.'}${f.noToleranceDetects ? ` ${f.noToleranceDetects} had a trace of a pesticide EPA hasn't set a limit for on this food (${esc(f.noTolerancePesticides.join(', '))}).` : ''}${orgLine}</p>
      ${top.length ? `<table class="ptab"><thead><tr><th>Most often found</th><th>Found in</th><th>Highest, as % of EPA limit</th></tr></thead><tbody>${rows}</tbody></table>` : ''}
    </div>`;
  }
  function pestSection(p) {
    if (!PEST) return '';
    const foods = pestMatches(p);
    if (!foods.length) return `<section class="hist"><h3>Pesticides</h3><p>USDA hasn't recently tested baby food made from this product's main ingredients, and brands don't publish pesticide results. So we can't show pesticide information for it yet.</p></section>`;
    return `<section class="hist"><h3>Pesticides</h3>
      <p>Brands don't publish pesticide tests, so this comes from USDA, which bought baby food from stores nationwide in 2022 and tested it for hundreds of pesticides. It covers many brands, not this exact product${foods.length > 1 || !new RegExp('^\\s*(organic\\s+)?' + foods[0].replace(/s$/, ''), 'i').test(p.n) ? ', and USDA tested single-ingredient baby food, not this blend' : ''}.</p>
      <div class="pests">${foods.map((f) => pestBlock(f, true)).join('')}</div>
      <details><summary>What are pesticide residues?</summary><p>Tiny amounts of the chemicals used to protect crops from insects, weeds and fungus that are still on food when it's eaten. EPA sets a legal limit (tolerance) for each pesticide on each food, and by law it must build in an extra safety margin for infants and children. Being under the limit means the food meets that rule. Washing and peeling can't remove residues from food that's already processed into purees.</p>
      <a href="${esc(PEST.url)}">USDA Pesticide Data Program</a></details></section>`;
  }
  function pestHome() {
    if (!PEST) return '';
    const foods = Object.entries(PEST.foods);
    return `<div class="section"><h3>Pesticides in baby food</h3>
      <p>Brands don't publish pesticide tests. USDA does test baby food: in 2022 it checked ${fmt(foods.reduce((a, [, f]) => a + f.samples, 0))} jars and pouches for hundreds of pesticides. None were over EPA's legal limits, but how often residues showed up varied a lot by food.</p>
      <div class="pbars">${foods.sort((a, b) => b[1].pctWithResidue - a[1].pctWithResidue).map(([n, f]) => `<div class="prow"><span>${esc(n)}</span><div class="pbar big"><span style="width:${f.pctWithResidue}%"></span></div><b>${Math.round(f.pctWithResidue)}%</b></div>`).join('')}</div>
      <p class="small">Share of samples with at least one pesticide residue. Source: <a href="${esc(PEST.url)}">USDA Pesticide Data Program</a>, 2022.</p></div>`;
  }

  function renderBarcode(code) {
    const hits = byBarcode(code);
    if (hits.length === 1) { location.hash = `p${hits[0]._i}`; return; }
    $('.top').classList.add('compact');
    if (hits.length > 1) {
      $('#view').innerHTML = `<a class="back" href="#" data-home>← All products</a>
        <h2>Barcode ${esc(code)} matches ${hits.length} products</h2><p class="meta">Pick the one on your pack.</p><br>
        <ul class="list">${hits.map(card).join('')}</ul>`;
      return;
    }
    $('#view').innerHTML = `<a class="back" href="#" data-home>← All products</a>
      <div class="empty"><h2>We can't match barcode ${esc(code)} yet</h2>
      <p>Only about 1 in 6 products has a matched barcode so far. Try searching by brand or product name instead. If it's a baby food sold in California, the QR code on its pack also leads to the maker's own results.</p></div>`;
  }

  // Limits that apply to a product, per metal. Values in ppb (µg/kg) as sold.
  // FDA: lead action levels (Jan 2025). EU: Regulation (EU) 2023/915, baby food
  // and processed cereal-based food. China: GB 2762-2022, canned complementary food.
  const EU_URL = 'https://eur-lex.europa.eu/eli/reg/2023/915/oj/eng';
  const CN_URL = 'https://food.chemlinked.com/database/view/3048';
  const FDA_LEAD_URL = 'https://www.fda.gov/regulatory-information/search-fda-guidance-documents/guidance-industry-action-levels-lead-processed-food-intended-babies-and-young-children';
  const CEREALISH = new Set(['Cereal', 'Snack', 'Teether', 'Puffs & melts']);
  const WET = new Set(['Pouch', 'Jar', 'Meal', 'Baby food', 'Yogurt']);
  function limitsFor(p, key) {
    if (p.c === 'Formula' || p.c === 'Juice') return [];
    const L = [];
    const cer = CEREALISH.has(p.c), wet = WET.has(p.c);
    if (key === 'lead') {
      if (p.pb) L.push({ who: 'FDA', ppb: p.pb, url: FDA_LEAD_URL });
      L.push({ who: 'EU', ppb: 20, url: EU_URL });
      L.push({ who: 'China', ppb: 200, url: CN_URL });
    } else if (key === 'arsenic') {
      if (!cer) L.push({ who: 'EU', ppb: 20, url: EU_URL, inorganic: true });
      if (cer) L.push({ who: 'China', ppb: 200, url: CN_URL, inorganic: true });
      else if (wet) L.push({ who: 'China', ppb: 100, url: CN_URL, inorganic: true });
    } else if (key === 'cadmium') {
      L.push({ who: 'EU', ppb: 40, url: EU_URL });
      if (cer) L.push({ who: 'China', ppb: 60, url: CN_URL });
    } else if (key === 'mercury') {
      if (wet) L.push({ who: 'China', ppb: 20, url: CN_URL });
    }
    return L.sort((a, b) => a.ppb - b.ppb);
  }
  const strictest = (p, key) => limitsFor(p, key)[0] || null;
  // How a value sits among all published tests of the same food type (not a limit).
  function typical(p, mi, v) {
    const a = D._dist[p.c + '|' + mi];
    if (!a || a.length < 30) return null;
    let lo = 0, hi = a.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (a[mid] < v) lo = mid + 1; else hi = mid; }
    return { median: median(a), n: a.length, below: Math.round((lo / a.length) * 100) };
  }
  function typicalLine(p, mi, v, isTyp) {
    const t = typical(p, mi, typeof v === 'number' ? v : 0);
    const kind = esc(p.c.toLowerCase().replace(/([^s])$/, '$1s'));
    if (!t) return `<p class="typ">Too few published tests of ${kind} to show a typical level.</p>`;
    if (typeof v !== 'number') return `<p class="typ">Typical for ${kind}: ${ppb(t.median)} ppb (middle of ${fmt(t.n)} tests).</p>`;
    const where = t.below >= 50 ? `higher than ${t.below}%` : `lower than ${100 - t.below}%`;
    return `<p class="typ">Typical for ${kind}: ${ppb(t.median)} ppb (middle of ${fmt(t.n)} tests). ${isTyp ? 'This product\'s typical batch' : 'This batch'} is ${where} of them.</p>`;
  }

  function limitTable(p, key, top) {
    if (p.c === 'Formula' || p.c === 'Juice') return `<p class="ref">${esc(p.c)} has its own limits, not shown yet.</p>`;
    const lims = limitsFor(p, key);
    const kind = esc(p.c.toLowerCase().replace(/([^s])$/, '$1s'));
    const row = (who, label) => {
      const x = lims.find((l) => l.who === who);
      const txt = x ? `${x.ppb} ppb${x.inorganic ? ' (inorganic arsenic)' : ''}` : `no limit for ${kind}`;
      return `<tr${x && x === top ? ' class="top"' : ''}><td>${label}</td><td>${txt}${x && x === top && lims.length > 1 ? ' · strictest' : ''}</td></tr>`;
    };
    return `<table class="lt"><tbody>${row('FDA', 'US (FDA)')}${row('EU', 'EU')}${row('China', 'China')}</tbody></table>`;
  }
  function overCount(p) {
    const by = {}; let any = 0;
    p.l.forEach((l) => {
      let hit = false;
      METALS.forEach((m, i) => {
        const lim = strictest(p, m.key), v = val(l, i);
        if (lim && !lim.inorganic && typeof v === 'number' && v > lim.ppb) { by[m.label] = (by[m.label] || 0) + 1; hit = true; }
      });
      if (hit) any++;
    });
    return { any, by };
  }

  function summary(p, lot, isTyp) {
    const v = val(lot, 0), lim = strictest(p, 'lead');
    let first;
    const subj = isTyp ? `In a typical batch of this product (the median of ${fmt(p.l.length)} tests), lead was` : 'Lead in this batch was';
    if (typeof v !== 'number') first = isTyp ? `This product's tests didn't report lead numbers.` : `This test didn't report a lead number.`;
    else if (lim) first = `${subj} <b>${ppb(v)} ppb</b>, ${Math.round((v / lim.ppb) * 100)}% of the strictest limit for this kind of food (${lim.who}, ${lim.ppb} ppb).`;
    else first = `${subj} <b>${ppb(v)} ppb</b>. No limit we track covers ${esc(p.c.toLowerCase())}.`;
    let second = '';
    if (p.l.length > 1 && METALS.some((m) => strictest(p, m.key))) {
      const { any, by } = overCount(p);
      second = any
        ? ` Across all ${p.l.length} published tests, <b>${any}</b> had at least one metal above a limit shown below (${Object.entries(by).map(([k, n]) => `${k.toLowerCase()}: ${n}`).join(', ')}).`
        : ` Across all ${p.l.length} published tests, every metal stayed under the limits shown below.`;
    }
    return `<p class="summary">${first}${second}</p>`;
  }

  function typicalLot(p) {
    const out = ['', ''];
    METALS.forEach((m, i) => {
      const vs = p.l.map((l) => val(l, i));
      const nums = vs.filter((v) => typeof v === 'number');
      out.push(nums.length ? median(nums) : vs.includes('nd') ? 'nd' : null);
    });
    return out;
  }

  function renderProduct(p, lotIdx = p.l.length > 1 ? -1 : 0) {
    $('.top').classList.add('compact');
    const isTyp = lotIdx < 0, lot = isTyp ? typicalLot(p) : p.l[lotIdx];
    const codes = p.u.map(([u, c]) => `<span>Barcode ${esc(digits(u).replace(/^00(?=\d{12})/, ''))}${c === 'medium' ? ' (likely match)' : ''}</span>`).join('');
    const opts = `<option value="-1"${isTyp ? ' selected' : ''}>Not sure: show a typical batch (median of ${fmt(p.l.length)} tests)</option>`
      + p.l.map((l, i) => `<option value="${i}"${i === lotIdx ? ' selected' : ''}>${esc(lotLabel(l, i))}</option>`).join('');
    const hasDates = p.l.some((l) => l[1]);
    const many = p.l.length > 1;

    const tiles = METALS.map((m, i) => {
      const v = val(lot, i);
      let main;
      if (v === 'nd') main = `<div class="val na">Not detected</div>`;
      else if (v == null) main = `<div class="val na">Not reported</div>`;
      else main = `<div class="val">${ppb(v)}<small>ppb</small></div>`;
      const lims = limitsFor(p, m.key), top = lims[0];
      let ref = '';
      if (top && typeof v === 'number') {
        const pct = Math.round((v / top.ppb) * 100);
        ref = `<div class="meter" aria-hidden="true"><span style="width:${Math.min(pct, 100)}%"></span></div>`;
        if (top.inorganic) ref += v <= top.ppb
          ? `<p class="verdict">Under the ${top.who} limit for inorganic arsenic: ${pct}% of ${top.ppb} ppb. This number is total arsenic, so the inorganic part is lower still.</p>`
          : `<p class="verdict">Total arsenic is above the ${top.who} limit for inorganic arsenic (${top.ppb} ppb), but only part of it is inorganic, so we can't tell if it would pass.</p>`;
        else ref += v <= top.ppb
          ? `<p class="verdict">Under the ${lims.length > 1 ? `strictest limit (${top.who})` : `${top.who} limit`}: ${pct}% of ${top.ppb} ppb.</p>`
          : `<p class="verdict">Above the ${lims.length > 1 ? `strictest limit (${top.who})` : `${top.who} limit`}: ${pct}% of ${top.ppb} ppb.</p>`;
      }
      ref += limitTable(p, m.key, top) + typicalLine(p, i, v, isTyp);
      return `<div class="metal"><div class="label">${m.label}</div>${main}${ref}
        <details><summary>What is ${m.label.toLowerCase()}?</summary><p>${esc(m.what)}</p><p><b>Why it matters:</b> ${esc(m.harm)}</p><a href="${m.url}">More from FDA</a>${lims.length ? `<p class="lims">Limits: ${lims.map((x) => `<a href="${x.url}">${x.who} ${x.ppb} ppb</a>`).join(' · ')}</p>` : ''}</details></div>`;
    }).join('');

    $('#view').innerHTML = `<a class="back" href="#" data-home>← All products</a>
      <div class="phead"><div class="brand">${esc(brandOf(p))} · ${esc(p.c)}</div><h2>${esc(p.n)}</h2>
        <div class="codes">${codes || '<span>No barcode matched yet</span>'}</div></div>
      ${many ? `<div class="pick"><label for="lot">Which pack do you have?</label>
        <p class="hint">Food is made in batches, and the maker tests each one. ${hasDates ? 'Pick the date printed on your pack (usually the best-by date)' : 'Pick the batch code printed on your pack'}. Not sure? Keep the typical batch, which uses the median of all tests.</p>
        ${hasDates ? `<p class="hint fresh">Newest date we have for this product: <b>${esc(dateLabel(latestDate(p)))}</b>. Our data was collected in April 2026, so packs with a later date aren't here yet. For those, use the typical batch, or scan the QR code on the pack to see the maker's own result.</p>` : ''}
        <div class="row"><select id="lot">${opts}</select></div></div>` : `<p class="hint">The maker has published one lab test for this product: ${esc(lotLabel(lot, 0))}.</p>`}
      ${summary(p, lot, isTyp)}
      <div class="metals">${tiles}</div>
      <p class="small"><b>How to read this:</b> lower is better. A limit is a legal cutoff for what can be sold, not a line between safe and harmful. Being under it means the batch meets that rule, not that it's risk-free; being above it doesn't mean it will cause harm. Where there's no limit, compare with the typical level for the same kind of food: that's not a safety line either, just where this batch sits among published tests. ppb means parts per billion: micrograms of metal in each kilogram of food. "Not reported" can mean the metal wasn't found, or the maker didn't publish a number. Limits come from FDA (US), the EU and China, whichever is strictest for this kind of food. They're legal limits, not the line where food becomes harmful, and the EU's arsenic limit is for inorganic arsenic only.</p>
      ${many ? `<section class="hist"><h3>How this product has tested over time</h3>
        <p>Each dot is one lab test of one batch. Your pick is orange (with "typical batch" selected, the orange dot is the median), and a dashed line marks the strictest limit for that metal. Numbers vary from batch to batch, so the overall spread tells you more than any single test.</p>
        <div id="strips">${METALS.map((m) => `<div class="strip" data-m="${m.key}"><div class="nm"></div><svg role="img"></svg></div>`).join('')}</div></section>` : ''}
      ${pestSection(p)}
      <ul class="notes">
        <li>These are the maker's own lab results, published under California law. SafePlate hasn't checked them.</li>
        <li>What matters most is how much and how often over time. One higher batch isn't an emergency.</li>
        <li>Questions about your child's health or diet? Ask your pediatrician.</li>
      </ul>`;
    $('#lot')?.addEventListener('change', (e) => renderProduct(p, +e.target.value));
    if (many) drawStrips(p, lotIdx);
    window.scrollTo({ top: 0 });
  }

  function drawStrips(p, sel) {
    document.querySelectorAll('.strip').forEach((row) => {
      const mi = METALS.findIndex((m) => m.key === row.dataset.m);
      const m = METALS[mi];
      const vals = p.l.map((l) => val(l, mi));
      const nums = vals.filter((v) => typeof v === 'number');
      const med = median(nums);
      row.querySelector('.nm').innerHTML = `${m.label}<small>${nums.length ? `median ${ppb(med)} · range ${ppb(Math.min(...nums))}–${ppb(Math.max(...nums))} ppb` : 'no numbers reported'}</small>`;
      const svg = row.querySelector('svg');
      const W = svg.clientWidth || 300, H = 44, pad = 8;
      const L0 = strictest(p, m.key), lim = L0 ? L0.ppb : null;
      const max = Math.max(...nums, lim || 0, 1) * 1.08;
      const x = (v) => pad + (v / max) * (W - pad * 2);
      let s = `<line class="axis" x1="${pad}" x2="${W - pad}" y1="22" y2="22"/>`;
      const nearEnd = lim && x(lim) > W - 120;
      if (lim) s += `<line class="lim" x1="${x(lim)}" x2="${x(lim)}" y1="10" y2="32"/><text x="${x(lim) + (nearEnd ? -4 : 4)}" y="8" text-anchor="${nearEnd ? 'end' : 'start'}">${L0.who} limit ${lim} ppb</text>`;
      s += `<text x="${pad}" y="44">0</text>${nearEnd ? '' : `<text x="${W - pad}" y="44" text-anchor="end">${ppb(max / 1.08)} ppb</text>`}`;
      vals.forEach((v, i) => { if (typeof v === 'number' && i !== sel) s += `<circle class="dot" cx="${x(v).toFixed(1)}" cy="22" r="5"/>`; });
      const sv = sel < 0 ? (nums.length ? med : null) : vals[sel];
      if (typeof sv === 'number') s += `<circle class="sel" cx="${x(sv).toFixed(1)}" cy="22" r="8"/>`;
      svg.innerHTML = s;
      svg.setAttribute('aria-label', `${m.label}: ${nums.length} results${nums.length ? `, median ${ppb(med)} ppb` : ''}`);
    });
  }

  // ---------- routing ----------
  function route() {
    const m = /^#p(\d+)$/.exec(location.hash);
    const p = m && D.products[+m[1]];
    if (p) renderProduct(p);
    else renderHome();
  }

  // ---------- barcode photo ----------
  let zxingLoading = null;
  function loadZxing() {
    if (window.ZXing) return Promise.resolve(window.ZXing);
    return (zxingLoading ||= new Promise((ok, fail) => {
      const s = document.createElement('script');
      s.src = ZXING_URL; s.onload = () => ok(window.ZXing); s.onerror = () => fail(new Error('scanner failed to load'));
      document.head.appendChild(s);
    }));
  }
  async function decodePhoto(file) {
    const url = URL.createObjectURL(file);
    try {
      if ('BarcodeDetector' in window) {
        try {
          const bmp = await createImageBitmap(file);
          const found = await new window.BarcodeDetector({ formats: ['upc_a', 'upc_e', 'ean_13', 'ean_8'] }).detect(bmp);
          if (found[0]) return found[0].rawValue;
        } catch (e) { /* fall through to ZXing */ }
      }
      const Z = await loadZxing();
      const hints = new Map([[Z.DecodeHintType.POSSIBLE_FORMATS, [Z.BarcodeFormat.UPC_A, Z.BarcodeFormat.UPC_E, Z.BarcodeFormat.EAN_13, Z.BarcodeFormat.EAN_8]], [Z.DecodeHintType.TRY_HARDER, true]]);
      const r = await new Z.BrowserMultiFormatReader(hints).decodeFromImageUrl(url);
      return r.getText();
    } finally { URL.revokeObjectURL(url); }
  }
  function scanMsg(t) { const el = $('#scan-msg'); el.textContent = t; el.hidden = !t; }

  // ---------- type-ahead suggestions ----------
  let sugg = [], active = -1;
  function hilite(text, terms) {
    let out = esc(text);
    terms.filter((t) => t.length > 1).forEach((t) => { out = out.replace(new RegExp(`(^|[^a-z])(${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi'), '$1<mark>$2</mark>'); });
    return out;
  }
  function showSugg() {
    const q = $('#q').value, list = $('#sugg');
    const terms = norm(q).split(' ').filter(Boolean);
    if (!D || !terms.length || /^\d{6,}$/.test(q.replace(/\s/g, ''))) return hideSugg();
    const brands = D.brands.map((b, i) => [i, terms.every((t) => termScore(t, norm(b).split(' ')) >= 2.5)]).filter(([, ok]) => ok).slice(0, 2).map(([i]) => ({ brand: i }));
    const prods = search(q).slice(0, 8 - brands.length).map((p) => ({ p }));
    sugg = [...brands, ...prods]; active = -1;
    if (!sugg.length) {
      list.innerHTML = `<li class="none">No matches. Try one ingredient, like "pear", or a brand.</li>`;
    } else {
      list.innerHTML = sugg.map((s, i) => s.brand != null
        ? `<li role="option" id="sg${i}" data-i="${i}"><span class="sn">All ${hilite(D.brands[s.brand], terms)} products</span><span class="sm">Brand · ${D.products.filter((p) => p.b === s.brand).length} products</span></li>`
        : `<li role="option" id="sg${i}" data-i="${i}"><span class="sn">${hilite(s.p.n, terms)}</span><span class="sm">${hilite(brandOf(s.p), terms)} · ${esc(s.p.c)} · ${fmt(s.p.l.length)} lab test${s.p.l.length === 1 ? '' : 's'}</span></li>`).join('');
    }
    list.hidden = false; $('#q').setAttribute('aria-expanded', 'true');
  }
  function hideSugg() { const l = $('#sugg'); l.hidden = true; l.innerHTML = ''; sugg = []; active = -1; $('#q').setAttribute('aria-expanded', 'false'); $('#q').removeAttribute('aria-activedescendant'); }
  function setActive(i) {
    const items = [...document.querySelectorAll('#sugg [role=option]')];
    if (!items.length) return;
    active = (i + items.length) % items.length;
    items.forEach((el, k) => el.setAttribute('aria-selected', k === active));
    $('#q').setAttribute('aria-activedescendant', items[active].id);
    items[active].scrollIntoView({ block: 'nearest' });
  }
  function pick(i) {
    const s = sugg[i]; if (!s) return;
    hideSugg(); $('#q').blur();
    if (s.brand != null) { $('#q').value = ''; state.brand = s.brand; state.cat = null; state.shown = PAGE; if (location.hash) location.hash = ''; else renderHome(); }
    else location.hash = `p${s.p._i}`;
  }
  $('#q').addEventListener('keydown', (e) => {
    if ($('#sugg').hidden) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive(active + 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(active - 1); }
    else if (e.key === 'Enter' && active >= 0) { e.preventDefault(); pick(active); }
    else if (e.key === 'Escape') hideSugg();
  });
  $('#sugg').addEventListener('pointerdown', (e) => { const li = e.target.closest('[data-i]'); if (li) { e.preventDefault(); pick(+li.dataset.i); } });
  $('#q').addEventListener('focus', showSugg);
  $('#q').addEventListener('blur', () => setTimeout(hideSugg, 120));

  // ---------- events ----------
  $('#search').addEventListener('submit', (e) => { e.preventDefault(); hideSugg(); $('#q').blur(); if (location.hash) location.hash = ''; else renderHome(); });
  $('#q').addEventListener('input', () => { state.shown = PAGE; if (!D) return; showSugg(); if (location.hash) history.replaceState(null, '', location.pathname + location.search); renderHome(); });
  $('#photo').addEventListener('change', async (e) => {
    const f = e.target.files[0];
    e.target.value = '';
    if (!f || !D) return;
    scanMsg('Reading the barcode…');
    try {
      const code = await decodePhoto(f);
      scanMsg('');
      $('#q').value = code;
      if (location.hash) history.replaceState(null, '', location.pathname + location.search);
      renderHome();
    } catch (err) {
      scanMsg("Couldn't read a barcode in that photo. Try again closer up, with the barcode flat and in focus, or type the numbers under it.");
    }
  });
  $('#view').addEventListener('click', (e) => {
    const b = e.target.closest('[data-brand]'), c = e.target.closest('[data-cat]');
    if (e.target.closest('[data-home]')) { e.preventDefault(); $('#q').value = ''; location.hash = ''; if (!location.hash) renderHome(); return; }
    if (b) { const i = +b.dataset.brand; state.brand = state.brand === i ? null : i; state.shown = PAGE; renderHome(); }
    else if (c) { state.cat = state.cat === c.dataset.cat ? null : c.dataset.cat; state.shown = PAGE; renderHome(); }
    else if (e.target.id === 'more') { state.shown += PAGE; renderHome(); }
  });
  addEventListener('hashchange', route);
  const reflow = new ResizeObserver(() => { const s = $('#lot'); if (s && D) { const m = /^#p(\d+)$/.exec(location.hash); if (m) drawStrips(D.products[+m[1]], +s.value); } });
  reflow.observe(document.body);

  // ---------- boot ----------
  let PEST = null;
  fetch('data/pesticides.json').then((r) => r.json()).then((d) => { PEST = d; route(); }).catch(() => {});
  fetch('data/products.json').then((r) => r.json()).then((data) => {
    D = data;
    D._lots = 0;
    D.products.forEach((p, i) => { p._i = i; p._hay = `${D.brands[p.b]} ${p.n} ${p.c} ${p.u.map((u) => u[0]).join(' ')}`.toLowerCase(); p._nw = norm(p.n).split(' '); p._bw = norm(D.brands[p.b]).split(' '); p._cw = norm(p.c).split(' '); D._lots += p.l.length; });
    D._dist = {};
    D.products.forEach((p) => METALS.forEach((m, i) => p.l.forEach((l) => { const v = val(l, i); if (typeof v === 'number') (D._dist[p.c + '|' + i] ||= []).push(v); })));
    Object.values(D._dist).forEach((a) => a.sort((x, y) => x - y));
    const withCode = D.products.filter((p) => p.u.some((u) => u[1] === 'high') && p.l.length >= 9);
    const seen = new Set();
    D._examples = withCode.filter((p) => !seen.has(p.b) && seen.add(p.b)).slice(0, 3);
    route();
  }).catch(() => { $('#view').innerHTML = '<div class="empty"><h2>Couldn\'t load the product data</h2><p>Reload the page to try again.</p></div>'; });
}
