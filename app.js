// Product Spec Finder - static GitHub Pages port of the private hosted File.
// Matching and comparison logic are the same files the File uses (search.js,
// compare.js), unmodified. Data loads lazily: a light index, then per-brand
// records on demand. New models land in the same per-brand files through the
// GitHub Actions live-lookup pipeline.
import {matchesModel, normalizeModelQuery} from './search.js';
import {comparisonRows} from './compare.js';

const REPO = 'https://github.com/shamilhabeebnelli/specfinder-site';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

const [INDEX, PHOTOS, MEDIA] = await Promise.all([
  fetch('data/index.json').then(r => r.json()),
  fetch('data/photos.json').then(r => r.json()),
  fetch('data/media.json').then(r => r.json()),
]);
const ITEMS = INDEX.items.map(([id, b, m, c, io]) => ({id, brand: b, model: m, category: c, identityOnly: !!io}));
const BRANDS = INDEX.brands; // {b,n,f,cats}
const BRAND_FILE = Object.fromEntries(BRANDS.map(x => [x.b, x.f]));
const BRAND_CATS = Object.fromEntries(BRANDS.map(x => [x.b, x.cats]));
const brandCount = Object.fromEntries(BRANDS.map(x => [x.b, x.n]));

// Display labels: same rules as the File (explicit short labels, collision-safe fallback).
const explicitLabels = {
  'Preethi-preethi-zodiac-select-mg227': 'Preethi Zion MG227',
  'Preethi-preethi-zodiac-glitter-mg-264': 'Preethi Zodiac Glitter MG264',
  'Preethi-preethi-indicook-trendy-plus-ic-116': 'Preethi Trendy Plus IC116',
  'Preethi-preethi-indicook-ic125-2100-watt-induction-cooktop-feather-touch-operation-with-crystal-glass-black-8901225061253': 'Preethi Indicook IC125',
};
const candidateLabel = p => {
  const raw = explicitLabels[p.id] || String(p.model).split(/\s*\|\s*/)[0].trim();
  return raw.toLowerCase().startsWith(String(p.brand).toLowerCase()) ? raw : p.brand + ' ' + raw;
};
const labelCounts = new Map();
ITEMS.forEach(p => {const k = candidateLabel(p).toLowerCase(); labelCounts.set(k, (labelCounts.get(k) || 0) + 1);});
const fullLabel = p => String(p.model).toLowerCase().startsWith(String(p.brand).toLowerCase()) ? p.model : p.brand + ' ' + p.model;
const originalLabels = new Set(ITEMS.map(p => fullLabel(p).toLowerCase()));
const displayLabel = p => {
  if (!p) return '';
  const label = candidateLabel(p);
  return labelCounts.get(label.toLowerCase()) === 1 && (!originalLabels.has(label.toLowerCase()) || label.toLowerCase() === fullLabel(p).toLowerCase())
    ? label : fullLabel(p);
};
const category = p => String(p.category || 'Other');

// Lazy per-brand full records.
const RECS = new Map();
async function loadBrand(b) {
  if (!RECS.has(b)) {
    const d = await fetch(BRAND_FILE[b]).then(r => r.json());
    RECS.set(b, Object.fromEntries(d.records.map(r => [r.id, r])));
  }
  return RECS.get(b);
}
const photoOf = p => PHOTOS[p.model] || null;

function iconSVG(p) {
  const cat = category(p);
  if (cat === 'TV') return '<svg viewBox="0 0 64 72" fill="none" aria-hidden="true"><rect x="4" y="13" width="56" height="38" rx="3" stroke="currentColor" stroke-width="2"/><path d="M24 61h16M32 51v10" stroke="currentColor" stroke-width="2"/></svg>';
  if (['Washer', 'Dryer', 'Refrigerator'].includes(cat)) {
    const fridge = cat === 'Refrigerator';
    return `<svg viewBox="0 0 64 72" fill="none" aria-hidden="true"><rect x="11" y="5" width="42" height="60" rx="5" stroke="currentColor" stroke-width="2"/>${fridge ? '<path d="M32 6v58M26 18v15M38 18v15" stroke="currentColor" stroke-width="2"/><path d="M18 66v3M46 66v3" stroke="currentColor" stroke-width="2"/>' : '<path d="M12 19h40" stroke="currentColor" stroke-width="2"/><circle cx="32" cy="41" r="15" stroke="currentColor" stroke-width="2"/><path d="M22 43c7 8 12-7 21 0" stroke="currentColor" stroke-width="2"/><circle cx="20" cy="12" r="2" fill="currentColor"/><path d="M35 12h10" stroke="currentColor" stroke-width="2"/>'}</svg>`;
  }
  return '<svg viewBox="0 0 64 72" fill="none" aria-hidden="true"><rect x="10" y="10" width="44" height="52" rx="5" stroke="currentColor" stroke-width="2"/><path d="M20 25h24M20 35h24M20 45h16" stroke="currentColor" stroke-width="2"/></svg>';
}
const photoWell = p => photoOf(p)
  ? `<img src="${esc(photoOf(p))}" alt="${esc(p.brand + ' ' + p.model)} manufacturer photo">`
  : `${iconSVG(p)}<small>Category illustration</small>`;
const sourceKind = p => p.kind === 'starter' ? 'Starter snapshot'
  : p.sourceType === 'official_catalogue_pdf' ? 'Official catalogue PDF · p. ' + p.sourcePage
  : p.liveLookup ? 'Live lookup · official store capture'
  : 'Official page capture';
const issueUrl = (brand, model) => REPO + '/issues/new?template=model-request.md&title=' +
  encodeURIComponent('Model request: ' + (brand ? brand + ' ' : '') + model) +
  '&body=' + encodeURIComponent('### Brand\n\n' + (brand || '') + '\n\n### Model\n\n' + model + '\n');

// ---------------- state ----------------
const S = {tab: 'finder', brand: '', cat: 'All', query: '', picked: '',
  fieldQuery: '', allOpen: false, diffOnly: false,
  left: '', right: '', leftQuery: '', rightQuery: ''};
const view = document.getElementById('view');

function render() {
  document.getElementById('tab-finder').classList.toggle('is-selected', S.tab === 'finder');
  document.getElementById('tab-finder').setAttribute('aria-pressed', S.tab === 'finder');
  document.getElementById('tab-compare').classList.toggle('is-selected', S.tab === 'compare');
  document.getElementById('tab-compare').setAttribute('aria-pressed', S.tab === 'compare');
  view.innerHTML = S.tab === 'finder' ? finderHTML() : compareHTML();
  bind();
}
document.getElementById('tab-finder').onclick = () => {S.tab = 'finder'; render();};
document.getElementById('tab-compare').onclick = () => {S.tab = 'compare'; render();};

// ---------------- finder ----------------
const finderList = () => !S.brand ? [] :
  ITEMS.filter(p => p.brand === S.brand && (S.cat === 'All' || category(p) === S.cat) && matchesModel(p, S.query));

function finderHTML() {
  const list = finderList();
  const cats = ['All', ...(BRAND_CATS[S.brand] || [])];
  const sample = S.brand ? (ITEMS.find(p => p.brand === S.brand) || {}).model : '';
  return `
  <section class="sf-intro"><span class="eyebrow">YOUR PRODUCT REFERENCE</span>
    <h2>Start with a model.<br>Find the details that matter.</h2>
    <p>No model is preselected. Choose a brand to begin.</p>
    <div class="sf-metrics"><span><strong>${BRANDS.length}</strong> brands</span><span><strong>${ITEMS.length.toLocaleString('en-IN')}</strong> records</span><span>India · partial catalogue</span></div>
  </section>
  <div class="finder-layout">
    <div class="finder-panel"><section class="file-group"><span class="file-group-label">01 / Find your model</span>
      <div class="sf-field"><label class="sf-label" for="sf-brand">Brand</label>
        <select id="sf-brand" class="sf-select"><option value="">Choose a brand</option>${BRANDS.map(x => `<option ${x.b === S.brand ? 'selected' : ''} value="${esc(x.b)}">${esc(x.b)}</option>`).join('')}</select></div>
      <div class="sf-field"><label class="sf-label" for="sf-cat">Category</label>
        <select id="sf-cat" class="sf-select" ${S.brand ? '' : 'disabled'}>${cats.map(c => `<option ${c === S.cat ? 'selected' : ''} value="${esc(c)}">${esc(c)}</option>`).join('')}</select></div>
      <div class="file-control"><label class="file-control-label" for="sf-query">Model name or number</label>
        <input id="sf-query" class="file-field" type="text" value="${esc(S.query)}" autocomplete="off"></div>
      <p class="hint">${S.brand ? 'Try ' + esc(sample) + '. Spaces and hyphens are optional.' : 'Choose a brand, then type a model name or number.'}</p>
      <div class="actions"><span role="status" id="sf-count">${S.brand ? list.length.toLocaleString('en-IN') + ' ' + (list.length === 1 ? 'match' : 'matches') : 'Ready when you are'}</span>
        <button type="button" id="sf-clear" class="file-button is-ghost is-compact">Clear search</button></div>
      <div id="sf-listwrap">${listHTML(list)}</div>
      <p class="scope-note"><span aria-hidden="true">ⓘ</span> Dated source captures, not a complete inventory or an all-model web search.</p>
    </section></div>
    <div class="result-panel" id="sf-result"><div class="empty-state sf-blank"><span class="sf-blank-mark" aria-hidden="true">⌕</span><span class="eyebrow">LOADING</span><h2>One moment.</h2></div></div>
  </div>`;
}

function listHTML(list) {
  let h = '';
  if (list.length > 8) h += `<p class="hint">Showing the first 8 of ${list.length.toLocaleString('en-IN')}. Type more of the model to narrow the list.</p>`;
  h += '<div class="models">' + list.slice(0, 8).map(p =>
    `<button type="button" class="model${S.picked === p.id ? ' chosen' : ''}" data-id="${esc(p.id)}" aria-pressed="${S.picked === p.id}">
      <span class="model-icon">${iconSVG(p)}</span>
      <span class="model-text"><strong class="file-hover-underline">${esc(displayLabel(p))}</strong><small>${p.identityOnly ? 'Identity only · no specifications captured' : esc(category(p))}</small></span>
      <span class="model-arrow" aria-hidden="true">${S.picked === p.id ? '✓' : '↗'}</span>
    </button>`).join('') + '</div>';
  return h;
}

async function renderResult() {
  const el = document.getElementById('sf-result');
  if (!el) return;
  const list = finderList();
  const light = list.find(p => p.id === S.picked) || null;
  if (!light) {
    const noMatch = S.brand && S.query.trim() && list.length === 0;
    el.innerHTML = `<section class="file-group"><span class="file-group-label">02 / Your spec sheet</span>
      <div class="empty-state sf-blank"><span class="sf-blank-mark" aria-hidden="true">⌕</span><span class="eyebrow">NOTHING SELECTED</span>
      <h2>${!S.brand ? 'Your next spec sheet starts here.' : list.length ? 'Choose your model.' : 'No captured match yet.'}</h2>
      <p>${!S.brand ? 'Pick a brand and search for a model. Its details will appear here only when you select it.' : list.length ? 'Select a result to open its source-linked specifications.' : 'Try a shorter model number or another brand. Missing details are never invented.'}</p>
      <div class="sf-steps"><span>01 · Choose a brand</span><span>02 · Find a model</span><span>03 · Open its details</span></div>
      ${noMatch ? `<div class="file-callout" style="margin-top:22px;text-align:left"><strong>Not in the catalogue? Request a live lookup.</strong>
        <p>A GitHub Actions fetch reads the brand's official store, verifies the model identity, and adds the record to this shared catalogue, usually within a few minutes. Automatic for Preethi today; other brands are reviewed by hand.</p>
        <p><a href="${esc(issueUrl(S.brand, S.query.trim()))}" target="_blank" rel="noopener">Request ${esc(S.brand + ' ' + S.query.trim())} on GitHub ↗</a></p></div>` : ''}
      </div></section>`;
    return;
  }
  const recs = await loadBrand(light.brand);
  const p = recs[light.id];
  if (!p) {el.innerHTML = ''; return;}
  renderDetail(el, p);
}

function renderDetail(el, p) {
  const fields = p.groups ? p.groups.flatMap(g => g.items) : [];
  const find = labels => fields.find(i => labels.includes(i.label));
  const highlights = ['Screen Size', 'Resolution', 'Max Wash Capacity(kg)', 'Gross Capacity (Ltrs)', 'Washing Capacity (kg)', 'Maximum capacity in kg (EU 2017/1369)', 'Dimensions of the product', 'Product Dimensions (WxHxD mm)', 'Net Dimension (WxDxH) (mm)', 'Net Dimension (WxHxD)', 'product_dimension_mm', 'product_weight_kg']
    .map(l => find([l])).filter(Boolean).slice(0, 4);
  const fq = S.fieldQuery.toLowerCase();
  const groups = (p.groups || []).map(g => ({...g, items: g.items.filter(i => (g.name + ' ' + i.label + ' ' + i.value).toLowerCase().includes(fq))})).filter(g => g.items.length);
  const vids = MEDIA.filter(v => v.productId === p.id && v.productSource === p.source);
  el.innerHTML = `<section class="file-group"><span class="file-group-label">02 / Your spec sheet</span>
    <div class="result-head"><div><span class="country-tag">${esc(p.brand)} / India · ${esc(sourceKind(p))}</span><h2>${esc(displayLabel(p))}</h2><p>${esc(category(p))}</p></div>
    <div class="product-well">${photoWell(p)}</div></div>
    ${p.sourceConflict ? `<div class="file-callout tone-warning"><strong>Source conflict: power is unresolved</strong><p>${esc(p.sourceConflict)}</p></div>` : ''}
    <div class="source-line"><span><i></i> Captured ${esc(p.checked)}</span><a href="${esc(p.source)}" target="_blank" rel="noopener">Official source</a></div>
    <p class="snapshot-label">Snapshot data · new models are added through the GitHub live-lookup pipeline, not fetched in this page.</p>
    <div class="highlights">${highlights.map(i => `<div><span>${esc(i.label)}</span><strong>${esc(i.value)}</strong></div>`).join('')}</div>
    <div class="spec-heading"><h3>${p.identityOnly ? 'Source identity' : 'Explore specifications'}</h3><span>${fields.length} fields</span></div>
    ${p.identityOnly ? '<div class="file-callout"><strong>Identity-only capture</strong><p>The official page was found, but no labeled specifications were captured. The product identity below is not a specification sheet.</p></div>' : ''}
    <div class="spec-toolbar">
      <div class="file-control"><label class="file-control-label" for="sf-fields">Find a specification</label><input id="sf-fields" class="file-field" type="text" value="${esc(S.fieldQuery)}" autocomplete="off"></div>
      <button type="button" id="sf-expand" class="file-button is-compact">${S.allOpen ? 'Collapse all' : 'Expand all'}</button></div>
    <div class="specs">${groups.length ? groups.map((g, i) => `<details ${S.allOpen || fq || i === 0 ? 'open' : ''}><summary><span>${esc(g.name)}</span><small>${g.items.length}</small></summary>
      <dl class="file-facts">${g.items.map(it => `<div><dt>${esc(it.label)}</dt><dd>${esc(it.value)}</dd></div>`).join('')}</dl></details>`).join('')
      : '<div class="file-callout"><strong>No matching specification</strong><p>Try a field such as capacity, steam or dimensions. No data has been added or inferred.</p></div>'}</div>
    <div class="video-state"><span class="video-icon" aria-hidden="true">▷</span><div><strong>Unboxing &amp; demo videos</strong>
      ${vids.length ? vids.map(v => `<div><p><a href="${esc(v.videoUrl)}" target="_blank" rel="noopener">${esc(v.modelLabel)}: unboxing &amp; first look</a></p>
        <p>External YouTube video · ${Math.round(v.durationSeconds)} seconds · ${esc(v.publisher)}</p>
        <p>Linked from this model's manufacturer page. Checked ${esc(v.checkedAt)}. A short first look, not a complete operating or safety guide. Opens on YouTube; video is not cached or played here.</p></div>`).join('')
      : '<p>No exact-model video has been verified for this entry yet. Similar-model videos are not substituted.</p>'}</div></div>
    <details class="source-notes"><summary>Source notes &amp; catalogue limits</summary>${(p.notes || []).map(n => `<p>${esc(n)}</p>`).join('')}
      <p>Not stated does not mean No. Check energy-label validity and warranty terms for the exact unit before a sale. No live prices or stock claims.</p>
      <p>Photo: ${photoOf(p) ? esc(p.brand) + ' India.' : 'Generic category illustration, not this exact model.'}</p></details>
  </section>`;
  const f = document.getElementById('sf-fields');
  f.oninput = () => {S.fieldQuery = f.value; const pos = f.selectionStart; renderDetail(el, p);
    const f2 = document.getElementById('sf-fields'); f2.focus(); f2.setSelectionRange(pos, pos);};
  document.getElementById('sf-expand').onclick = () => {S.allOpen = !S.allOpen; renderDetail(el, p);};
}

function bind() {
  if (S.tab !== 'finder') {bindCompare(); return;}
  const bs = document.getElementById('sf-brand'), cs = document.getElementById('sf-cat'), q = document.getElementById('sf-query');
  bs.onchange = () => {S.brand = bs.value; S.cat = 'All'; S.query = ''; S.picked = ''; S.fieldQuery = ''; S.allOpen = false; render(); renderResult();};
  cs.onchange = () => {S.cat = cs.value; S.picked = ''; S.fieldQuery = ''; S.allOpen = false; refreshList(); renderResult();};
  q.oninput = () => {S.query = q.value; S.picked = ''; S.fieldQuery = ''; S.allOpen = false; refreshList(); renderResult();};
  document.getElementById('sf-clear').onclick = () => {S.brand = ''; S.cat = 'All'; S.query = ''; S.picked = ''; S.fieldQuery = ''; S.allOpen = false; render(); renderResult();};
  document.querySelectorAll('#sf-listwrap .model').forEach(b => b.onclick = () => {
    S.picked = b.dataset.id; S.fieldQuery = ''; S.allOpen = false;
    document.querySelectorAll('#sf-listwrap .model').forEach(x => {const on = x.dataset.id === S.picked; x.classList.toggle('chosen', on); x.setAttribute('aria-pressed', on); x.querySelector('.model-arrow').textContent = on ? '✓' : '↗';});
    renderResult();
  });
  renderResult();
}
function refreshList() {
  const list = finderList();
  const w = document.getElementById('sf-listwrap');
  if (w) {w.innerHTML = listHTML(list);
    w.querySelectorAll('.model').forEach(b => b.onclick = () => {
      S.picked = b.dataset.id; S.fieldQuery = ''; S.allOpen = false;
      w.querySelectorAll('.model').forEach(x => {const on = x.dataset.id === S.picked; x.classList.toggle('chosen', on); x.setAttribute('aria-pressed', on); x.querySelector('.model-arrow').textContent = on ? '✓' : '↗';});
      renderResult();
    });}
  const c = document.getElementById('sf-count');
  if (c) c.textContent = S.brand ? list.length.toLocaleString('en-IN') + ' ' + (list.length === 1 ? 'match' : 'matches') : 'Ready when you are';
}

// ---------------- compare ----------------
const cmpMatches = q => !q.trim() ? [] : ITEMS.filter(p => matchesModel(p, q)).slice(0, 6);

function compareHTML() {
  const slot = (label, key, qkey) => {
    const val = S[key], q = S[qkey];
    const light = val ? ITEMS.find(p => p.id === val) : null;
    return `<div class="compare-pick"><span class="eyebrow">${label}</span>
      <div class="file-control"><label class="file-control-label" for="cmp-${key}">${label} search</label>
      <input id="cmp-${key}" class="file-field" type="text" value="${esc(q)}" autocomplete="off"></div>
      <p class="hint">${light ? 'Selected: ' + esc(displayLabel(light)) : 'Type a brand or model. Spaces, hyphens and case are optional. Up to 6 choices.'}</p>
      <div class="compare-choice" id="cmp-choice-${key}">${!val && q.trim() ? cmpMatches(q).map(p =>
        `<button type="button" class="sf-compare-choice-button" data-slot="${key}" data-id="${esc(p.id)}" aria-pressed="false"><span class="file-hover-underline">${esc(displayLabel(p))}</span></button>`).join('') : ''}</div>
      ${val ? `<button type="button" class="file-button is-ghost is-compact" id="cmp-clear-${key}">Clear ${label.toLowerCase()}</button>` : ''}
    </div>`;
  };
  return `<div class="compare-view"><section class="file-group"><span class="file-group-label">TWO MODELS / ONE CLEAR VIEW</span>
    <h2 class="compare-title">Make the differences clear.</h2>
    <p class="hint">Start with two models of your choice. Nothing is selected by default.</p>
    <div class="compare-picks">${slot('Model 1', 'left', 'leftQuery')}${slot('Model 2', 'right', 'rightQuery')}</div>
    <div id="cmp-out"></div>
  </section></div>`;
}

async function renderCompareOut() {
  const out = document.getElementById('cmp-out');
  if (!out) return;
  const la = S.left ? ITEMS.find(p => p.id === S.left) : null;
  const lb = S.right ? ITEMS.find(p => p.id === S.right) : null;
  if (!la || !lb) {
    out.innerHTML = `<div class="sf-compare-empty"><span class="eyebrow">${la || lb ? 'ONE MORE TO GO' : 'A CLEAN START'}</span>
      <h2>${la || lb ? 'Choose the other model.' : 'Two models. Your choice.'}</h2>
      <p>Search above, then select each model to build your comparison.</p></div>`;
    return;
  }
  const [ra, rb] = await Promise.all([loadBrand(la.brand), loadBrand(lb.brand)]);
  const a = ra[S.left], b = rb[S.right];
  if (!a || !b) {out.innerHTML = ''; return;}
  const rows = comparisonRows(a, b);
  const shown = S.diffOnly ? rows.filter(r => r.different && !r.internal) : rows;
  const cell = (r, i) => r.label === 'Source identity / Product name'
    ? `<details class="cmp-source-title"><summary>Full source title</summary><p>${esc(r.values[i])}</p></details>` : esc(r.values[i]);
  out.innerHTML = `
    ${[a, b].filter(p => p.sourceConflict).map(p => `<div class="file-callout tone-warning"><strong>${esc(p.model)}: source conflict</strong><p>${esc(p.sourceConflict)}</p></div>`).join('')}
    ${S.left === S.right ? '<div class="file-callout"><strong>Same model selected</strong><p>Choose a different second model to see useful differences.</p></div>' : ''}
    ${category(a) !== category(b) ? '<div class="file-callout"><strong>Different categories</strong><p>Choose products in the same category for a useful comparison.</p></div>' : ''}
    <div class="compare-products">${[a, b].map((p, i) => `<div><span class="country-tag">MODEL ${i + 1} / ${esc(p.brand)}</span>
      ${photoOf(p) ? `<img src="${esc(photoOf(p))}" alt="${esc(p.brand + ' ' + p.model)}">` : `<div class="compare-illustration">${iconSVG(p)}<small>Category illustration</small></div>`}
      <strong>${esc(displayLabel(p))}</strong><p>${esc(category(p))}</p>
      ${p.identityOnly ? '<p><strong>Identity only</strong> No labeled specifications were captured for this page.</p>' : ''}
      <a href="${esc(p.source)}" target="_blank" rel="noopener">Official source</a></div>`).join('')}</div>
    ${category(a) === category(b) && S.left !== S.right ? `
    <div class="cmp-bar"><span role="status">${shown.length} of ${rows.length} rows</span>
      <button type="button" id="cmp-diff" class="file-button is-compact ${S.diffOnly ? 'is-selected' : ''}">${S.diffOnly ? 'Show all rows' : 'Differences only'}</button></div>
    <div class="cmp-wrap"><table class="cmp-table" aria-label="Selected published specifications"><thead><tr><th scope="col">Section / field</th><th scope="col">${esc(displayLabel(a))}</th><th scope="col">${esc(displayLabel(b))}</th></tr></thead>
    <tbody>${shown.map(r => `<tr class="${r.different && !r.internal ? 'cmp-diff' : ''}"><th scope="row">${esc(r.label)}${r.mapped ? `<details class="cmp-provenance"><summary>Source labels</summary><p>Model 1: ${esc(r.sourceLabels[0] ?? 'Not in this table')}</p><p>Model 2: ${esc(r.sourceLabels[1] ?? 'Not in this table')}</p></details>` : ''}</th><td>${cell(r, 0)}</td><td>${cell(r, 1)}</td></tr>`).join('')}</tbody></table></div>` : ''}
    <div class="file-callout"><strong>Read the labels</strong><p>Compare ignores label whitespace and aligns the verified Bajaj room-heater labels Max.Wattage and Max. Wattage. Open Source labels on a mapped row for the original wording. Other fields stay separate; heat settings are not maximum wattage. Differences only ignores whitespace-only value changes and leaves out manufacturer variant IDs and SKUs. Show all rows and Find a model retain those details. Not in this table means the field is absent from this capture, not that the feature is missing. Units and dimension order stay as published. Dated captures, not live data.</p></div>`;
  const d = document.getElementById('cmp-diff');
  if (d) d.onclick = () => {S.diffOnly = !S.diffOnly; renderCompareOut();};
}

function bindCompare() {
  [['left', 'leftQuery'], ['right', 'rightQuery']].forEach(([key, qkey]) => {
    const inp = document.getElementById('cmp-' + key);
    inp.oninput = () => {S[qkey] = inp.value; if (S[key]) S[key] = '';
      const pos = inp.selectionStart; render();
      const again = document.getElementById('cmp-' + key); again.focus(); again.setSelectionRange(pos, pos);
      renderCompareOut();};
    const clr = document.getElementById('cmp-clear-' + key);
    if (clr) clr.onclick = () => {S[key] = ''; S[qkey] = ''; render(); renderCompareOut();};
  });
  document.querySelectorAll('.sf-compare-choice-button').forEach(b => b.onclick = () => {
    S[b.dataset.slot] = b.dataset.id; render(); renderCompareOut();
  });
  renderCompareOut();
}

// ---------------- coverage & closing ----------------
document.getElementById('coverage-body').innerHTML = (() => {
  const caps = BRANDS.map(x => `${x.n.toLocaleString('en-IN')} ${x.b} India`).join(', ');
  return `<strong>Partial catalogue, dated captures</strong><p>${ITEMS.filter(p => !p.identityOnly).length.toLocaleString('en-IN')} official-source captures (${caps}) taken from official site maps, product pages and listings and Godrej 2025 and 2026 catalogues, across ${BRANDS.length} brands, plus dated starter snapshots. Coverage limits: LG has only two starter records; models absent from examined source pages are not included. Most entries use category illustrations rather than model photos. Two manufacturer-linked unboxing videos are available as external YouTube links for Preethi Zion MG227 and Zodiac Glitter MG264. Video files are not cached and there is no in-page player. Other entries may have no verified video. No stock or pricing data is shown. Some pages have identity only, not specifications. Product bundles and spare parts are separate categories, not additional appliance models.</p>
  <p><strong>Live new-model lookup runs on GitHub.</strong> This site is served free from GitHub Pages and its catalogue is the public repository ${REPO.replace('https://github.com/', '')}. Requesting a missing model (the link appears when a search finds nothing) opens a prefilled GitHub issue; a GitHub Actions run then reads the brand's official store, verifies the model identity against the source, and commits the record and photo into the shared catalogue. Automatic for Preethi today; other brands are reviewed by hand. New records appear after the run and the Pages redeploy, usually within a few minutes. Every fetch is a single polite request with no retries against refusals.</p>`;
})();
document.getElementById('closing').innerHTML =
  'Philips: 41 reviewed single-variant pages added; other captures remain unpublished pending source-conflict and category review. Vidiem: 22 reviewed single-variant pages added; other captures remain unpublished. Sujata: 67 examined source pages added, all with labeled specifications. Wonderchef: 1,123 dated source pages, including 261 identity-only pages without captured specifications. Twelve title/spec warranty conflicts and two nonproduct pages are withheld. Seven records carry prominent title/spec power-conflict warnings. Renewed and region-specific listings retain their source titles. Partial snapshot of official captures · Independent portfolio prototype · Brand names and photos belong to their owners.<br>© 2026 denelli.in · Copyright, strictly prohibited.';

render();
