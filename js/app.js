import {
  CATALOG, STORES, STORE_BY_ID, QUALITY, VERSION_INFO, SIZES, KIT_TYPES,
  LEAGUES, BRANDS, TEAMS_LIST, CURRENCIES,
} from './data.js';
import { jerseySVG, sparklineSVG } from './jersey-svg.js';

/* ==========================================================================
   Helpers
   ========================================================================== */
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const BY_ID = Object.fromEntries(CATALOG.map(j => [j.id, j]));
const PRICE_CEIL = Math.ceil(Math.max(...CATALOG.flatMap(j => j.offers.map(o => o.price))) / 10) * 10;

const store = {
  get(k, fallback) { try { const v = localStorage.getItem('jh:' + k); return v == null ? fallback : JSON.parse(v); } catch { return fallback; } },
  set(k, v) { try { localStorage.setItem('jh:' + k, JSON.stringify(v)); } catch { /* storage unavailable */ } },
};

/* ==========================================================================
   State
   ========================================================================== */
const DEFAULT_FILTERS = () => ({
  q: '', league: [], team: [], kit: [], version: [], brand: [], store: [], size: [],
  min: 0, max: PRICE_CEIL, inStock: true, onSale: false, newOnly: false, personalise: false,
});

const state = {
  f: DEFAULT_FILTERS(),
  sort: 'relevance',
  density: store.get('density', 'comfy'),
  currency: store.get('currency', 'USD'),
  theme: store.get('theme', null),
  wishlist: new Set(store.get('wishlist', [])),
  compare: [],
  teamQuery: '',
  teamsExpanded: false,
};

/* ---------- URL <-> state ---------- */
const ARRAY_KEYS = ['league', 'team', 'kit', 'version', 'brand', 'store', 'size'];
function readURL() {
  const p = new URLSearchParams(location.search);
  const f = DEFAULT_FILTERS();
  if (p.has('q')) f.q = p.get('q');
  for (const k of ARRAY_KEYS) if (p.has(k)) f[k] = p.get(k).split(',').filter(Boolean);
  if (p.has('min')) f.min = +p.get('min') || 0;
  if (p.has('max')) f.max = Math.min(PRICE_CEIL, +p.get('max') || PRICE_CEIL);
  if (p.has('stock')) f.inStock = p.get('stock') !== '0';
  f.onSale = p.get('sale') === '1';
  f.newOnly = p.get('new') === '1';
  f.personalise = p.get('print') === '1';
  state.f = f;
  if (p.has('sort')) state.sort = p.get('sort');
  return p.get('jersey');
}
function writeURL(openId) {
  const f = state.f, p = new URLSearchParams();
  if (f.q) p.set('q', f.q);
  for (const k of ARRAY_KEYS) if (f[k].length) p.set(k, f[k].join(','));
  if (f.min > 0) p.set('min', f.min);
  if (f.max < PRICE_CEIL) p.set('max', f.max);
  if (!f.inStock) p.set('stock', '0');
  if (f.onSale) p.set('sale', '1');
  if (f.newOnly) p.set('new', '1');
  if (f.personalise) p.set('print', '1');
  if (state.sort !== 'relevance') p.set('sort', state.sort);
  if (openId) p.set('jersey', openId);
  const qs = p.toString();
  try { history.replaceState(null, '', qs ? `?${qs}` : location.pathname); } catch { /* sandboxed */ }
}

/* ==========================================================================
   Money & dates
   ========================================================================== */
const fmtCache = {};
function money(usd, { compact = false } = {}) {
  const c = CURRENCIES[state.currency];
  const key = state.currency + compact;
  fmtCache[key] ??= new Intl.NumberFormat(c.locale, {
    style: 'currency', currency: state.currency,
    minimumFractionDigits: compact ? 0 : c.digits, maximumFractionDigits: compact ? 0 : c.digits,
  });
  return fmtCache[key].format(usd * c.rate);
}
const toLocal = usd => usd * CURRENCIES[state.currency].rate;
const toUSD = local => local / CURRENCIES[state.currency].rate;

const dayFmt = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
function arrival([a, b]) {
  const now = new Date();
  const d1 = new Date(now); d1.setDate(now.getDate() + a);
  const d2 = new Date(now); d2.setDate(now.getDate() + b);
  return `${dayFmt.format(d1)} – ${dayFmt.format(d2)}`;
}

/* ==========================================================================
   Filtering
   ========================================================================== */
function offerMatches(o, f, ignore) {
  if (ignore !== 'version' && f.version.length && !f.version.includes(o.version)) return false;
  if (ignore !== 'store' && f.store.length && !f.store.includes(o.storeId)) return false;
  if (ignore !== 'size' && f.size.length && !f.size.some(s => o.sizes[s] > 0)) return false;
  if (ignore !== 'price' && (o.price < f.min || o.price > f.max)) return false;
  if (f.inStock && !o.inStock) return false;
  if (f.onSale && !o.onSale) return false;
  if (f.newOnly && o.condition !== 'New') return false;
  if (f.personalise && !o.personalisation) return false;
  return true;
}

function textMatch(j, q) {
  if (!q) return true;
  const hay = `${j.team} ${j.crest} ${j.league} ${j.brand} ${j.kit} ${j.season} ${j.retro ? 'retro classic vintage' : ''} ${j.national ? 'national world cup' : 'club'}`.toLowerCase();
  return q.toLowerCase().split(/\s+/).filter(Boolean).every(t => hay.includes(t));
}

/** Returns the offers of `j` that pass the filters (empty array = excluded). */
function matchJersey(j, f, ignore) {
  if (!textMatch(j, f.q)) return [];
  if (ignore !== 'league' && f.league.length && !f.league.includes(j.league)) return [];
  if (ignore !== 'team' && f.team.length && !f.team.includes(j.team)) return [];
  if (ignore !== 'kit' && f.kit.length && !f.kit.includes(j.kit)) return [];
  if (ignore !== 'brand' && f.brand.length && !f.brand.includes(j.brand)) return [];
  return j.offers.filter(o => offerMatches(o, f, ignore));
}

function computeResults() {
  const out = [];
  for (const j of CATALOG) {
    const offers = matchJersey(j, state.f);
    if (!offers.length) continue;
    const best = offers.reduce((a, b) => (b.total < a.total ? b : a));
    const minPrice = Math.min(...offers.map(o => o.price));
    const maxPrice = Math.max(...offers.map(o => o.price));
    out.push({ j, offers, best, minPrice, maxPrice, saving: likeForLikeSaving(offers), stores: new Set(offers.map(o => o.storeId)).size });
  }
  const sorters = {
    'relevance': (a, b) => b.j.popularity - a.j.popularity,
    'price-asc': (a, b) => a.minPrice - b.minPrice,
    'price-desc': (a, b) => b.minPrice - a.minPrice,
    'saving': (a, b) => b.saving - a.saving,
    'stores': (a, b) => b.stores - a.stores || a.minPrice - b.minPrice,
    'newest': (a, b) => b.j.released.localeCompare(a.j.released),
  };
  return out.sort(sorters[state.sort] || sorters.relevance);
}

/** Saving of the cheapest listing vs. the dearest listing of the same version & condition. */
function likeForLikeSaving(offers) {
  const cheapest = offers.reduce((a, b) => (b.price < a.price ? b : a));
  const peers = offers.filter(o => o.version === cheapest.version && o.condition === cheapest.condition);
  const top = Math.max(cheapest.rrp, ...peers.map(o => o.price));
  return 1 - cheapest.price / top;
}

/** Facet counts: how many jerseys each option would give with the other filters applied. */
function facetCount(key, value) {
  const f = { ...state.f, [key]: [value] };
  let n = 0;
  for (const j of CATALOG) if (matchJersey(j, f).length) n++;
  return n;
}

/* ==========================================================================
   Rendering — filters
   ========================================================================== */
const VERSION_ORDER = ['Player', 'Fan', 'Retro'];
const FILTER_GROUPS = [
  { key: 'league', title: 'League', options: () => LEAGUES.map(v => ({ v, label: v })) },
  { key: 'team', title: 'Club / Nation', options: () => TEAMS_LIST.map(v => ({ v, label: v })), searchable: true },
  { key: 'kit', title: 'Kit', options: () => KIT_TYPES.map(v => ({ v, label: v })), inline: true },
  { key: 'version', title: 'Version & quality', options: () => VERSION_ORDER.map(v => ({ v, label: VERSION_INFO[v].label, hint: VERSION_INFO[v].blurb })) },
  { key: 'brand', title: 'Brand', options: () => BRANDS.map(v => ({ v, label: v === 'Retro' ? 'Retro / vintage' : v })), inline: true },
  { key: 'store', title: 'Store', options: () => STORES.map(s => ({ v: s.id, label: s.name, hint: `★ ${s.rating} · ${s.type}` })) },
];

function renderFilters() {
  const body = $('#filterBody');
  const f = state.f;
  const openState = store.get('openGroups', { league: true, version: true, size: true, price: true, kit: true });

  const group = (key, title, inner, count = 0) => `
    <details class="fgroup" data-group="${key}" ${openState[key] ? 'open' : ''}>
      <summary><span>${title}</span>${count ? `<span class="fgroup__count">${count}</span>` : ''}<svg class="i chev" viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></svg></summary>
      <div class="fgroup__body">${inner}</div>
    </details>`;

  let html = '';

  // Quick toggles
  html += `<div class="toggles">
    ${toggle('inStock', 'In stock only', f.inStock)}
    ${toggle('onSale', 'On sale', f.onSale)}
    ${toggle('newOnly', 'New only (hide pre-owned)', f.newOnly)}
    ${toggle('personalise', 'Name & number printing', f.personalise)}
  </div>`;

  // Size
  html += group('size', 'Your size', `<div class="sizes">${SIZES.map(s => {
    const n = facetCount('size', s);
    return `<button class="size ${f.size.includes(s) ? 'is-on' : ''}" data-size="${s}" ${n ? '' : 'disabled'} aria-pressed="${f.size.includes(s)}">${s}</button>`;
  }).join('')}</div><p class="fhint">Stores without your size in stock are hidden.</p>`, f.size.length);

  // Price
  const lo = Math.round(toLocal(f.min)), hi = Math.round(toLocal(f.max)), ceil = Math.round(toLocal(PRICE_CEIL));
  html += group('price', 'Price', `
    <div class="range" style="--lo:${(f.min / PRICE_CEIL) * 100}%;--hi:${(f.max / PRICE_CEIL) * 100}%">
      <div class="range__track"><div class="range__fill"></div></div>
      <input type="range" id="priceMin" min="0" max="${ceil}" step="1" value="${lo}" aria-label="Minimum price" />
      <input type="range" id="priceMax" min="0" max="${ceil}" step="1" value="${hi}" aria-label="Maximum price" />
    </div>
    <div class="range__vals"><span id="priceMinLabel">${money(f.min, { compact: true })}</span><span id="priceMaxLabel">${money(f.max, { compact: true })}${f.max >= PRICE_CEIL ? '+' : ''}</span></div>`,
    (f.min > 0 || f.max < PRICE_CEIL) ? 1 : 0);

  for (const g of FILTER_GROUPS) {
    let opts = g.options();
    let extra = '';
    if (g.searchable) {
      const tq = state.teamQuery.toLowerCase();
      if (tq) opts = opts.filter(o => o.label.toLowerCase().includes(tq));
      const selectedFirst = [...opts.filter(o => f[g.key].includes(o.v)), ...opts.filter(o => !f[g.key].includes(o.v))];
      const limit = state.teamsExpanded || tq ? Infinity : 8;
      extra = `<input class="fsearch" id="teamSearch" type="search" placeholder="Find a team…" value="${esc(state.teamQuery)}" />`;
      const shown = selectedFirst.slice(0, limit);
      const more = selectedFirst.length > limit ? `<button class="link-btn" id="teamsMore">Show all ${selectedFirst.length}</button>` : '';
      opts = shown;
      extra += '%%LIST%%' + more;
    }
    const list = `<ul class="${g.inline ? 'opts opts--inline' : 'opts'}">${opts.map(o => {
      const n = facetCount(g.key, o.v);
      const on = f[g.key].includes(o.v);
      return `<li><label class="opt ${!n && !on ? 'is-dim' : ''}">
        <input type="checkbox" data-key="${g.key}" value="${esc(o.v)}" ${on ? 'checked' : ''} />
        <span class="opt__box" aria-hidden="true"></span>
        <span class="opt__text"><span class="opt__label">${esc(o.label)}</span>${o.hint && !g.inline ? `<span class="opt__hint">${esc(o.hint)}</span>` : ''}</span>
        <span class="opt__n">${n}</span>
      </label></li>`;
    }).join('') || '<li class="fhint">No matches</li>'}</ul>`;
    html += group(g.key, g.title, extra ? extra.replace('%%LIST%%', list) : list, f[g.key].length);
  }

  // preserve focus for the team search box
  const hadFocus = document.activeElement?.id;
  const caret = document.activeElement?.selectionStart;
  body.innerHTML = html;
  if (hadFocus === 'teamSearch') { const el = $('#teamSearch'); el.focus(); el.setSelectionRange(caret, caret); }
}

function toggle(key, label, on) {
  return `<label class="switch"><input type="checkbox" data-toggle="${key}" ${on ? 'checked' : ''} /><span class="switch__ui" aria-hidden="true"></span><span>${label}</span></label>`;
}

/* ==========================================================================
   Rendering — grid
   ========================================================================== */
function sizeStrip(offers) {
  return SIZES.map(s => {
    const qty = offers.reduce((n, o) => n + (o.sizes[s] || 0), 0);
    const cls = qty === 0 ? 'is-out' : qty <= 3 ? 'is-low' : '';
    return `<span class="sz ${cls}" title="${s}: ${qty === 0 ? 'out of stock' : qty <= 3 ? 'low stock' : 'in stock'}">${s}</span>`;
  }).join('');
}

function cardHTML(r, i) {
  const { j, offers, best, minPrice, maxPrice, saving, stores } = r;
  const versions = [...new Set(offers.map(o => o.version))].sort((a, b) => VERSION_ORDER.indexOf(a) - VERSION_ORDER.indexOf(b));
  const storeIds = [...new Set(offers.map(o => o.storeId))];
  const saved = state.wishlist.has(j.id);
  const comparing = state.compare.includes(j.id);
  const lowest12 = minPrice <= Math.min(...j.history) + 0.01;
  const badges = [];
  if (saving >= 0.15) badges.push(`<span class="tag tag--deal">−${Math.round(saving * 100)}%</span>`);
  if (lowest12) badges.push(`<span class="tag tag--gold">12-wk low</span>`);

  return `<article class="card" style="--c1:${j.colors.p};--c2:${j.colors.s};--i:${i}" data-id="${j.id}">
    <button class="card__media" data-open="${j.id}" aria-label="View ${esc(j.title)} — compare ${stores} stores">
      <span class="card__glow" aria-hidden="true"></span>
      ${jerseySVG(j)}
      <span class="card__badges">${badges.join('')}</span>
      <span class="card__versions">${versions.map(v => `<span class="vchip vchip--${v.toLowerCase()}">${VERSION_INFO[v].short}</span>`).join('')}</span>
    </button>
    <button class="heart ${saved ? 'is-on' : ''}" data-save="${j.id}" aria-pressed="${saved}" aria-label="${saved ? 'Remove from' : 'Save to'} wishlist">
      <svg class="i" viewBox="0 0 24 24"><path d="M12 20s-7-4.4-9.2-9A5 5 0 0 1 12 6a5 5 0 0 1 9.2 5c-2.2 4.6-9.2 9-9.2 9z"/></svg>
    </button>
    <div class="card__body">
      <p class="card__meta">${esc(j.league)} <span>·</span> ${esc(j.brand === 'Retro' ? 'Vintage' : j.brand)}</p>
      <h3 class="card__title"><button data-open="${j.id}">${esc(j.team)}</button></h3>
      <p class="card__kit">${esc(j.kit)} <span>${esc(j.season)}</span></p>
      <div class="card__price">
        <span class="from">from</span>
        <b>${money(minPrice)}</b>
        ${maxPrice > minPrice + 0.5 ? `<span class="upto">– ${money(maxPrice, { compact: true })}</span>` : ''}
      </div>
      <p class="card__best">Best at <b>${esc(STORE_BY_ID[best.storeId].short)}</b> · ${best.shipping ? `+${money(best.shipping)} ship` : 'free delivery'}</p>
      <div class="card__foot">
        <span class="stores" title="${storeIds.map(id => STORE_BY_ID[id].name).join(', ')}">
          ${storeIds.slice(0, 4).map(id => `<i style="--t:${STORE_BY_ID[id].tone}">${STORE_BY_ID[id].name[0]}</i>`).join('')}
          <em>${stores} store${stores > 1 ? 's' : ''}</em>
        </span>
        <label class="cmp ${comparing ? 'is-on' : ''}">
          <input type="checkbox" data-compare="${j.id}" ${comparing ? 'checked' : ''} /> Compare
        </label>
      </div>
      <div class="card__sizes" aria-label="Size availability">${sizeStrip(offers)}</div>
    </div>
  </article>`;
}

let lastResults = [];
function renderGrid() {
  const results = computeResults();
  lastResults = results;
  const grid = $('#grid');
  grid.className = `grid grid--${state.density}`;
  grid.innerHTML = results.map(cardHTML).join('');
  $('#empty').hidden = results.length > 0;
  $('#resultCount').textContent = results.length;
  $('#applyCount').textContent = results.length;
  const offers = results.reduce((n, r) => n + r.offers.length, 0);
  $('#resultSub').textContent = results.length ? `· ${offers} listings across ${new Set(results.flatMap(r => r.offers.map(o => o.storeId))).size} stores` : '';
}

function renderChips() {
  const f = state.f, chips = [];
  const add = (label, action) => chips.push(`<button class="chip" data-chip="${esc(action)}">${esc(label)}<svg class="i" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button>`);
  if (f.q) add(`“${f.q}”`, 'q');
  for (const k of ARRAY_KEYS) for (const v of f[k]) add(k === 'store' ? STORE_BY_ID[v].name : k === 'version' ? VERSION_INFO[v].short : k === 'size' ? `Size ${v}` : v, `${k}:${v}`);
  if (f.min > 0 || f.max < PRICE_CEIL) add(`${money(f.min, { compact: true })} – ${money(f.max, { compact: true })}`, 'price');
  if (f.onSale) add('On sale', 'onSale');
  if (f.newOnly) add('New only', 'newOnly');
  if (f.personalise) add('Printing', 'personalise');
  if (!f.inStock) add('Incl. out of stock', 'inStock');
  $('#activeChips').innerHTML = chips.join('');
  const n = chips.length;
  const dot = $('#filterCount');
  dot.hidden = !n; dot.textContent = n;
  // league rail state
  $$('#leagueRail .rail__item').forEach(b => {
    const v = b.dataset.league;
    b.classList.toggle('is-on', v === '' ? !f.league.length : f.league.length === 1 && f.league[0] === v);
  });
}

function update({ filters = true } = {}) {
  if (filters) renderFilters();
  renderGrid();
  renderChips();
  writeURL($('#detail').open ? $('#detail').dataset.id : null);
}

/* ==========================================================================
   Detail dialog
   ========================================================================== */
const detailState = { version: 'all', size: null };

function openDetail(id, { keepFilters = false } = {}) {
  const j = BY_ID[id];
  if (!j) return;
  const dlg = $('#detail');
  dlg.dataset.id = id;
  if (!keepFilters) {
    detailState.version = state.f.version.length === 1 ? state.f.version[0] : 'all';
    detailState.size = state.f.size.length === 1 ? state.f.size[0] : null;
  }
  renderDetail(j);
  if (!dlg.open) { dlg.showModal(); dlg.scrollTop = 0; }
  writeURL(id);
}

function renderDetail(j) {
  const dlg = $('#detail');
  const versions = [...new Set(j.offers.map(o => o.version))].sort((a, b) => VERSION_ORDER.indexOf(a) - VERSION_ORDER.indexOf(b));
  let offers = j.offers.filter(o => (detailState.version === 'all' || o.version === detailState.version));
  if (detailState.size) offers = offers.filter(o => o.sizes[detailState.size] > 0);
  offers = offers.slice().sort((a, b) => (b.inStock - a.inStock) || a.total - b.total);
  const best = offers.find(o => o.inStock);
  const priciest = offers.length ? Math.max(...offers.map(o => o.total)) : 0;
  const lowest = Math.min(...j.history);
  const atLow = j.minPrice <= lowest + 0.01;
  const saved = state.wishlist.has(j.id);
  const brandQ = QUALITY[j.brand] || QUALITY.Retro;

  dlg.innerHTML = `
  <div class="sheet__inner detail" style="--c1:${j.colors.p};--c2:${j.colors.s}">
    <header class="sheet__bar">
      <p class="crumbs">${esc(j.league)} <span>/</span> ${esc(j.team)} <span>/</span> ${esc(j.kit)}</p>
      <div class="sheet__bar-actions">
        <button class="icon-btn" data-share aria-label="Copy link"><svg class="i" viewBox="0 0 24 24"><path d="M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1"/><path d="M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1"/></svg></button>
        <button class="icon-btn ${saved ? 'is-on' : ''}" data-save="${j.id}" aria-pressed="${saved}" aria-label="Save"><svg class="i" viewBox="0 0 24 24"><path d="M12 20s-7-4.4-9.2-9A5 5 0 0 1 12 6a5 5 0 0 1 9.2 5c-2.2 4.6-9.2 9-9.2 9z"/></svg></button>
        <button class="icon-btn" data-close aria-label="Close"><svg class="i" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button>
      </div>
    </header>

    <div class="detail__grid">
      <div class="detail__visual">
        <div class="detail__stage">${jerseySVG(j, { detail: true })}</div>
        <div class="history">
          <div class="history__head">
            <span>Lowest listed price · 12 weeks</span>
            <b class="${atLow ? 'up' : ''}">${atLow ? 'At its lowest' : `Low was ${money(lowest)}`}</b>
          </div>
          ${sparklineSVG(j.history)}
          <div class="history__axis"><span>12 wks ago</span><span>Today ${money(j.minPrice)}</span></div>
        </div>
        ${j.story ? `<blockquote class="story">${esc(j.story)}</blockquote>` : ''}
      </div>

      <div class="detail__info">
        <p class="eyebrow">${esc(j.brand === 'Retro' ? 'Vintage & reissue' : j.brand)} · ${esc(j.season)}</p>
        <h2 id="detailTitle" class="detail__title">${esc(j.team)} <em>${esc(j.kit)}</em></h2>

        ${best ? `<div class="bestbox">
          <div>
            <p class="bestbox__label">Best delivered price${detailState.size ? ` in ${detailState.size}` : ''}</p>
            <p class="bestbox__price">${money(best.total)} ${best.rrp > best.price + 0.5 ? `<s>${money(best.rrp)}</s>` : ''}</p>
            <p class="bestbox__meta"><b>${esc(STORE_BY_ID[best.storeId].name)}</b> · ${VERSION_INFO[best.version].short}${best.condition !== 'New' ? ` · ${esc(best.condition)}` : ''} · arrives ${arrival(best.delivery)}</p>
          </div>
          <button class="btn btn--primary btn--lg" data-go="${best.id}">Go to store <svg class="i" viewBox="0 0 24 24"><path d="M7 17 17 7M8 7h9v9"/></svg></button>
        </div>
        ${priciest - best.total > 1 ? `<p class="savenote">You save <b>${money(priciest - best.total)}</b> vs. the most expensive listing shown.</p>` : ''}` :
        `<div class="bestbox bestbox--none"><p>No store has this in ${detailState.size ? `size ${detailState.size}` : 'stock'} for the selected version.</p></div>`}

        <div class="pickers">
          <div class="picker">
            <span class="picker__label">Version</span>
            <div class="seg seg--text" role="group" aria-label="Version">
              <button class="seg__btn ${detailState.version === 'all' ? 'is-on' : ''}" data-dver="all">All</button>
              ${versions.map(v => `<button class="seg__btn ${detailState.version === v ? 'is-on' : ''}" data-dver="${v}">${VERSION_INFO[v].short}</button>`).join('')}
            </div>
          </div>
          <div class="picker">
            <span class="picker__label">Size</span>
            <div class="sizes sizes--sm">
              ${SIZES.map(s => {
                const any = j.offers.some(o => (detailState.version === 'all' || o.version === detailState.version) && o.sizes[s] > 0);
                return `<button class="size ${detailState.size === s ? 'is-on' : ''}" data-dsize="${s}" ${any ? '' : 'disabled'}>${s}</button>`;
              }).join('')}
            </div>
          </div>
        </div>

        <h3 class="sub">Where to buy <span>${offers.length} listing${offers.length === 1 ? '' : 's'}</span></h3>
        <ol class="offers">
          ${offers.map((o, idx) => offerRow(o, idx === 0 && o.inStock, detailState.size)).join('') || '<li class="fhint">Nothing matches — try another size or version.</li>'}
        </ol>

        <h3 class="sub">Build quality <span>what you’re paying for</span></h3>
        <div class="quality">
          ${Object.entries(brandQ).filter(([v]) => versions.includes(v)).map(([v, q]) => `
            <div class="qcard qcard--${v.toLowerCase()}">
              <div class="qcard__head"><span class="vchip vchip--${v.toLowerCase()}">${VERSION_INFO[v].short}</span><span class="stars" aria-label="Quality ${q.score} of 5">${'●'.repeat(q.score)}<i>${'●'.repeat(5 - q.score)}</i></span></div>
              <p class="qcard__blurb">${VERSION_INFO[v].blurb}</p>
              <dl>
                <div><dt>Fabric tech</dt><dd>${q.tech}</dd></div>
                <div><dt>Fit</dt><dd>${q.fit}</dd></div>
                <div><dt>Crest</dt><dd>${q.crest}</dd></div>
                <div><dt>Weight</dt><dd>~${q.weight} g</dd></div>
                <div><dt>Material</dt><dd>${q.fabric}</dd></div>
                <div><dt>From</dt><dd>${(() => { const ps = j.offers.filter(o => o.version === v).map(o => o.price); return ps.length ? money(Math.min(...ps)) : '—'; })()}</dd></div>
              </dl>
            </div>`).join('')}
        </div>
        ${versions.includes('Player') && versions.includes('Fan') ? `<p class="fhint">Tip: player versions run about one size small. Size up if you prefer a relaxed fit.</p>` : ''}
      </div>
    </div>

    ${similarHTML(j)}
  </div>`;
}

function offerRow(o, isBest, size) {
  const s = STORE_BY_ID[o.storeId];
  const stockQty = size ? o.sizes[size] : null;
  const sizes = SIZES.map(z => `<span class="sz ${o.sizes[z] === 0 ? 'is-out' : o.sizes[z] <= 3 ? 'is-low' : ''} ${size === z ? 'is-sel' : ''}">${z}</span>`).join('');
  return `<li class="offer ${isBest ? 'is-best' : ''} ${o.inStock ? '' : 'is-oos'}">
    <div class="offer__store">
      <i class="avatar" style="--t:${s.tone}">${s.name[0]}</i>
      <div>
        <p class="offer__name">${esc(s.name)} ${s.verified ? '<svg class="i verified" viewBox="0 0 24 24" aria-label="Verified retailer"><path d="M12 2l2.4 2.2 3.2-.4.9 3.1 2.8 1.6-1.1 3 1.1 3-2.8 1.6-.9 3.1-3.2-.4L12 22l-2.4-2.2-3.2.4-.9-3.1L2.7 15.5l1.1-3-1.1-3 2.8-1.6.9-3.1 3.2.4z"/><path d="m8.5 12 2.5 2.5 4.5-5" stroke="var(--bg)" stroke-width="2"/></svg>' : ''}</p>
        <p class="offer__meta" title="${esc(s.type)}">★ ${s.rating} <span>(${(s.reviews / 1000).toFixed(1)}k reviews)</span></p>
      </div>
    </div>
    <div class="offer__what">
      <span class="vchip vchip--${o.version.toLowerCase()}">${VERSION_INFO[o.version].short}</span>
      ${o.condition !== 'New' ? `<span class="tag tag--muted">${esc(o.condition)}</span>` : ''}
      ${o.personalisation ? '<span class="tag tag--muted">Printing</span>' : ''}
      ${o.onSale ? '<span class="tag tag--deal">Sale</span>' : ''}
    </div>
    <div class="offer__sizes">${sizes}</div>
    <div class="offer__ship">
      <p>${o.inStock ? `Arrives ${arrival(o.delivery)}` : 'Out of stock'}</p>
      <p class="muted">${o.shipping ? `${money(o.shipping)} delivery` : 'Free delivery'} · ${s.returns}-day returns${stockQty != null && stockQty > 0 && stockQty <= 3 ? ` · <b class="warn">Only ${stockQty} left</b>` : ''}</p>
    </div>
    <div class="offer__price">
      ${isBest ? '<span class="tag tag--gold">Best price</span>' : ''}
      <p class="offer__total">${money(o.total)}</p>
      <p class="muted">${o.shipping ? `${money(o.price)} + ship` : 'incl. delivery'}${o.rrp > o.price + 0.5 ? ` · <s>${money(o.rrp)}</s>` : ''}</p>
    </div>
    <button class="btn ${isBest ? 'btn--primary' : 'btn--ghost'} offer__go" data-go="${o.id}" ${o.inStock ? '' : 'disabled'}>Visit</button>
  </li>`;
}

function similarHTML(j) {
  const sim = CATALOG.filter(x => x.id !== j.id && (x.team === j.team || (x.league === j.league && x.kit === j.kit)))
    .sort((a, b) => (b.team === j.team) - (a.team === j.team) || b.popularity - a.popularity).slice(0, 6);
  if (!sim.length) return '';
  return `<section class="similar"><h3 class="sub">You might also like</h3><div class="similar__row">
    ${sim.map(x => `<button class="mini" data-open="${x.id}" style="--c1:${x.colors.p}">
      <span class="mini__art">${jerseySVG(x)}</span>
      <span class="mini__t">${esc(x.team)}</span>
      <span class="mini__s">${esc(x.kit)} ${esc(x.season)} · from ${money(x.minPrice, { compact: true })}</span>
    </button>`).join('')}
  </div></section>`;
}

/* ==========================================================================
   Compare
   ========================================================================== */
function renderTray() {
  const tray = $('#tray');
  tray.hidden = state.compare.length === 0;
  document.body.classList.toggle('has-tray', state.compare.length > 0);
  $('#trayItems').innerHTML = state.compare.map(id => {
    const j = BY_ID[id];
    return `<div class="tray__item"><span class="tray__art">${jerseySVG(j)}</span><span><b>${esc(j.team)}</b><small>${esc(j.kit)} ${esc(j.season)}</small></span><button class="icon-btn icon-btn--sm" data-uncompare="${id}" aria-label="Remove ${esc(j.title)}"><svg class="i" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>`;
  }).join('') + (state.compare.length < 3 ? `<div class="tray__slot">${state.compare.length === 1 ? 'Add 1–2 more' : 'Add 1 more'}</div>` : '');
  $('#trayCompare').disabled = state.compare.length < 2;
}

function toggleCompare(id) {
  const i = state.compare.indexOf(id);
  if (i >= 0) state.compare.splice(i, 1);
  else {
    if (state.compare.length >= 3) { toast('You can compare up to 3 jerseys'); return false; }
    state.compare.push(id);
  }
  renderTray();
  return true;
}

function renderCompare() {
  const items = state.compare.map(id => BY_ID[id]);
  const rows = [
    ['Lowest price', j => money(j.minPrice), j => j.minPrice, 'min'],
    ['Highest price', j => money(j.maxPrice), j => j.maxPrice],
    ['Stores', j => j.storeCount, j => j.storeCount, 'max'],
    ['Versions', j => [...new Set(j.offers.map(o => o.version))].map(v => VERSION_INFO[v].short).join(', ')],
    ['Fastest delivery', j => { const d = Math.min(...j.offers.filter(o => o.inStock).map(o => o.delivery[0])); return `${d} days`; }, j => Math.min(...j.offers.filter(o => o.inStock).map(o => o.delivery[0])), 'min'],
    ['Sizes in stock', j => SIZES.filter(s => j.offers.some(o => o.sizes[s] > 0)).join(' · ')],
    ['Fabric (top version)', j => { const q = QUALITY[j.brand] || QUALITY.Retro; const v = Object.keys(q)[0]; return `${q[v].tech}`; }],
    ['Brand', j => j.brand],
    ['Released', j => new Date(j.released).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' })],
  ];
  $('#compare').innerHTML = `<div class="sheet__inner">
    <header class="sheet__bar"><h2 class="sheet__title">Side by side</h2><button class="icon-btn" data-close aria-label="Close"><svg class="i" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button></header>
    <div class="cmp-table" style="--cols:${items.length}">
      <div class="cmp-row cmp-row--head"><div></div>${items.map(j => `<div class="cmp-head" style="--c1:${j.colors.p}"><button data-open="${j.id}" class="cmp-art">${jerseySVG(j)}</button><b>${esc(j.team)}</b><small>${esc(j.kit)} ${esc(j.season)}</small></div>`).join('')}</div>
      ${rows.map(([label, fmt, val, best]) => {
        let winner = null;
        if (val && best) { const vals = items.map(val); const target = best === 'min' ? Math.min(...vals) : Math.max(...vals); if (vals.filter(v => v === target).length === 1) winner = vals.indexOf(target); }
        return `<div class="cmp-row"><div class="cmp-label">${label}</div>${items.map((j, i) => `<div class="${i === winner ? 'is-win' : ''}">${fmt(j)}</div>`).join('')}</div>`;
      }).join('')}
      <div class="cmp-row"><div></div>${items.map(j => `<div><button class="btn btn--ghost btn--block" data-open="${j.id}">See stores</button></div>`).join('')}</div>
    </div>
  </div>`;
}

/* ==========================================================================
   Wishlist
   ========================================================================== */
function toggleSave(id) {
  if (state.wishlist.has(id)) { state.wishlist.delete(id); toast('Removed from saved'); }
  else { state.wishlist.add(id); toast('Saved — we’ll keep the best price handy'); }
  store.set('wishlist', [...state.wishlist]);
  renderWishCount();
  $$(`[data-save="${id}"]`).forEach(b => { const on = state.wishlist.has(id); b.classList.toggle('is-on', on); b.setAttribute('aria-pressed', on); });
  if ($('#wishlist').open) renderWishlist();
}
function renderWishCount() {
  const b = $('#wishlistCount');
  b.hidden = !state.wishlist.size; b.textContent = state.wishlist.size;
}
function renderWishlist() {
  const items = [...state.wishlist].map(id => BY_ID[id]).filter(Boolean);
  const total = items.reduce((n, j) => n + j.minPrice, 0);
  $('#wishlist').innerHTML = `<div class="sheet__inner">
    <header class="sheet__bar"><h2 class="sheet__title">Saved <span class="muted">${items.length}</span></h2><button class="icon-btn" data-close aria-label="Close"><svg class="i" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button></header>
    ${items.length ? `<ul class="wish">${items.map(j => `<li class="wish__item">
      <button class="wish__art" data-open="${j.id}" style="--c1:${j.colors.p}">${jerseySVG(j)}</button>
      <div class="wish__text"><button data-open="${j.id}"><b>${esc(j.team)}</b></button><small>${esc(j.kit)} ${esc(j.season)} · ${j.storeCount} stores</small><span class="wish__price">from ${money(j.minPrice)}</span></div>
      <button class="icon-btn icon-btn--sm" data-save="${j.id}" aria-label="Remove"><svg class="i" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button>
    </li>`).join('')}</ul>
    <div class="wish__foot"><span>Best total</span><b>${money(total)}</b></div>` :
    `<div class="empty empty--small"><div class="empty__art" aria-hidden="true">♡</div><h3>Nothing saved yet</h3><p>Tap the heart on any jersey to keep it here.</p></div>`}
  </div>`;
}

/* ==========================================================================
   Hero, rail, misc
   ========================================================================== */
function renderHero() {
  const offers = CATALOG.reduce((n, j) => n + j.offers.length, 0);
  const avgSave = CATALOG.reduce((n, j) => n + likeForLikeSaving(j.offers), 0) / CATALOG.length;
  $('#statJerseys').textContent = CATALOG.length;
  $('#statOffers').textContent = offers;
  $('#statSaving').textContent = `${Math.round(avgSave * 100)}%`;
  $('#heroStores').textContent = STORES.length;
  const picks = ['real-madrid-home-2025-26', 'fc-barcelona-home-2025-26', 'argentina-home-2026'].map(id => BY_ID[id]).filter(Boolean);
  $('#heroStage').innerHTML = picks.map((j, i) => `<button class="hero__kit hero__kit--${i}" data-open="${j.id}" style="--c1:${j.colors.p}" tabindex="-1">
    ${jerseySVG(j, { detail: true })}
    <span class="hero__tag"><b>${esc(j.team)}</b><span>from ${money(j.minPrice, { compact: true })} · ${j.storeCount} stores</span></span>
  </button>`).join('');
}

function renderRail() {
  const counts = Object.fromEntries(LEAGUES.map(l => [l, CATALOG.filter(j => j.league === l).length]));
  $('#leagueRail').innerHTML = `<button class="rail__item" data-league="">All <span>${CATALOG.length}</span></button>` +
    LEAGUES.map(l => `<button class="rail__item" data-league="${esc(l)}">${esc(l)} <span>${counts[l]}</span></button>`).join('') +
    `<button class="rail__item rail__item--alt" data-quick="retro">Classics <span>${CATALOG.filter(j => j.retro).length}</span></button>`;
}

let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg; t.classList.add('is-on');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('is-on'), 2400);
}

function applyTheme() {
  const t = state.theme;
  if (t) document.documentElement.dataset.theme = t; else delete document.documentElement.dataset.theme;
}

/* ==========================================================================
   Events
   ========================================================================== */
function bind() {
  // Search with debounce
  const search = $('#search');
  search.value = state.f.q;
  let st;
  search.addEventListener('input', () => { clearTimeout(st); st = setTimeout(() => { state.f.q = search.value.trim(); update(); }, 140); });
  document.addEventListener('keydown', e => {
    if (e.key === '/' && !/input|textarea|select/i.test(document.activeElement.tagName)) { e.preventDefault(); search.focus(); search.select(); }
  });

  $('#currency').value = state.currency;
  $('#currency').addEventListener('change', e => {
    state.currency = e.target.value; store.set('currency', state.currency);
    renderHero(); update();
    if ($('#detail').open) renderDetail(BY_ID[$('#detail').dataset.id]);
  });

  $('#themeToggle').addEventListener('click', () => {
    const cur = state.theme || (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark');
    state.theme = cur === 'dark' ? 'light' : 'dark';
    store.set('theme', state.theme); applyTheme();
  });

  $('#sort').value = state.sort;
  $('#sort').addEventListener('change', e => { state.sort = e.target.value; update({ filters: false }); });

  $$('[data-density]').forEach(b => {
    b.classList.toggle('is-on', b.dataset.density === state.density);
    b.addEventListener('click', () => {
      state.density = b.dataset.density; store.set('density', state.density);
      $$('[data-density]').forEach(x => x.classList.toggle('is-on', x === b));
      renderGrid();
    });
  });

  // Filter panel
  const body = $('#filterBody');
  body.addEventListener('change', e => {
    const el = e.target;
    if (el.dataset.key) {
      const arr = state.f[el.dataset.key];
      if (el.checked) arr.push(el.value); else arr.splice(arr.indexOf(el.value), 1);
      update();
    } else if (el.dataset.toggle) {
      state.f[el.dataset.toggle] = el.checked; update();
    }
  });
  body.addEventListener('click', e => {
    const sz = e.target.closest('[data-size]');
    if (sz) {
      const arr = state.f.size, v = sz.dataset.size;
      if (arr.includes(v)) arr.splice(arr.indexOf(v), 1); else arr.push(v);
      update();
    }
    if (e.target.id === 'teamsMore') { state.teamsExpanded = true; renderFilters(); }
  });
  body.addEventListener('input', e => {
    if (e.target.id === 'teamSearch') { state.teamQuery = e.target.value; renderFilters(); }
    if (e.target.id === 'priceMin' || e.target.id === 'priceMax') {
      const minEl = $('#priceMin'), maxEl = $('#priceMax');
      let lo = +minEl.value, hi = +maxEl.value;
      if (lo > hi - 5) { if (e.target === minEl) lo = hi - 5; else hi = lo + 5; minEl.value = lo; maxEl.value = hi; }
      const ceilLocal = +maxEl.max;
      state.f.min = lo <= 0 ? 0 : toUSD(lo);
      state.f.max = hi >= ceilLocal ? PRICE_CEIL : toUSD(hi);
      const r = $('.range');
      r.style.setProperty('--lo', `${(lo / ceilLocal) * 100}%`);
      r.style.setProperty('--hi', `${(hi / ceilLocal) * 100}%`);
      $('#priceMinLabel').textContent = money(state.f.min, { compact: true });
      $('#priceMaxLabel').textContent = money(state.f.max, { compact: true }) + (state.f.max >= PRICE_CEIL ? '+' : '');
      clearTimeout(st); st = setTimeout(() => update({ filters: false }), 60);
    }
  });
  body.addEventListener('change', e => { if (e.target.id === 'priceMin' || e.target.id === 'priceMax') update(); });
  body.addEventListener('toggle', e => {
    const g = e.target.closest('[data-group]'); if (!g) return;
    const o = store.get('openGroups', { league: true, version: true, size: true, price: true, kit: true });
    o[g.dataset.group] = g.open; store.set('openGroups', o);
  }, true);

  const resetAll = () => { state.f = DEFAULT_FILTERS(); state.teamQuery = ''; search.value = ''; update(); };
  $('#clearAll').addEventListener('click', resetAll);
  $('#emptyReset').addEventListener('click', resetAll);

  // Mobile filter sheet
  const openF = () => { $('#filters').classList.add('is-open'); $('#scrim').hidden = false; document.body.classList.add('lock'); };
  const closeF = () => { $('#filters').classList.remove('is-open'); $('#scrim').hidden = true; document.body.classList.remove('lock'); };
  $('#openFilters').addEventListener('click', openF);
  $('#closeFilters').addEventListener('click', closeF);
  $('#applyFilters').addEventListener('click', () => { closeF(); $('#results').scrollIntoView({ behavior: 'smooth' }); });
  $('#scrim').addEventListener('click', closeF);

  // Chips
  $('#activeChips').addEventListener('click', e => {
    const c = e.target.closest('[data-chip]'); if (!c) return;
    const a = c.dataset.chip;
    if (a === 'q') { state.f.q = ''; search.value = ''; }
    else if (a === 'price') { state.f.min = 0; state.f.max = PRICE_CEIL; }
    else if (a === 'inStock') state.f.inStock = true;
    else if (['onSale', 'newOnly', 'personalise'].includes(a)) state.f[a] = false;
    else { const [k, ...rest] = a.split(':'); const v = rest.join(':'); state.f[k] = state.f[k].filter(x => x !== v); }
    update();
  });

  // League rail
  $('#leagueRail').addEventListener('click', e => {
    const b = e.target.closest('.rail__item'); if (!b) return;
    if (b.dataset.quick === 'retro') { state.f.version = ['Retro']; state.f.league = []; }
    else { state.f.league = b.dataset.league ? [b.dataset.league] : []; if (state.f.version.length === 1 && state.f.version[0] === 'Retro') state.f.version = []; }
    update();
    $('#catalog').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  // Global delegated clicks (cards, dialogs, tray)
  document.addEventListener('click', e => {
    const open = e.target.closest('[data-open]');
    if (open) {
      e.preventDefault();
      ['#compare', '#wishlist'].forEach(s => $(s).open && $(s).close());
      openDetail(open.dataset.open);
      return;
    }
    const save = e.target.closest('[data-save]');
    if (save) { toggleSave(save.dataset.save); return; }
    const un = e.target.closest('[data-uncompare]');
    if (un) { toggleCompare(un.dataset.uncompare); syncCompareChecks(); return; }
    if (e.target.closest('[data-close]')) { e.target.closest('dialog').close(); return; }
    if (e.target.closest('[data-share]')) {
      const url = location.href;
      (navigator.clipboard?.writeText(url) || Promise.reject()).then(() => toast('Link copied'), () => toast('Copy the address bar to share'));
      return;
    }
    const go = e.target.closest('[data-go]');
    if (go) {
      const [, sid] = go.dataset.go.split('__');
      toast(`Demo mode — this would open ${STORE_BY_ID[sid].name}`);
      return;
    }
    const dv = e.target.closest('[data-dver]');
    if (dv) { detailState.version = dv.dataset.dver; if (detailState.size && !BY_ID[$('#detail').dataset.id].offers.some(o => (detailState.version === 'all' || o.version === detailState.version) && o.sizes[detailState.size] > 0)) detailState.size = null; renderDetail(BY_ID[$('#detail').dataset.id]); return; }
    const ds = e.target.closest('[data-dsize]');
    if (ds) { detailState.size = detailState.size === ds.dataset.dsize ? null : ds.dataset.dsize; renderDetail(BY_ID[$('#detail').dataset.id]); return; }
  });

  $('#grid').addEventListener('change', e => {
    const c = e.target.closest('[data-compare]'); if (!c) return;
    if (!toggleCompare(c.dataset.compare)) c.checked = false;
    c.closest('.cmp').classList.toggle('is-on', c.checked);
  });

  $('#trayClear').addEventListener('click', () => { state.compare = []; renderTray(); syncCompareChecks(); });
  $('#trayCompare').addEventListener('click', () => { renderCompare(); $('#compare').showModal(); });
  $('#wishlistBtn').addEventListener('click', () => { renderWishlist(); $('#wishlist').showModal(); });

  // Close dialogs on backdrop click; keep URL tidy
  $$('dialog').forEach(d => {
    d.addEventListener('click', e => { if (e.target === d) d.close(); });
    d.addEventListener('close', () => { if (d.id === 'detail') writeURL(null); });
  });

  // Top bar shadow on scroll
  const bar = $('#topbar');
  addEventListener('scroll', () => bar.classList.toggle('is-scrolled', scrollY > 8), { passive: true });
}

function syncCompareChecks() {
  $$('[data-compare]').forEach(c => { const on = state.compare.includes(c.dataset.compare); c.checked = on; c.closest('.cmp').classList.toggle('is-on', on); });
}

/* ==========================================================================
   Boot
   ========================================================================== */
applyTheme();
const deepLink = readURL();
renderHero();
renderRail();
bind();
update();
renderTray();
renderWishCount();
if (deepLink && BY_ID[deepLink]) openDetail(deepLink);
