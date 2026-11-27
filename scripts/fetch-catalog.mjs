#!/usr/bin/env node
/* ==========================================================================
   Jersey House catalogue builder
   --------------------------------------------------------------------------
   Reads the public Shopify product feeds (/collections/<handle>/products.json)
   of real football-shirt stores. No API keys, no paid services. Groups the
   same jersey sold by different stores, and writes data/catalog.json.

   Only paths each store's robots.txt allows are requested, one request at a
   time with a pause in between.

   Usage:  node scripts/fetch-catalog.mjs
   (Behind an HTTPS proxy on Node >= 22.21:  NODE_USE_ENV_PROXY=1 node …)
   ========================================================================== */
import { writeFile, readFile, mkdir } from 'node:fs/promises';
import { findTeam, norm } from './teams.mjs';

const OUT = new URL('../data/catalog.json', import.meta.url);
const HISTORY = new URL('../data/history.json', import.meta.url);
const UA = 'JerseyHouseBot/1.0 (price comparison; respects robots.txt)';
const PAUSE_MS = 900;

// Approximate FX to USD. Update occasionally; prices are also shown in the
// store's own currency on every listing so nothing depends on these alone.
const FX_TO_USD = { USD: 1, GBP: 1.27, EUR: 1.08 };

/* kind: 'retail'  — new stock (current kits and official retro reissues)
         'resale'  — vintage / pre-owned specialists                    */
const STORES = [
  { id: 'fifa', name: 'FIFA Official Store', host: 'store.fifa.com', currency: 'USD', country: 'US', kind: 'retail',
    type: 'Official FIFA store', collections: ['football-shirts', 'adidas-football-shirts', 'world-cup-2026-football-shirts', 'heritage-jersey', 'sale-jerseys'],
    bestSellers: ['best-sellers'] },
  { id: 'prodirect', name: 'Pro:Direct Sport', host: 'www.prodirectsport.com', currency: 'GBP', country: 'UK', kind: 'retail',
    type: 'Authorised retailer', collections: ['football-home-kits', 'football-away-kits', 'football-third-kits'] },
  { id: 'copa', name: 'COPA', host: 'www.copafootball.com', currency: 'EUR', country: 'NL', kind: 'retail',
    type: 'Retro reissue label', collections: ['retro-football-shirts'],
    bestSellers: ['bestsellers-clubs', 'bestsellers-nations'] },
  { id: 'vfs', name: 'Vintage Football Shirts', host: 'www.vintagefootballshirts.com', currency: 'GBP', country: 'UK', kind: 'resale',
    type: 'Vintage & pre-owned specialist', collections: ['current-season-2025-26-kits', '2025-26-clearance-football-shirts', 'trending', 'fifa-world-cup'] },
  { id: 'cultkits', name: 'Cult Kits', host: 'www.cultkits.com', currency: 'GBP', country: 'UK', kind: 'resale',
    type: 'Vintage & pre-owned specialist', collections: ['retro-90s-football-shirts', '00s-football-shirts', 'classic-80s-football-shirts'] },
  { id: 'fsc', name: 'Football Shirt Collective', host: 'www.footballshirtcollective.com', currency: 'GBP', country: 'UK', kind: 'resale',
    type: 'Vintage & pre-owned specialist', collections: ['vintage-2000s-football-shirts', '2010s-football-shirts'] },
];
const MAX_PAGES = 4; // 250 products per page

/* ---------------------------------------------------------------- fetch -- */
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function getJSON(url) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' } });
      if (res.status === 404) return null;
      if (res.status === 429) { await sleep(5000 * attempt); continue; }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (e) {
      if (attempt === 3) { console.warn(`  ! ${url}: ${e.message}`); return null; }
      await sleep(1500 * attempt);
    } finally { await sleep(PAUSE_MS); }
  }
  return null;
}
async function collectionProducts(store, handle, maxPages = MAX_PAGES) {
  const out = [];
  for (let page = 1; page <= maxPages; page++) {
    const data = await getJSON(`https://${store.host}/collections/${handle}/products.json?limit=250&page=${page}`);
    const items = data?.products ?? [];
    out.push(...items);
    if (items.length < 250) break;
  }
  return out;
}

/* -------------------------------------------------------------- parsing -- */
const word = s => new RegExp(`(^|[^a-z0-9])(${s})([^a-z0-9]|$)`);
const NOT_A_SHIRT = word([
  'shorts?', 'socks?', 'jackets?', 'track ?top', 'track ?pants?', 'tracksuit', 'hoodie', 'sweatshirt', 'sweat', 't-shirt', 'tee',
  'polo', 'training', 'pre-match', 'prematch', 'warm-?up', 'anthem', 'drill', 'bench coat', 'coat', 'scarf', 'cap', 'hat',
  'poster', 'card', 'trophy', 'ball', 'mini ?kit', 'baby', 'infant', 'bib', 'box set', 'windrunner', 'windbreaker', 'gilet', 'vest',
  'sweater', 'half zip', 'quarter zip', '1/4 zip', 'pants', 'bottoms', 'boots?', 'gloves', 'shin', 'bag', 'mug', 'badge', 'pin',
  'flag', 'keyring', 'framed?', 'book', 'sticker', 'towel', 'pyjamas?', 'robe', 'singlet', 'tank', 'beanie', 'backpack',
  'photo', 'print', 'canvas', 'dress', 'skirt', 'leggings?', 'kids?', "kid's", 'youth', 'juniors?', 'boys', 'girls', 'toddler',
  'child(ren)?', 'infants?', 'figure', 'replica trophy', 'template', 'track jack', 'baseball', 'nsw', 'woven', 'overshirt',
  'camp collar', 'graphic', 'lifestyle', 'travel', 'presentation', 'rain', 'fleece', 'crew', 'knit', 'jersey dress',
].join('|'));
const KIDS_TAG = /(^|,)\s*(age_kids|kids|youth|junior)\s*(,|$)/i;

const BRANDS = [
  ['adidas originals', 'adidas'], ['adidas', 'adidas'], ['nike', 'Nike'], ['puma', 'Puma'], ['umbro', 'Umbro'], ['kappa', 'Kappa'],
  ['lotto', 'Lotto'], ['diadora', 'Diadora'], ['hummel', 'Hummel'], ['le coq sportif', 'Le Coq Sportif'], ['lcs', 'Le Coq Sportif'],
  ['reebok', 'Reebok'], ['new balance', 'New Balance'], ['under armour', 'Under Armour'], ['castore', 'Castore'], ['macron', 'Macron'],
  ['joma', 'Joma'], ['errea', 'Errea'], ['score draw', 'Score Draw'], ['admiral', 'Admiral'], ['mizuno', 'Mizuno'], ['asics', 'Asics'],
  ['fila', 'Fila'], ['uhlsport', 'Uhlsport'], ['pony', 'Pony'], ['kelme', 'Kelme'], ['penalty', 'Penalty'], ['topper', 'Topper'],
  ['olympikus', 'Olympikus'], ['foundry', 'Foundry'], ['ellesse', 'Ellesse'], ['bukta', 'Bukta'], ['copa', 'COPA'], ['marathon', 'Marathon'],
  ['erima', 'Erima'], ['patrick', 'Patrick'], ['sondico', 'Sondico'], ['warrior', 'Warrior'], ['legea', 'Legea'], ['meyba', 'Meyba'],
];
function brandOf(vendor, title) {
  const v = norm(vendor || '');
  for (const [k, label] of BRANDS) if (v === k || v.startsWith(k + ' ')) return label;
  const t = norm(title);
  for (const [k, label] of BRANDS) if (word(k).test(t)) return label;
  return 'Other';
}

function seasonOf(t) {
  let m = t.match(/(^|[^0-9])((?:19|20)\d{2})\s*[\/-]\s*(\d{2}|\d{4})(?![0-9])/);
  if (m) {
    const start = +m[2], endRaw = m[3], end2 = endRaw.slice(-2);
    const span = ((+end2 - start % 100) + 100) % 100;
    if (span >= 1 && span <= 3) return { label: `${start}/${end2}`, start };
  }
  m = t.match(/(^|[^0-9])(\d{2})\s*[\/-]\s*(\d{2})(?![0-9])/);
  if (m) {
    const a = +m[2], b = +m[3], span = ((b - a) + 100) % 100;
    if (span >= 1 && span <= 2) { const start = (a > 40 ? 1900 : 2000) + a; return { label: `${start}/${String(b).padStart(2, '0')}`, start }; }
  }
  m = t.match(/(^|[^0-9])(19[3-9]\d|20[0-3]\d)(?![0-9])/);
  if (m) return { label: m[2], start: +m[2] };
  m = t.match(/(^|[^0-9])(19\d0)'?s(?![a-z])/);
  if (m) return { label: `${m[2]}s`, start: +m[2] };
  m = t.match(/(^|[^0-9])(2[4-9])\s+(home|away|third|fourth|authentic|replica|jersey|shirt)/);
  if (m) return { label: `20${m[2]}`, start: 2000 + +m[2] };
  if (/heritage/.test(t)) return { label: 'Heritage', start: 1990 };
  return null;
}

function kitOf(t) {
  if (word('goalkeeper|gk|keeper').test(t)) return 'Goalkeeper';
  if (word('third').test(t)) return 'Third';
  if (word('fourth').test(t)) return 'Fourth';
  if (word('away').test(t)) return 'Away';
  if (word('home').test(t)) return 'Home';
  if (word('anniversary|special|heritage|commemorative|centenary|limited edition|throwback').test(t)) return 'Special';
  return 'Home';
}

const SIZE_MAP = {
  xs: 'XS', 'extra small': 'XS', s: 'S', small: 'S', m: 'M', medium: 'M', l: 'L', large: 'L', xl: 'XL', 'extra large': 'XL',
  xxl: '2XL', '2xl': '2XL', '2x': '2XL', xxxl: '3XL', '3xl': '3XL', '3x': '3XL', xxxxl: '4XL', '4xl': '4XL',
};
const normSize = v => SIZE_MAP[norm(String(v)).trim()] ?? null;

function sizesOf(p, t) {
  const idx = p.options?.findIndex(o => /size/i.test(o.name ?? o));
  const sizes = {};
  for (const v of p.variants) {
    const raw = idx >= 0 ? v[`option${idx + 1}`] : null;
    const s = raw && normSize(raw);
    if (s) sizes[s] = sizes[s] || !!v.available;
  }
  if (!Object.keys(sizes).length) {
    const m = t.match(/\((xxxl|xxl|xl|l|m|s|xs)(\/[a-z]+)?\)|\s(xxxl|xxl|xl|l|m|s|xs)$/);
    const s = m && normSize(m[1] || m[3]);
    if (s) sizes[s] = p.variants.some(v => v.available);
  }
  return sizes;
}

function printingOf(title) {
  const m = title.match(/(?:with|w\/)\s+([A-Z][A-Za-z.'\- ]{1,20}?\s#?\d{1,2})\b/) ||
            title.match(/\b([A-Z][A-Za-z.'\-]{2,20})\s#(\d{1,2})\b/) ||
            title.match(/\b([A-Z][a-z]+)\s(\d{1,2})\s(?:Jersey|Shirt)/);
  if (!m) return null;
  return (m[2] ? `${m[1]} ${m[2]}` : m[1]).replace('#', '').trim();
}

const CURRENT_FROM = new Date().getUTCFullYear() - 1; // e.g. 2025 when run in 2026

function parseProduct(store, p) {
  const tags = Array.isArray(p.tags) ? p.tags.join(',') : String(p.tags ?? '');
  const t = norm(p.title);
  if (NOT_A_SHIRT.test(t) || KIDS_TAG.test(tags)) return null;
  if (store.id === 'prodirect' && !/subtype_shirts/.test(tags)) return null;
  if (/goatskins/i.test(p.vendor)) return null; // host-city box sets, not team kits

  // Team: title first, then a store-provided "Team" option (resale stores)
  let team = findTeam(p.title);
  if (!team) {
    const ti = p.options?.findIndex(o => /team/i.test(o.name ?? o));
    const raw = ti >= 0 ? p.variants[0]?.[`option${ti + 1}`] : null;
    if (raw && !/clubs|zone|other|international/i.test(raw)) team = findTeam(raw);
  }
  if (!team) return null;

  const season = seasonOf(t);
  if (!season) return null;
  const era = season.start >= CURRENT_FROM && season.label !== 'Heritage' ? 'current' : 'classic';
  const fit = word("women'?s|womens|ladies").test(t) && !/women'?s team/.test(t) ? 'Women' : 'Men';
  const kit = kitOf(t);

  let version, condition = 'New';
  const isPlayerSpec = word('authentic|match|player issue|player version|dri-fit adv|vapor|heat\\.rdy|pro').test(t);
  if (store.kind === 'resale') {
    condition = word('bnwt|bnib|w/ ?tags|with tags|new with tags').test(t) ? 'New with tags' : 'Pre-owned';
    if (word('match worn').test(t)) condition = 'Match worn';
    version = era === 'classic' ? 'Vintage' : (isPlayerSpec ? 'Player' : 'Fan');
  } else {
    const retro = store.id === 'copa' || season.start < CURRENT_FROM - 4 || season.label === 'Heritage' ||
      word('retro|heritage|throwback|originals|score draw|icons?|remake').test(t);
    version = retro ? 'Retro' : (isPlayerSpec ? 'Player' : 'Fan');
  }

  const sizes = sizesOf(p, t);
  const avail = p.variants.filter(v => v.available);
  const priced = (avail.length ? avail : p.variants).map(v => ({ price: +v.price, cmp: +(v.compare_at_price || 0) }));
  const cheapest = priced.reduce((a, b) => (b.price < a.price ? b : a));
  const fx = FX_TO_USD[store.currency];
  const rrpLocal = Math.max(cheapest.price, cheapest.cmp || 0);

  return {
    key: [team.name, kit, season.label, fit].join('|'),
    team, season, era, fit, kit,
    offer: {
      storeId: store.id,
      handle: p.handle,
      url: `https://${store.host}/products/${p.handle}`,
      title: p.title,
      version, condition,
      brand: brandOf(p.vendor, p.title),
      currency: store.currency,
      priceLocal: cheapest.price,
      rrpLocal,
      price: +(cheapest.price * fx).toFixed(2),
      rrp: +(rrpLocal * fx).toFixed(2),
      onSale: rrpLocal > cheapest.price * 1.04,
      sizes,
      inStock: avail.length > 0,
      printing: printingOf(p.title),
      image: p.images?.[0]?.src ? `${p.images[0].src.split('?')[0]}?width=600` : null,
      updated: p.updated_at,
    },
  };
}

const slug = s => norm(s).replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');

/* ----------------------------------------------------------------- main -- */
async function main() {
  const groups = new Map();
  const storeStats = {};
  const bestLists = [];

  for (const store of STORES) {
    console.log(`→ ${store.name}`);
    const seen = new Set();
    let kept = 0;
    for (const handle of store.collections) {
      const products = await collectionProducts(store, handle);
      for (const p of products) {
        if (seen.has(p.id)) continue;
        seen.add(p.id);
        const parsed = parseProduct(store, p);
        if (!parsed) continue;
        kept++;
        let g = groups.get(parsed.key);
        if (!g) groups.set(parsed.key, g = { ...parsed, offers: [] });
        g.offers.push(parsed.offer);
      }
      console.log(`   ${handle}: ${products.length} products`);
    }
    storeStats[store.id] = { scanned: seen.size, listed: kept };
    for (const handle of store.bestSellers ?? []) {
      const products = await collectionProducts(store, handle, 1);
      bestLists.push({ storeId: store.id, handle, handles: products.map(p => p.handle), parsed: products.map(p => parseProduct(store, p)) });
    }
  }

  // Build jerseys
  const today = new Date().toISOString().slice(0, 10);
  let history = {};
  try { history = JSON.parse(await readFile(HISTORY, 'utf8')); } catch { /* first run */ }

  const jerseys = [];
  for (const g of groups.values()) {
    const offers = g.offers.sort((a, b) => (b.inStock - a.inStock) || a.price - b.price);
    const inStock = offers.filter(o => o.inStock);
    const pool = inStock.length ? inStock : offers;
    const brandCounts = {};
    for (const o of offers) brandCounts[o.brand] = (brandCounts[o.brand] || 0) + 1;
    const brand = Object.entries(brandCounts).sort((a, b) => b[1] - a[1])[0][0];
    const id = slug(`${g.team.name}-${g.kit}-${g.season.label}-${g.fit === 'Women' ? 'womens' : ''}`);
    const minPrice = Math.min(...pool.map(o => o.price));
    // Daily lowest-price history, accumulated across runs
    const h = history[id] ?? [];
    if (!h.length || h[h.length - 1][0] !== today) h.push([today, minPrice]); else h[h.length - 1][1] = minPrice;
    history[id] = h.slice(-120);

    jerseys.push({
      id, team: g.team.name, league: g.team.league, national: g.team.national, colors: g.team.colors,
      kit: g.kit, season: g.season.label, seasonStart: g.season.start, era: g.era, fit: g.fit, brand,
      title: `${g.team.name} ${g.kit} ${g.season.label}${g.fit === 'Women' ? " (Women's)" : ''}`,
      image: (offers.find(o => o.image && o.inStock) || offers.find(o => o.image))?.image ?? null,
      offers: offers.map(({ handle, ...o }) => ({ ...o, handle })),
      minPrice, maxPrice: Math.max(...pool.map(o => o.price)),
      storeCount: new Set(offers.map(o => o.storeId)).size,
      inStock: inStock.length > 0,
      history: history[id],
      bestSeller: null,
    });
  }

  // Best sellers: reciprocal rank across the stores' own published best-seller lists
  const byKey = new Map(jerseys.map(j => [j.id, j]));
  const idOf = parsed => parsed && slug(`${parsed.team.name}-${parsed.kit}-${parsed.season.label}-${parsed.fit === 'Women' ? 'womens' : ''}`);
  for (const list of bestLists) {
    let rank = 0;
    for (const parsed of list.parsed) {
      const j = parsed && byKey.get(idOf(parsed));
      if (!j) continue;
      rank++;
      j.bestSeller ??= { score: 0, lists: [] };
      j.bestSeller.score += 1 / rank;
      j.bestSeller.lists.push({ storeId: list.storeId, rank });
    }
  }

  jerseys.sort((a, b) => (b.bestSeller?.score ?? 0) - (a.bestSeller?.score ?? 0) || b.storeCount - a.storeCount || a.minPrice - b.minPrice);

  const catalog = {
    generatedAt: new Date().toISOString(),
    fxToUSD: FX_TO_USD,
    stores: STORES.map(({ collections, bestSellers, ...s }) => ({ ...s, url: `https://${s.host}`, ...storeStats[s.id] })),
    jerseys,
  };
  await mkdir(new URL('../data/', import.meta.url), { recursive: true });
  await writeFile(OUT, JSON.stringify(catalog));
  await writeFile(HISTORY, JSON.stringify(history));
  const offers = jerseys.reduce((n, j) => n + j.offers.length, 0);
  console.log(`\n✓ ${jerseys.length} jerseys, ${offers} listings, ${jerseys.filter(j => j.storeCount > 1).length} sold by 2+ stores`);
  console.log('  Top sellers:', jerseys.filter(j => j.bestSeller).slice(0, 5).map(j => `${j.title} (${j.bestSeller.lists.map(l => `${l.storeId} #${l.rank}`).join(', ')})`));
}

main().catch(e => { console.error(e); process.exit(1); });
