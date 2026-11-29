import {
  CATALOG, STORES, STORE_BY_ID, QUALITY, GENERIC_QUALITY, VERSION_INFO, SIZES, KIT_TYPES,
  LEAGUES, BRANDS, TEAMS_LIST, CURRENCIES, META, LOAD_ERROR, THUMBS_READY, ensureGallery,
} from './data.js';
import { jerseySVG, sparklineSVG } from './jersey-svg.js';

/* ==========================================================================
   Helpers
   ========================================================================== */
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const BY_ID = Object.fromEntries(CATALOG.map(j => [j.id, j]));
// Price slider tops out at ₹50,000 ("₹50,000+" = no upper limit); stored internally in USD
const PRICE_CEIL = 50000 / CURRENCIES.INR.rate;
const PAGE = 48;
const VERSION_ORDER = ['Player', 'Fan', 'Retro', 'Vintage', 'Unofficial'];

const store = {
  get(k, fallback) { try { const v = localStorage.getItem('jh:' + k); return v == null ? fallback : JSON.parse(v); } catch { return fallback; } },
  set(k, v) { try { localStorage.setItem('jh:' + k, JSON.stringify(v)); } catch { /* storage unavailable */ } },
};

/** Display name of the kit: the edition ("× Coldplay", "Messi Farewell") or Home/Away/Third… */
const kitName = j => j.edition || j.kit;

// Kit art adapter: real jerseys carry team colours [primary, secondary]
const artOf = j => ({ ...j, crest: j.team.split(/\s+/).map(w => w[0]).join('').slice(0, 4).toUpperCase(), retro: j.era === 'classic',
  colors: { p: j.colors[0], s: j.colors[1], t: j.colors[1], pattern: 'solid' } });

/** Ask the store's image CDN for the size we need (keeps photos sharp on high-DPI screens). */
function imgAt(url, w) {
  if (!url || url.startsWith('data:') || !/^https?:/.test(url)) return url;
  if (/cdn\.shopify|\/cdn\/shop\//.test(url)) return `${url.split('?')[0]}?width=${w}`;
  if (/images\.puma\.com/.test(url)) return url.replace(/w_\d+,h_\d+/, `w_${w},h_${w}`);
  return url;
}
function photoTag(url, alt, sizes, cls = '', eager = false) {
  const widths = [360, 540, 800, 1200, 1600];
  const srcset = url.startsWith('data:') || !/^https?:/.test(url) ? '' : `srcset="${widths.map(w => `${esc(imgAt(url, w))} ${w}w`).join(', ')}" sizes="${sizes}"`;
  return `<img class="photo ${cls}" src="${esc(imgAt(url, 800))}" ${srcset} alt="${esc(alt)}" ${eager ? '' : 'loading="lazy"'} decoding="async" referrerpolicy="no-referrer" />`;
}
const SIZES_CARD = '(max-width: 860px) 50vw, (max-width: 1400px) 25vw, 320px';
function media(j, cls = '', sizes = SIZES_CARD) {
  const svg = jerseySVG(artOf(j)).replace('<svg ', '<svg data-fallback ');
  if (!j.image) return svg + '<span class="nophoto">No official photo yet</span>';
  return photoTag(j.image, j.title, sizes, cls) + svg.replace('data-fallback', 'data-fallback hidden');
}

/* ---------- Photo gallery: store photos from different angles, then an iconic team photo ---------- */
const jerseyPhotos = j => (j.images?.length ? j.images : [j.image]).filter(Boolean);
function gallerySlides(j) {
  const slides = jerseyPhotos(j).slice(0, j.iconic?.src ? 4 : 5).map((src, i) => ({ src, kind: 'product', label: i === 0 ? 'Front' : `Photo ${i + 1}`, source: j.imageSources?.[i] }));
  if (j.iconic?.src) slides.push({ src: j.iconic.src, kind: 'iconic', label: 'Iconic moment' });
  return slides;
}
function galleryHTML(j) {
  const slides = gallerySlides(j);
  if (!slides.length) return `<div class="detail__stage">${media(j)}</div>`;
  const ic = j.iconic;
  return `<div class="gallery" data-gallery data-index="0" style="--c1:${j.colors[0]};--c2:${j.colors[1]}">
    <div class="gallery__stage">
      ${slides.map((sl, i) => `<figure class="gallery__slide gallery__slide--${sl.kind} ${i === 0 ? 'is-on' : ''}" data-slide="${i}" ${i ? 'aria-hidden="true"' : ''}>
        ${sl.kind === 'iconic'
          ? `<img class="gallery__iconic" src="${esc(sl.src)}" alt="${esc(ic.caption)}" loading="lazy" decoding="async" referrerpolicy="no-referrer" />
             <figcaption class="gallery__credit">
               <b>${esc(ic.caption)}</b>
               <span>Photo: ${esc(ic.artist)} · <a href="${esc(ic.licenseUrl || ic.source)}" target="_blank" rel="noopener">${esc(ic.license)}</a> · <a href="${esc(ic.source)}" target="_blank" rel="noopener">Wikimedia Commons</a></span>
             </figcaption>`
          : photoTag(sl.src, `${j.title}, ${sl.label.toLowerCase()}`, '(max-width: 860px) 92vw, 560px', '', i === 0) +
            (sl.source && !sl.source.official ? `<span class="gallery__src">Seller’s photo · ${esc(STORE_BY_ID[sl.source.storeId]?.name ?? '')}</span>` : '')}
      </figure>`).join('')}
      ${slides.length > 1 ? `<button class="gallery__nav gallery__nav--prev" data-gal="-1" aria-label="Previous photo"><svg class="i" viewBox="0 0 24 24"><path d="m15 6-6 6 6 6"/></svg></button>
      <button class="gallery__nav gallery__nav--next" data-gal="1" aria-label="Next photo"><svg class="i" viewBox="0 0 24 24"><path d="m9 6 6 6-6 6"/></svg></button>
      <span class="gallery__count" data-gal-count>1 / ${slides.length}</span>` : ''}
    </div>
    ${slides.length > 1 ? `<div class="gallery__thumbs" role="tablist" aria-label="Photos">
      ${slides.map((sl, i) => `<button class="gallery__thumb ${i === 0 ? 'is-on' : ''} ${sl.kind === 'iconic' ? 'gallery__thumb--iconic' : ''}" data-gal-go="${i}" role="tab" aria-selected="${i === 0}" aria-label="${esc(sl.label)}">
        ${sl.kind === 'iconic' ? `<img src="${esc(sl.src)}" alt="" loading="lazy" referrerpolicy="no-referrer" /><span>★</span>` : photoTag(sl.src, '', '64px')}
      </button>`).join('')}
    </div>` : ''}
  </div>`;
}
function galleryGo(root, to, relative = false) {
  const g = root.querySelector('[data-gallery]'); if (!g) return;
  const slides = g.querySelectorAll('[data-slide]'); const n = slides.length;
  let i = relative ? (+g.dataset.index + to + n) % n : to;
  g.dataset.index = i;
  slides.forEach((s, k) => { s.classList.toggle('is-on', k === i); s.setAttribute('aria-hidden', k !== i); });
  g.querySelectorAll('[data-gal-go]').forEach((t, k) => { t.classList.toggle('is-on', k === i); t.setAttribute('aria-selected', k === i); });
  const c = g.querySelector('[data-gal-count]'); if (c) c.textContent = `${i + 1} / ${n}`;
}
function bindGallery(root) {
  const g = root.querySelector('[data-gallery]'); if (!g) return;
  let x0 = null;
  g.addEventListener('pointerdown', e => { if (e.pointerType !== 'mouse') x0 = e.clientX; });
  g.addEventListener('pointerup', e => { if (x0 == null) return; const dx = e.clientX - x0; x0 = null; if (Math.abs(dx) > 40) galleryGo(root, dx < 0 ? 1 : -1, true); });
}

// Swap to drawn kit art when a store photo fails to load
document.addEventListener('error', e => {
  const img = e.target;
  if (img.tagName === 'IMG' && img.classList.contains('photo')) {
    img.nextElementSibling?.removeAttribute('hidden');
    img.remove();
  }
}, true);

/* ==========================================================================
   State
   ========================================================================== */
const DEFAULT_FILTERS = () => ({
  q: '', league: [], team: [], kit: [], version: [], brand: [], store: [], size: [], era: [], fit: [], seller: [],
  min: 0, max: PRICE_CEIL, inStock: true, onSale: false, newOnly: false, printed: false,
});

const state = {
  f: DEFAULT_FILTERS(),
  sort: 'stores',
  view: 'home',
  shown: PAGE,
  density: store.get('density', 'comfy'),
  currency: store.get('currency', /-IN$/i.test(navigator.language || '') ? 'INR' : 'USD'),
  theme: store.get('theme', null),
  wishlist: new Set(store.get('wishlist', []).filter(id => BY_ID[id])),
  compare: [],
  teamQuery: '',
  teamsExpanded: false,
};

/* ---------- URL <-> state ---------- */
const ARRAY_KEYS = ['league', 'team', 'kit', 'version', 'brand', 'store', 'size', 'era', 'fit', 'seller'];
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
  f.printed = p.get('printed') === '1';
  state.f = f;
  if (p.has('sort')) state.sort = p.get('sort');
  state.view = location.hash === '#browse' || [...p.keys()].some(k => k !== 'jersey') ? 'browse' : 'home';
  return p.get('jersey');
}
function writeURL(openId) {
  const p = new URLSearchParams();
  if (state.view === 'browse') {
    const f = state.f;
    if (f.q) p.set('q', f.q);
    for (const k of ARRAY_KEYS) if (f[k].length) p.set(k, f[k].join(','));
    if (f.min > 0) p.set('min', Math.round(f.min));
    if (f.max < PRICE_CEIL) p.set('max', Math.round(f.max));
    if (!f.inStock) p.set('stock', '0');
    if (f.onSale) p.set('sale', '1');
    if (f.newOnly) p.set('new', '1');
    if (f.printed) p.set('printed', '1');
    if (state.sort !== 'stores') p.set('sort', state.sort);
  }
  if (openId) p.set('jersey', openId);
  const qs = p.toString();
  const hash = state.view === 'browse' ? '#browse' : '';
  try { history.replaceState(null, '', (qs ? `?${qs}` : location.pathname) + hash); } catch { /* sandboxed */ }
}

/* ==========================================================================
   Money & dates
   ========================================================================== */
const fmtCache = {};
function fmt(amount, currency, { compact = false } = {}) {
  const c = CURRENCIES[currency] || { locale: 'en-US', digits: 2 };
  const key = currency + compact;
  fmtCache[key] ??= new Intl.NumberFormat(c.locale, {
    style: 'currency', currency, minimumFractionDigits: compact ? 0 : c.digits, maximumFractionDigits: compact ? 0 : c.digits,
  });
  return fmtCache[key].format(amount);
}
const money = (usd, opts) => fmt(usd * CURRENCIES[state.currency].rate, state.currency, opts);
const toLocal = usd => usd * CURRENCIES[state.currency].rate;
const toUSD = local => local / CURRENCIES[state.currency].rate;
const local = o => (o.currency === state.currency ? '' : `${fmt(o.priceLocal, o.currency)} at store`);
const dateFmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const updatedText = () => (META.generatedAt ? `Prices updated ${dateFmt.format(new Date(META.generatedAt))}.` : '');

/* ==========================================================================
   Filtering
   ========================================================================== */
const isLicensed = o => o.licensed !== false;
function offerMatches(o, f, ignore) {
  if (ignore !== 'seller' && f.seller.length && !f.seller.includes(isLicensed(o) ? 'licensed' : 'unofficial')) return false;
  if (ignore !== 'version' && f.version.length && !f.version.includes(o.version)) return false;
  if (ignore !== 'store' && f.store.length && !f.store.includes(o.storeId)) return false;
  if (ignore !== 'size' && f.size.length && !f.size.some(s => o.sizes[s] && o.inStock)) return false;
  if (ignore !== 'price' && (o.price < f.min || (f.max < PRICE_CEIL && o.price > f.max))) return false;
  if (f.inStock && !o.inStock) return false;
  if (f.onSale && !o.onSale) return false;
  if (f.newOnly && o.condition === 'Pre-owned') return false;
  if (f.printed && !o.printing) return false;
  return true;
}

const HAY = new Map(CATALOG.map(j => [j.id,
  `${j.team} ${j.league} ${j.brand} ${j.kit} ${j.edition || ''} ${j.season} ${j.fit === 'Women' ? 'women womens' : ''} ${j.era === 'classic' ? 'retro classic vintage' : 'current'} ${j.national ? 'national' : 'club'} ${j.offers.map(o => `${o.printing || ''} ${o.title}`).join(' ')}`
    .toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')]));
function textMatch(j, q) {
  if (!q) return true;
  const hay = HAY.get(j.id);
  return q.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').split(/\s+/).filter(Boolean).every(t => hay.includes(t));
}

function matchJersey(j, f, ignore) {
  if (!textMatch(j, f.q)) return [];
  if (ignore !== 'league' && f.league.length && !f.league.includes(j.league)) return [];
  if (ignore !== 'team' && f.team.length && !f.team.includes(j.team)) return [];
  if (ignore !== 'kit' && f.kit.length && !f.kit.includes(j.kit)) return [];
  if (ignore !== 'brand' && f.brand.length && !f.brand.includes(j.brand)) return [];
  if (ignore !== 'era' && f.era.length && !f.era.includes(j.era)) return [];
  if (ignore !== 'fit' && f.fit.length && !f.fit.includes(j.fit)) return [];
  return j.offers.filter(o => offerMatches(o, f, ignore));
}

/** Saving of the cheapest listing vs. the dearest listing (or RRP) of the same version & condition. */
function likeForLikeSaving(offers) {
  const cheapest = offers.reduce((a, b) => (b.price < a.price ? b : a));
  const peers = offers.filter(o => o.version === cheapest.version && o.condition === cheapest.condition);
  const top = Math.max(cheapest.rrp, ...peers.map(o => o.price));
  return top > 0 ? 1 - cheapest.price / top : 0;
}

/** Card/summary figures. Licensed listings lead; unofficial copies are summarised separately. */
function summarise(j, offers) {
  const lic = offers.filter(isLicensed), copies = offers.filter(o => !isLicensed(o));
  const main = lic.length ? lic : copies;
  const live = main.filter(o => o.inStock);
  const pool = live.length ? live : main;
  const best = pool.reduce((a, b) => (b.price < a.price ? b : a));
  const liveCopies = copies.filter(o => o.inStock);
  return {
    j, offers, best,
    licensed: lic.length > 0,
    minPrice: best.price, maxPrice: Math.max(...pool.map(o => o.price)),
    copyMin: lic.length && liveCopies.length ? Math.min(...liveCopies.map(o => o.price)) : null,
    saving: likeForLikeSaving(pool),
    stores: new Set(offers.map(o => o.storeId)).size,
  };
}

function computeResults() {
  const out = [];
  for (const j of CATALOG) {
    const offers = matchJersey(j, state.f);
    if (offers.length) out.push(summarise(j, offers));
  }
  const bs = r => r.j.bestSeller?.score ?? 0;
  const sorters = {
    'relevance': (a, b) => bs(b) - bs(a) || b.stores - a.stores || (b.j.era === 'current') - (a.j.era === 'current') || a.minPrice - b.minPrice,
    'stores': (a, b) => b.stores - a.stores || a.minPrice - b.minPrice,
    'price-asc': (a, b) => a.minPrice - b.minPrice,
    'price-desc': (a, b) => b.minPrice - a.minPrice,
    'saving': (a, b) => b.saving - a.saving,
    'newest': (a, b) => b.j.seasonStart - a.j.seasonStart || b.stores - a.stores,
  };
  return out.sort(sorters[state.sort] || sorters.relevance);
}

function facetCount(key, value) {
  const f = { ...state.f, [key]: [value] };
  let n = 0;
  for (const j of CATALOG) if (matchJersey(j, f).length) n++;
  return n;
}

/* ==========================================================================
   Rendering — filters
   ========================================================================== */
const FILTER_GROUPS = [
  { key: 'seller', title: 'Seller', options: () => [
    { v: 'licensed', label: '✓ Licensed sellers', hint: 'Official stores, authorised retailers and genuine vintage' },
    { v: 'unofficial', label: 'Unofficial copies', hint: 'Unlicensed replicas. Not made or approved by the club or kit brand' },
  ] },
  { key: 'era', title: 'Era', inline: true, options: () => [{ v: 'current', label: 'Current' }, { v: 'classic', label: 'Classic' }] },
  { key: 'league', title: 'League', options: () => LEAGUES.map(v => ({ v, label: v })) },
  { key: 'team', title: 'Club / Nation', options: () => TEAMS_LIST.map(v => ({ v, label: v })), searchable: true },
  { key: 'kit', title: 'Kit', inline: true, options: () => KIT_TYPES.map(v => ({ v, label: v })) },
  { key: 'version', title: 'Version & quality', options: () => VERSION_ORDER.map(v => ({ v, label: VERSION_INFO[v].label, hint: VERSION_INFO[v].blurb })) },
  { key: 'fit', title: 'Fit', inline: true, options: () => [{ v: 'Men', label: 'Men’s / unisex' }, { v: 'Women', label: 'Women’s' }] },
  { key: 'brand', title: 'Brand', inline: true, options: () => BRANDS.slice(0, 16).map(v => ({ v, label: v })) },
  { key: 'store', title: 'Store', options: () => [...STORES].sort((a, b) => (b.licensed !== false) - (a.licensed !== false)).map(s => ({ v: s.id, label: `${s.licensed === false ? '' : '✓ '}${s.name}`, hint: `${s.type} · ${s.country}` })) },
];
const OPEN_DEFAULT = { seller: true, era: true, league: true, version: true, size: true, price: true, kit: true };

function renderFilters() {
  const body = $('#filterBody');
  const f = state.f;
  const openState = store.get('openGroups2', OPEN_DEFAULT);

  const group = (key, title, inner, count = 0) => `
    <details class="fgroup" data-group="${key}" ${openState[key] ? 'open' : ''}>
      <summary><span>${title}</span>${count ? `<span class="fgroup__count">${count}</span>` : ''}<svg class="i chev" viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></svg></summary>
      <div class="fgroup__body">${inner}</div>
    </details>`;

  let html = `<div class="toggles">
    ${toggle('inStock', 'In stock only', f.inStock)}
    ${toggle('onSale', 'On sale', f.onSale)}
    ${toggle('newOnly', 'Hide pre-owned', f.newOnly)}
    ${toggle('printed', 'With player name & number', f.printed)}
  </div>`;

  html += group('size', 'Your size', `<div class="sizes">${SIZES.map(s => {
    const n = facetCount('size', s);
    const on = f.size.includes(s);
    return `<button class="size ${on ? 'is-on' : ''}" data-size="${s}" ${n || on ? '' : 'disabled'} aria-pressed="${on}">${s}</button>`;
  }).join('')}</div><p class="fhint">Listings without your size in stock are hidden.</p>`, f.size.length);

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
    let head = '', tail = '';
    if (g.searchable) {
      const tq = state.teamQuery.toLowerCase();
      if (tq) opts = opts.filter(o => o.label.toLowerCase().includes(tq));
      const sel = opts.filter(o => f[g.key].includes(o.v));
      const rest = opts.filter(o => !f[g.key].includes(o.v));
      const limit = state.teamsExpanded || tq ? 60 : 8;
      head = `<input class="fsearch" id="teamSearch" type="search" placeholder="Find a team…" value="${esc(state.teamQuery)}" />`;
      const all = [...sel, ...rest];
      if (all.length > limit) tail = state.teamsExpanded || tq ? `<p class="fhint">Type to narrow ${all.length} teams.</p>` : `<button class="link-btn" id="teamsMore">Show more teams</button>`;
      opts = all.slice(0, limit);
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
    html += group(g.key, g.title, head + list + tail, f[g.key].length);
  }

  const hadFocus = document.activeElement?.id;
  const caret = document.activeElement?.selectionStart;
  body.innerHTML = html;
  if (hadFocus === 'teamSearch') { const el = $('#teamSearch'); el.focus(); el.setSelectionRange(caret, caret); }
}

function toggle(key, label, on) {
  return `<label class="switch"><input type="checkbox" data-toggle="${key}" ${on ? 'checked' : ''} /><span class="switch__ui" aria-hidden="true"></span><span>${label}</span></label>`;
}

/* ==========================================================================
   Rendering — cards
   ========================================================================== */
function sizeStrip(offers) {
  if (offers.every(o => !Object.keys(o.sizes).length)) return '<span class="sz sz--note">Sizes on store page</span>';
  return SIZES.slice(0, 7).map(s => {
    const any = offers.some(o => o.inStock && o.sizes[s]);
    return `<span class="sz ${any ? '' : 'is-out'}" title="${s}: ${any ? 'in stock' : 'not available'}">${s}</span>`;
  }).join('');
}
const versionsOf = offers => [...new Set(offers.map(o => o.version))].sort((a, b) => VERSION_ORDER.indexOf(a) - VERSION_ORDER.indexOf(b));
const bestRankLabel = j => j.bestSeller ? j.bestSeller.lists.slice().sort((a, b) => a.rank - b.rank).slice(0, 3).map(l => `#${l.rank} ${l.kind === 'sales' ? 'in sales' : 'best-seller'} at ${STORE_BY_ID[l.storeId]?.name}`).join(' · ') : '';

function cardHTML(r, i) {
  const { j, offers, best, minPrice, maxPrice, saving, stores, licensed, copyMin } = r;
  const storeIds = [...new Set(offers.map(o => o.storeId))];
  const saved = state.wishlist.has(j.id);
  const comparing = state.compare.includes(j.id);
  const badges = [];
  if (licensed) badges.push(`<span class="tag tag--licensed">✓ Licensed</span>`);
  else badges.push(`<span class="tag tag--unofficial">Unofficial only</span>`);
  if (j.bestSeller) badges.push(`<span class="tag tag--gold">Best seller</span>`);
  if (saving >= 0.15) badges.push(`<span class="tag tag--deal">−${Math.round(saving * 100)}%</span>`);
  if (j.fit === 'Women') badges.push(`<span class="tag">Women’s</span>`);

  return `<article class="card ${licensed ? 'card--licensed' : 'card--unofficial'}" style="--c1:${j.colors[0]};--c2:${j.colors[1]};--i:${i % PAGE}" data-id="${j.id}">
    <button class="card__media ${j.image ? 'has-photo' : ''}" data-open="${j.id}" aria-label="View ${esc(j.title)}: compare ${stores} store${stores > 1 ? 's' : ''}">
      ${media(j)}
      <span class="card__badges">${badges.join('')}</span>
      <span class="card__versions">${versionsOf(offers).map(v => `<span class="vchip vchip--${v.toLowerCase()}">${VERSION_INFO[v].short}</span>`).join('')}</span>
    </button>
    <button class="heart ${saved ? 'is-on' : ''}" data-save="${j.id}" aria-pressed="${saved}" aria-label="${saved ? 'Remove from' : 'Save to'} wishlist">
      <svg class="i" viewBox="0 0 24 24"><path d="M12 20s-7-4.4-9.2-9A5 5 0 0 1 12 6a5 5 0 0 1 9.2 5c-2.2 4.6-9.2 9-9.2 9z"/></svg>
    </button>
    <div class="card__body">
      <p class="card__meta">${esc(j.league)}${j.brand !== 'Other' ? ` <span>·</span> ${esc(j.brand)}` : ''}</p>
      <h3 class="card__title"><button data-open="${j.id}">${esc(j.team)}</button></h3>
      <p class="card__kit">${esc(kitName(j))} <span>${esc(j.season)}${j.fit === 'Women' ? ' · Women’s' : ''}</span></p>
      <div class="card__price">
        <span class="from">${offers.length > 1 ? 'from' : ''}</span>
        <b>${money(minPrice)}</b>
        ${maxPrice > minPrice + 0.5 ? `<span class="upto">– ${money(maxPrice, { compact: true })}</span>` : ''}
      </div>
      <p class="card__best">${best.inStock ? (licensed ? 'Cheapest licensed at' : 'Cheapest at') : 'Sold out at'} <b>${esc(STORE_BY_ID[best.storeId]?.name)}</b>${best.condition !== 'New' ? ` · ${esc(best.condition)}` : ''}</p>
      ${copyMin != null ? `<p class="card__copies">Unofficial copies from ${money(copyMin, { compact: true })}</p>` : ''}
      <div class="card__foot">
        <span class="stores" title="${esc(storeIds.map(id => STORE_BY_ID[id]?.name).join(', '))}">
          ${storeIds.slice(0, 4).map(id => `<i style="--t:${STORE_BY_ID[id]?.tone}">${esc(STORE_BY_ID[id]?.name[0])}</i>`).join('')}
          <em>${stores} store${stores > 1 ? 's' : ''}</em>
        </span>
        <label class="cmp ${comparing ? 'is-on' : ''}">
          <input type="checkbox" data-compare="${j.id}" ${comparing ? 'checked' : ''} /> Compare
        </label>
      </div>
      <div class="card__sizes" aria-label="Sizes in stock">${sizeStrip(offers)}</div>
    </div>
  </article>`;
}

let lastResults = [];
function renderGrid({ keepPage = false } = {}) {
  if (!keepPage) state.shown = PAGE;
  const results = computeResults();
  lastResults = results;
  const grid = $('#grid');
  grid.className = `grid grid--${state.density}`;
  grid.innerHTML = results.slice(0, state.shown).map(cardHTML).join('');
  $('#more').hidden = results.length <= state.shown;
  $('#moreBtn').textContent = `Show more (${(results.length - state.shown).toLocaleString()} left)`;
  $('#empty').hidden = results.length > 0;
  $('#resultCount').textContent = results.length.toLocaleString();
  $('#applyCount').textContent = results.length.toLocaleString();
  const listings = results.reduce((n, r) => n + r.offers.length, 0);
  $('#resultSub').textContent = results.length ? `· ${listings.toLocaleString()} listings across ${new Set(results.flatMap(r => r.offers.map(o => o.storeId))).size} stores` : '';
}
function appendPage() {
  const from = state.shown;
  state.shown += PAGE;
  $('#grid').insertAdjacentHTML('beforeend', lastResults.slice(from, state.shown).map(cardHTML).join(''));
  $('#more').hidden = lastResults.length <= state.shown;
  $('#moreBtn').textContent = `Show more (${(lastResults.length - state.shown).toLocaleString()} left)`;
}

function renderChips() {
  const f = state.f, chips = [];
  const add = (label, action) => chips.push(`<button class="chip" data-chip="${esc(action)}">${esc(label)}<svg class="i" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button>`);
  if (f.q) add(`“${f.q}”`, 'q');
  const labelFor = (k, v) => k === 'seller' ? (v === 'licensed' ? 'Licensed sellers' : 'Unofficial copies') : k === 'store' ? STORE_BY_ID[v]?.name : k === 'version' ? VERSION_INFO[v]?.short : k === 'size' ? `Size ${v}`
    : k === 'era' ? (v === 'current' ? 'Current' : 'Classic') : k === 'fit' ? (v === 'Women' ? 'Women’s' : 'Men’s') : v;
  for (const k of ARRAY_KEYS) for (const v of f[k]) add(labelFor(k, v), `${k}:${v}`);
  if (f.min > 0 || f.max < PRICE_CEIL) add(`${money(f.min, { compact: true })} – ${money(f.max, { compact: true })}`, 'price');
  if (f.onSale) add('On sale', 'onSale');
  if (f.newOnly) add('No pre-owned', 'newOnly');
  if (f.printed) add('With name & number', 'printed');
  if (!f.inStock) add('Incl. sold out', 'inStock');
  $('#activeChips').innerHTML = chips.join('');
  const dot = $('#filterCount');
  dot.hidden = !chips.length; dot.textContent = chips.length;
  $$('#leagueRail .rail__item').forEach(b => {
    const v = b.dataset.league;
    const classic = f.era.length === 1 && f.era[0] === 'classic';
    const inIds = STORES.filter(s => s.country === 'IN').map(s => s.id);
    const india = f.store.length > 0 && f.store.every(id => inIds.includes(id));
    if (b.dataset.quick === 'classic') b.classList.toggle('is-on', classic && !f.league.length);
    else if (b.dataset.quick === 'india') b.classList.toggle('is-on', india && !f.league.length);
    else b.classList.toggle('is-on', v === '' ? !f.league.length && !classic && !f.store.length : f.league.length === 1 && f.league[0] === v);
  });
}

function update({ filters = true } = {}) {
  if (state.view !== 'browse') return;
  if (filters) renderFilters();
  renderGrid();
  renderChips();
  writeURL($('#detail').open ? $('#detail').dataset.id : null);
}

/* ==========================================================================
   Views
   ========================================================================== */
function setView(view, { scroll = true } = {}) {
  state.view = view;
  document.body.dataset.view = view;
  if (view === 'browse') { renderFilters(); renderGrid(); renderChips(); }
  writeURL($('#detail').open ? $('#detail').dataset.id : null);
  if (scroll) scrollTo({ top: 0, behavior: 'instant' in window ? 'instant' : 'auto' });
}

function topSellers() {
  const ranked = CATALOG.filter(j => j.bestSeller).sort((a, b) => b.bestSeller.score - a.bestSeller.score || b.storeCount - a.storeCount);
  const pick = ranked.slice(0, 3);
  if (pick.length < 3) {
    const more = CATALOG.filter(j => !pick.includes(j) && j.inStock).sort((a, b) => b.storeCount - a.storeCount || b.offers.length - a.offers.length);
    pick.push(...more.slice(0, 3 - pick.length));
  }
  return pick;
}

function renderHome() {
  const listings = CATALOG.reduce((n, j) => n + j.offers.length, 0);
  $('#statJerseys').textContent = CATALOG.length.toLocaleString();
  $('#statOffers').textContent = listings.toLocaleString();
  $('#statMulti').textContent = CATALOG.filter(j => j.storeCount > 1).length.toLocaleString();
  $('#heroStores').textContent = STORES.length;
  $('#heroCount').textContent = CATALOG.length.toLocaleString();
  $('#heroUpdated').textContent = updatedText();
  $('#footUpdated').textContent = updatedText();
  $('#footStores').innerHTML = STORES.map(s => `<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.name)}</a>`).join(', ');

  const top = topSellers();
  const sources = [...new Set(top.flatMap(j => j.bestSeller?.lists.map(l => STORE_BY_ID[l.storeId]?.name) ?? []))];
  const nameOf = id => STORE_BY_ID[id]?.name ?? id;
  const salesShops = [...new Set(META.bestSellerSources.filter(x => x.kind === 'sales').map(x => nameOf(x.storeId)))];
  const listShops = [...new Set(META.bestSellerSources.filter(x => x.kind !== 'sales').map(x => nameOf(x.storeId)))];
  const join = a => a.length > 1 ? `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}` : a[0];
  $('#top3Note').textContent = salesShops.length || listShops.length
    ? `Ranked by real sales: the order ${join(salesShops)} rank products by recorded sales${listShops.length ? `, plus the best-seller lists published by ${join(listShops)}` : ''}. Sales rankings are all-time, so long-running favourites can rank high.`
    : 'No store shared a sales ranking today, so these are the jerseys stocked by the most stores.';

  $('#top3').innerHTML = top.map((j, i) => {
    const r = summarise(j, j.offers);
    return `<li class="podium" style="--c1:${j.colors[0]};--c2:${j.colors[1]}">
      <button class="podium__media ${j.image ? 'has-photo' : ''}" data-open="${j.id}" aria-label="View ${esc(j.title)}">
        <span class="podium__rank" aria-hidden="true">${i + 1}</span>
        ${media(j, '', '(max-width: 860px) 42vw, 30vw')}
      </button>
      <div class="podium__body">
        <p class="card__meta">${esc(j.league)}${j.brand !== 'Other' ? ` <span>·</span> ${esc(j.brand)}` : ''}</p>
        <h3 class="podium__title"><button data-open="${j.id}">${esc(j.team)}</button></h3>
        <p class="card__kit">${esc(kitName(j))} <span>${esc(j.season)}</span></p>
        <p class="podium__rankline">${esc(bestRankLabel(j)) || `Stocked by ${j.storeCount} stores`}</p>
        <div class="podium__foot">
          <div class="card__price"><span class="from">${j.offers.length > 1 ? 'from' : ''}</span><b>${money(r.minPrice)}</b></div>
          <button class="btn btn--ghost" data-open="${j.id}">Compare ${j.offers.length} listing${j.offers.length > 1 ? 's' : ''}</button>
        </div>
      </div>
    </li>`;
  }).join('');

  const counts = Object.fromEntries(LEAGUES.map(l => [l, CATALOG.filter(j => j.league === l).length]));
  const railItems = LEAGUES.map(l => `<button class="rail__item" data-league="${esc(l)}">${esc(l)} <span>${counts[l]}</span></button>`).join('') +
    `<button class="rail__item rail__item--alt" data-quick="classic">Classics <span>${CATALOG.filter(j => j.era === 'classic').length}</span></button>`;
  const inStores = STORES.filter(s => s.country === 'IN').map(s => s.id);
  const inCount = CATALOG.filter(j => j.offers.some(o => inStores.includes(o.storeId))).length;
  const indiaItem = inCount ? `<button class="rail__item rail__item--india" data-quick="india">🇮🇳 Sold in India <span>${inCount}</span></button>` : '';
  $('#homeRail').innerHTML = indiaItem + railItems;
  $('#leagueRail').innerHTML = `<button class="rail__item" data-league="">All <span>${CATALOG.length}</span></button>` + indiaItem + railItems;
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
    detailState.version = state.view === 'browse' && state.f.version.length === 1 ? state.f.version[0] : 'all';
    detailState.size = state.view === 'browse' && state.f.size.length === 1 ? state.f.size[0] : null;
  }
  renderDetail(j);
  if (!dlg.open) dlg.showModal();
  dlg.scrollTop = 0;
  dlg.querySelector('.sheet__inner')?.scrollIntoView({ block: 'start' });
  const before = (j.images?.length ?? 0) + (j.iconic?.src ? 1 : 0);
  ensureGallery(id).then(() => { if ((j.images?.length ?? 0) + (j.iconic?.src ? 1 : 0) !== before && dlg.open && dlg.dataset.id === id) renderDetail(j, { rebuild: true }); });
  writeURL(id);
}

function renderDetail(j, { rebuild = false } = {}) {
  const dlg = $('#detail');
  const oldVisual = dlg.querySelector('.detail__visual');
  const keep = !rebuild && oldVisual && dlg.dataset.rendered === j.id;
  renderDetailHTML(j);
  if (keep) {
    // keep the live 3D model; only refresh the price history under it
    const fresh = dlg.querySelector('.detail__visual');
    oldVisual.querySelector('.history')?.replaceWith(fresh.querySelector('.history'));
    fresh.replaceWith(oldVisual);
  } else bindGallery(dlg);
  dlg.dataset.rendered = j.id;
}
function renderDetailHTML(j) {
  const dlg = $('#detail');
  const versions = versionsOf(j.offers);
  let offers = j.offers.filter(o => detailState.version === 'all' || o.version === detailState.version);
  if (detailState.size) offers = offers.filter(o => o.sizes[detailState.size] && o.inStock);
  offers = offers.slice().sort((a, b) => (b.inStock - a.inStock) || a.price - b.price);
  const licOffers = offers.filter(isLicensed), copyOffers = offers.filter(o => !isLicensed(o));
  // headline price comes from licensed sellers; copies only when nothing licensed is listed
  const best = licOffers.find(o => o.inStock) ?? copyOffers.find(o => o.inStock);
  const bestIsCopy = best && !isLicensed(best);
  const priciest = offers.filter(o => o.inStock && best && o.version === best.version).reduce((m, o) => Math.max(m, o.price), 0);
  const saved = state.wishlist.has(j.id);
  const hist = (j.history || []).map(([, v]) => v);
  const since = j.history?.[0]?.[0];

  dlg.innerHTML = `
  <div class="sheet__inner detail" style="--c1:${j.colors[0]};--c2:${j.colors[1]}">
    <header class="sheet__bar">
      <p class="crumbs">${esc(j.league)} <span>/</span> ${esc(j.team)} <span>/</span> ${esc(kitName(j))} ${esc(j.season)}</p>
      <div class="sheet__bar-actions">
        <button class="icon-btn" data-share aria-label="Copy link"><svg class="i" viewBox="0 0 24 24"><path d="M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1"/><path d="M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1"/></svg></button>
        <button class="icon-btn ${saved ? 'is-on' : ''}" data-save="${j.id}" aria-pressed="${saved}" aria-label="Save"><svg class="i" viewBox="0 0 24 24"><path d="M12 20s-7-4.4-9.2-9A5 5 0 0 1 12 6a5 5 0 0 1 9.2 5c-2.2 4.6-9.2 9-9.2 9z"/></svg></button>
        <button class="icon-btn" data-close aria-label="Close"><svg class="i" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button>
      </div>
    </header>

    <div class="detail__grid">
      <div class="detail__visual">
        ${galleryHTML(j)}
        <div class="history">
          <div class="history__head">
            <span>Lowest listed price</span>
            <b>${hist.length > 1 ? (j.minPrice <= Math.min(...hist) + 0.01 ? 'At its lowest' : `Low was ${money(Math.min(...hist))}`) : money(j.minPrice)}</b>
          </div>
          ${hist.length > 1 ? sparklineSVG(hist) : `<p class="history__empty">Price tracking started ${since ? new Date(since).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : 'today'}. The chart fills in as prices are re-checked each day.</p>`}
          ${hist.length > 1 ? `<div class="history__axis"><span>${esc(since)}</span><span>Today</span></div>` : ''}
        </div>
        ${j.bestSeller ? `<p class="detail__rank"><span class="tag tag--gold">Best seller</span> ${esc(bestRankLabel(j))}</p>` : ''}
      </div>

      <div class="detail__info">
        <p class="eyebrow">${j.brand !== 'Other' ? `${esc(j.brand)} · ` : ''}${esc(j.season)}${j.fit === 'Women' ? ' · Women’s' : ''}</p>
        <h2 id="detailTitle" class="detail__title">${esc(j.team)} <em>${esc(kitName(j))}</em></h2>

        ${best ? `<div class="bestbox">
          <div>
            <p class="bestbox__label">${bestIsCopy ? 'Lowest price · unofficial copy' : 'Lowest licensed price'}${detailState.size ? ` in ${detailState.size}` : ''}${detailState.version !== 'all' ? ` · ${VERSION_INFO[detailState.version].short}` : ''}</p>
            <p class="bestbox__price">${money(best.price)} ${best.rrp > best.price + 0.5 ? `<s>${money(best.rrp)}</s>` : ''}</p>
            <p class="bestbox__meta"><b>${esc(STORE_BY_ID[best.storeId]?.name)}</b> · ${VERSION_INFO[best.version].short}${best.condition !== 'New' ? ` · ${esc(best.condition)}` : ''}${local(best) ? ` · ${local(best)}` : ''}</p>
          </div>
          <a class="btn btn--primary btn--lg" href="${esc(best.url)}" target="_blank" rel="noopener">Go to store <svg class="i" viewBox="0 0 24 24"><path d="M7 17 17 7M8 7h9v9"/></svg></a>
        </div>
        ${priciest - best.price > 1 ? `<p class="savenote">Up to <b>${money(priciest - best.price)}</b> cheaper than other listings of the same version.</p>` : ''}` :
        `<div class="bestbox bestbox--none"><p>Nothing in stock${detailState.size ? ` in size ${detailState.size}` : ''} for this version right now.</p></div>`}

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
              ${SIZES.slice(0, 7).map(s => {
                const any = j.offers.some(o => (detailState.version === 'all' || o.version === detailState.version) && o.inStock && o.sizes[s]);
                return `<button class="size ${detailState.size === s ? 'is-on' : ''}" data-dsize="${s}" ${any || detailState.size === s ? '' : 'disabled'}>${s}</button>`;
              }).join('')}
            </div>
          </div>
        </div>

        <h3 class="sub">Where to buy <span>${offers.length} listing${offers.length === 1 ? '' : 's'}</span></h3>
        ${!offers.length ? '<p class="fhint">Nothing matches. Try another size or version.</p>' : ''}
        ${licOffers.length ? `<section class="offers-group offers-group--licensed">
          <h4 class="offers-group__title"><span class="lic-seal" aria-hidden="true">✓</span> Licensed sellers <small>Official stores, authorised retailers and genuine vintage</small></h4>
          <ol class="offers">${licOffers.map((o, idx) => offerRow(o, idx === 0 && o.inStock && offers.length > 1, detailState.size)).join('')}</ol>
        </section>` : ''}
        ${copyOffers.length ? `<section class="offers-group offers-group--unofficial">
          <h4 class="offers-group__title">Unofficial copies <small>Not made or licensed by the club or kit brand. Quality, fit and materials vary.</small></h4>
          <ol class="offers">${copyOffers.map((o, idx) => offerRow(o, !licOffers.length && idx === 0 && o.inStock && offers.length > 1, detailState.size)).join('')}</ol>
        </section>` : ''}

        <h3 class="sub">What you’re buying <span>typical build by version</span></h3>
        <div class="quality">
          ${versions.map(v => {
            const q = QUALITY[j.brand]?.[v] || GENERIC_QUALITY[v];
            const ps = j.offers.filter(o => o.version === v && o.inStock).map(o => o.price);
            return `<div class="qcard">
              <div class="qcard__head"><span class="vchip vchip--${v.toLowerCase()}">${VERSION_INFO[v].short}</span><span class="muted">${ps.length ? `from ${money(Math.min(...ps))}` : 'sold out'}</span></div>
              <p class="qcard__blurb">${VERSION_INFO[v].blurb}</p>
              <dl>
                <div><dt>Fabric</dt><dd>${esc(q.tech)}</dd></div>
                <div><dt>Fit</dt><dd>${esc(q.fit)}</dd></div>
                <div><dt>Crest</dt><dd>${esc(q.crest)}</dd></div>
                <div><dt>Weight</dt><dd>${esc(q.weight)}</dd></div>
              </dl>
            </div>`;
          }).join('')}
        </div>
        ${versions.includes('Player') && versions.includes('Fan') ? `<p class="fhint">Tip: player versions usually run about one size small.</p>` : ''}
        ${versions.includes('Vintage') ? `<p class="fhint">Vintage shirts are one-offs: each listing is a single shirt in the size shown. Check photos and the condition notes on the store’s page.</p>` : ''}
      </div>
    </div>

    ${similarHTML(j)}
  </div>`;
}

function offerRow(o, isBest, size) {
  const s = STORE_BY_ID[o.storeId] || { name: o.storeId, tone: '#999', type: '' };
  const sizes = !Object.keys(o.sizes).length ? '' : SIZES.slice(0, 7).filter(z => z in o.sizes)
    .map(z => `<span class="sz ${o.sizes[z] && o.inStock ? '' : 'is-out'} ${size === z ? 'is-sel' : ''}">${z}</span>`).join('');
  const lic = isLicensed(o);
  return `<li class="offer ${lic ? 'offer--licensed' : 'offer--unofficial'} ${isBest ? 'is-best' : ''} ${o.inStock ? '' : 'is-oos'}">
    <div class="offer__store">
      <i class="avatar" style="--t:${s.tone}">${esc(s.name[0])}</i>
      <div>
        <p class="offer__name">${esc(s.name)}</p>
        <p class="offer__meta">${lic ? '<span class="lic-badge" title="Licensed seller">✓ Licensed</span>' : '<span class="unof-badge">Unofficial</span>'} ${esc(s.type)} · ${esc(s.country)}</p>
      </div>
    </div>
    <div class="offer__what">
      <span class="vchip vchip--${o.version.toLowerCase()}">${VERSION_INFO[o.version].short}</span>
      ${o.style ? `<span class="tag tag--muted">${esc(o.style)}</span>` : ''}
      ${o.condition !== 'New' ? `<span class="tag tag--muted">${esc(o.condition)}</span>` : ''}
      ${o.printing ? `<span class="tag tag--muted">${esc(o.printing)}</span>` : ''}
      ${o.onSale ? '<span class="tag tag--deal">Sale</span>' : ''}
    </div>
    <div class="offer__sizes">${sizes || '<span class="muted">Size on store page</span>'}</div>
    <div class="offer__ship">
      <p class="offer__title" title="${esc(o.title)}">${esc(o.title)}</p>
      <p class="muted">${o.inStock ? 'In stock' : 'Sold out'}${o.checked ? ` · price checked ${esc(o.checked)}` : ''}</p>
    </div>
    <div class="offer__price">
      ${isBest ? '<span class="tag tag--gold">Lowest</span>' : ''}
      <p class="offer__total">${money(o.price)}</p>
      <p class="muted">${local(o) || 'store price'}${o.rrp > o.price + 0.5 ? ` · <s>${money(o.rrp)}</s>` : ''}</p>
    </div>
    <a class="btn ${isBest && lic ? 'btn--primary' : 'btn--ghost'} offer__go" href="${esc(o.url)}" target="_blank" rel="noopener" aria-label="View at ${esc(s.name)} (opens the store)">View <svg class="i" viewBox="0 0 24 24"><path d="M7 17 17 7M8 7h9v9"/></svg></a>
  </li>`;
}

function similarHTML(j) {
  const sim = CATALOG.filter(x => x.id !== j.id && x.inStock && (x.team === j.team || (x.league === j.league && x.kit === j.kit && x.era === j.era)))
    .sort((a, b) => (b.team === j.team) - (a.team === j.team) || (b.bestSeller?.score ?? 0) - (a.bestSeller?.score ?? 0) || b.storeCount - a.storeCount).slice(0, 6);
  if (!sim.length) return '';
  return `<section class="similar"><h3 class="sub">You might also like</h3><div class="similar__row">
    ${sim.map(x => `<button class="mini" data-open="${x.id}" style="--c1:${x.colors[0]}">
      <span class="mini__art ${x.image ? 'has-photo' : ''}">${media(x)}</span>
      <span class="mini__t">${esc(x.team)}</span>
      <span class="mini__s">${esc(kitName(x))} ${esc(x.season)} · from ${money(x.minPrice, { compact: true })}</span>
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
    return `<div class="tray__item"><span class="tray__art ${j.image ? 'has-photo' : ''}">${media(j)}</span><span><b>${esc(j.team)}</b><small>${esc(kitName(j))} ${esc(j.season)}</small></span><button class="icon-btn icon-btn--sm" data-uncompare="${id}" aria-label="Remove ${esc(j.title)}"><svg class="i" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>`;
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
  const live = j => j.offers.filter(o => o.inStock);
  const rows = [
    ['Lowest price', j => money(j.minPrice), j => j.minPrice, 'min'],
    ['Highest price', j => money(j.maxPrice), j => j.maxPrice],
    ['Stores', j => j.storeCount, j => j.storeCount, 'max'],
    ['Listings in stock', j => live(j).length, j => live(j).length, 'max'],
    ['Versions', j => versionsOf(j.offers).map(v => VERSION_INFO[v].short).join(', ')],
    ['Sizes in stock', j => SIZES.filter(s => live(j).some(o => o.sizes[s])).join(' · ') || '—'],
    ['Brand', j => esc(j.brand)],
    ['Season', j => esc(j.season)],
    ['Best seller', j => esc(bestRankLabel(j)) || '—'],
  ];
  $('#compare').innerHTML = `<div class="sheet__inner">
    <header class="sheet__bar"><h2 class="sheet__title">Side by side</h2><button class="icon-btn" data-close aria-label="Close"><svg class="i" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button></header>
    <div class="cmp-scroll"><div class="cmp-table" style="--cols:${items.length}">
      <div class="cmp-row cmp-row--head"><div></div>${items.map(j => `<div class="cmp-head" style="--c1:${j.colors[0]}"><button data-open="${j.id}" class="cmp-art ${j.image ? 'has-photo' : ''}">${media(j)}</button><b>${esc(j.team)}</b><small>${esc(kitName(j))} ${esc(j.season)}</small></div>`).join('')}</div>
      ${rows.map(([label, show, val, best]) => {
        let winner = null;
        if (val && best) { const vals = items.map(val); const target = best === 'min' ? Math.min(...vals) : Math.max(...vals); if (vals.filter(v => v === target).length === 1) winner = vals.indexOf(target); }
        return `<div class="cmp-row"><div class="cmp-label">${label}</div>${items.map((j, i) => `<div class="${i === winner ? 'is-win' : ''}">${show(j)}</div>`).join('')}</div>`;
      }).join('')}
      <div class="cmp-row"><div></div>${items.map(j => `<div><button class="btn btn--ghost btn--block" data-open="${j.id}">See stores</button></div>`).join('')}</div>
    </div></div>
  </div>`;
}

/* ==========================================================================
   Wishlist
   ========================================================================== */
function toggleSave(id) {
  if (state.wishlist.has(id)) { state.wishlist.delete(id); toast('Removed from saved'); }
  else { state.wishlist.add(id); toast('Saved'); }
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
      <button class="wish__art ${j.image ? 'has-photo' : ''}" data-open="${j.id}" style="--c1:${j.colors[0]}">${media(j)}</button>
      <div class="wish__text"><button data-open="${j.id}"><b>${esc(j.team)}</b></button><small>${esc(kitName(j))} ${esc(j.season)} · ${j.storeCount} store${j.storeCount > 1 ? 's' : ''}</small><span class="wish__price">from ${money(j.minPrice)}</span></div>
      <button class="icon-btn icon-btn--sm" data-save="${j.id}" aria-label="Remove"><svg class="i" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button>
    </li>`).join('')}</ul>
    <div class="wish__foot"><span>Lowest total</span><b>${money(total)}</b></div>` :
    `<div class="empty empty--small"><div class="empty__art" aria-hidden="true">♡</div><h3>Nothing saved yet</h3><p>Tap the heart on any jersey to keep it here.</p></div>`}
  </div>`;
}

/* ==========================================================================
   Misc
   ========================================================================== */
let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg; t.classList.add('is-on');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('is-on'), 2400);
}
function applyTheme() {
  if (state.theme) document.documentElement.dataset.theme = state.theme; else delete document.documentElement.dataset.theme;
}

/* ==========================================================================
   Events
   ========================================================================== */
function bind() {
  const search = $('#search');
  search.value = state.f.q;
  let st;
  search.addEventListener('input', () => {
    clearTimeout(st);
    st = setTimeout(() => {
      state.f.q = search.value.trim();
      if (state.view !== 'browse' && state.f.q) setView('browse'); else update();
    }, 160);
  });
  search.addEventListener('keydown', e => { if (e.key === 'Enter') { state.f.q = search.value.trim(); if (state.view !== 'browse') setView('browse'); else update(); } });
  document.addEventListener('keydown', e => {
    if (e.key === '/' && !/input|textarea|select/i.test(document.activeElement.tagName)) { e.preventDefault(); search.focus(); search.select(); }
    if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && $('#detail').open && !/input|textarea|select/i.test(document.activeElement.tagName)) {
      galleryGo($('#detail'), e.key === 'ArrowLeft' ? -1 : 1, true);
    }
  });

  $('#currency').value = state.currency;
  $('#currency').addEventListener('change', e => {
    state.currency = e.target.value; store.set('currency', state.currency);
    renderHome();
    if (state.view === 'browse') update();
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
      renderGrid({ keepPage: true });
    });
  });
  $('#moreBtn').addEventListener('click', appendPage);

  // Filters
  const body = $('#filterBody');
  body.addEventListener('change', e => {
    const el = e.target;
    if (el.dataset.key) {
      const arr = state.f[el.dataset.key];
      if (el.checked) arr.push(el.value); else arr.splice(arr.indexOf(el.value), 1);
      update();
    } else if (el.dataset.toggle) { state.f[el.dataset.toggle] = el.checked; update(); }
    else if (el.id === 'priceMin' || el.id === 'priceMax') update();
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
      clearTimeout(st); st = setTimeout(() => { renderGrid(); renderChips(); }, 80);
    }
  });
  body.addEventListener('toggle', e => {
    const g = e.target.closest('[data-group]'); if (!g) return;
    const o = store.get('openGroups2', OPEN_DEFAULT);
    o[g.dataset.group] = g.open; store.set('openGroups2', o);
  }, true);

  const resetAll = () => { state.f = DEFAULT_FILTERS(); state.teamQuery = ''; search.value = ''; update(); };
  $('#clearAll').addEventListener('click', resetAll);
  $('#emptyReset').addEventListener('click', resetAll);

  const openF = () => { $('#filters').classList.add('is-open'); $('#scrim').hidden = false; document.body.classList.add('lock'); };
  const closeF = () => { $('#filters').classList.remove('is-open'); $('#scrim').hidden = true; document.body.classList.remove('lock'); };
  $('#openFilters').addEventListener('click', openF);
  $('#closeFilters').addEventListener('click', closeF);
  $('#applyFilters').addEventListener('click', () => { closeF(); $('#results').scrollIntoView({ behavior: 'smooth' }); });
  $('#scrim').addEventListener('click', closeF);

  $('#activeChips').addEventListener('click', e => {
    const c = e.target.closest('[data-chip]'); if (!c) return;
    const a = c.dataset.chip;
    if (a === 'q') { state.f.q = ''; search.value = ''; }
    else if (a === 'price') { state.f.min = 0; state.f.max = PRICE_CEIL; }
    else if (a === 'inStock') state.f.inStock = true;
    else if (['onSale', 'newOnly', 'printed'].includes(a)) state.f[a] = false;
    else { const [k, ...rest] = a.split(':'); const v = rest.join(':'); state.f[k] = state.f[k].filter(x => x !== v); }
    update();
  });

  // League rails (home + browse)
  const railClick = e => {
    const b = e.target.closest('.rail__item'); if (!b) return;
    if (b.dataset.quick === 'india') { state.f.store = STORES.filter(s => s.country === 'IN').map(s => s.id); state.f.league = []; state.f.era = []; }
    else if (b.dataset.quick === 'classic') { state.f.era = ['classic']; state.f.league = []; state.f.store = []; }
    else { state.f.league = b.dataset.league ? [b.dataset.league] : []; state.f.era = []; state.f.store = []; }
    if (state.view !== 'browse') setView('browse'); else update();
  };
  $('#leagueRail').addEventListener('click', railClick);
  $('#homeRail').addEventListener('click', railClick);

  // Global delegated clicks
  document.addEventListener('click', e => {
    if (e.target.closest('[data-browse]')) { e.preventDefault(); setView('browse'); return; }
    if (e.target.closest('[data-home]')) { e.preventDefault(); setView('home'); return; }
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
    const gn = e.target.closest('[data-gal]');
    if (gn) { galleryGo($('#detail'), +gn.dataset.gal, true); return; }
    const gt = e.target.closest('[data-gal-go]');
    if (gt) { galleryGo($('#detail'), +gt.dataset.galGo); return; }
    const dv = e.target.closest('[data-dver]');
    if (dv) {
      const j = BY_ID[$('#detail').dataset.id];
      detailState.version = dv.dataset.dver;
      if (detailState.size && !j.offers.some(o => (detailState.version === 'all' || o.version === detailState.version) && o.inStock && o.sizes[detailState.size])) detailState.size = null;
      renderDetail(j); return;
    }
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

  $$('dialog').forEach(d => {
    d.addEventListener('click', e => { if (e.target === d) d.close(); });
    d.addEventListener('close', () => { if (d.id === 'detail') { d.dataset.rendered = ''; writeURL(null); } });
  });

  addEventListener('hashchange', () => setView(location.hash === '#browse' ? 'browse' : 'home'));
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
renderHome();
bind();
setView(state.view, { scroll: false });
renderTray();
renderWishCount();
if (LOAD_ERROR) {
  $('#top3').innerHTML = `<li class="empty empty--small"><h3>Couldn’t load the catalogue</h3><p>data/catalog.json is missing or unreachable. Run <code>node scripts/fetch-catalog.mjs</code> and reload.</p></li>`;
}
if (deepLink && BY_ID[deepLink]) openDetail(deepLink);
// Preview builds: photos arrive in chunks; refresh what's on screen as they land
let thumbTimer;
addEventListener('jh:thumbs', e => {
  clearTimeout(thumbTimer);
  thumbTimer = setTimeout(() => {
    if (e.detail.kind === 'front') {
      renderHome();
      if (state.view === 'browse') renderGrid({ keepPage: true });
      renderTray();
    }
    const open = $('#detail').open && $('#detail').dataset.id;
    if (open && e.detail.ids.includes(open) && e.detail.kind === 'front') renderDetail(BY_ID[open], { rebuild: true });
  }, 120);
});
THUMBS_READY.then(ok => {
  if (!ok) return;
  renderHome();
  if (state.view === 'browse') renderGrid({ keepPage: true });
  if ($('#detail').open) renderDetail(BY_ID[$('#detail').dataset.id]);
  renderTray();
});
