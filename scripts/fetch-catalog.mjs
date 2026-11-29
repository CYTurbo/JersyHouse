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
import fs from 'node:fs';
import { findTeam, norm } from './teams.mjs';

const OUT = new URL('../data/catalog.json', import.meta.url);
const HISTORY = new URL('../data/history.json', import.meta.url);
const UA = 'JerseyHouseBot/1.0 (price comparison; respects robots.txt)';
const PAUSE_MS = 1200;

// Approximate FX to USD. Update occasionally; prices are also shown in the
// store's own currency on every listing so nothing depends on these alone.
const FX_TO_USD = { USD: 1, GBP: 1.27, EUR: 1.08, INR: 1 / 84.5 };

/* kind: 'retail'     — new stock (current kits and official retro reissues)
         'resale'     — vintage / pre-owned specialists (genuine shirts)
         'unofficial' — sellers of unlicensed copies; shown with an "Unofficial" label
   licensed: true for official brand/club stores, authorised retailers and
   genuine vintage resellers; false for unlicensed copy sellers.            */
const STORES = [
  { id: 'fifa', name: 'FIFA Official Store', host: 'store.fifa.com', currency: 'USD', country: 'US', kind: 'retail',
    type: 'Official FIFA store', collections: ['football-shirts', 'adidas-football-shirts', 'world-cup-2026-football-shirts', 'heritage-jersey', 'sale-jerseys'],
    bestSellers: ['best-sellers'] },
  { id: 'prodirect', name: 'Pro:Direct Sport', host: 'www.prodirectsport.com', currency: 'GBP', country: 'UK', kind: 'retail',
    type: 'Authorised retailer', collections: ['football-home-kits', 'football-away-kits', 'football-third-kits'] },
  { id: 'lovell', name: 'Lovell Sports', host: 'www.lovellsports.com', currency: 'GBP', country: 'UK', kind: 'retail',
    type: 'Authorised retailer', collections: [{ handle: 'football-kits', pages: 8 }, 'international-shirts'] },
  { id: 'pumain', name: 'PUMA India', host: 'in.puma.com', currency: 'INR', country: 'IN', kind: 'retail', official: true,
    type: 'Official brand store', source: 'jsonld',
    pages: [['sports/sports-football/football-clothing', 10], ['sports/sports-football/national-teams', 3], ['sports/sports-football/bengaluru-fc', 1]] },
  { id: 'six5six', name: 'SIX5SIX', host: 'six5sixsport.com', publicHost: 'six5six.in', currency: 'INR', country: 'IN', kind: 'retail', official: true,
    type: 'Official ISL kit maker', collections: [{ handle: null, pages: 3 }], onlyLeague: 'Indian Super League' },
  { id: 'copa', name: 'COPA', host: 'www.copafootball.com', currency: 'EUR', country: 'NL', kind: 'retail',
    type: 'Retro reissue label', collections: ['retro-football-shirts'],
    bestSellers: ['bestsellers-clubs', 'bestsellers-nations'] },
  { id: 'vfs', name: 'Vintage Football Shirts', host: 'www.vintagefootballshirts.com', currency: 'GBP', country: 'UK', kind: 'resale',
    type: 'Vintage & pre-owned specialist', collections: ['current-season-2025-26-kits', '2025-26-clearance-football-shirts', 'trending', 'fifa-world-cup'] },
  { id: 'cultkits', name: 'Cult Kits', host: 'www.cultkits.com', currency: 'GBP', country: 'UK', kind: 'resale',
    type: 'Vintage & pre-owned specialist', collections: ['retro-90s-football-shirts', '00s-football-shirts', 'classic-80s-football-shirts'] },
  { id: 'fsc', name: 'Football Shirt Collective', host: 'www.footballshirtcollective.com', currency: 'GBP', country: 'UK', kind: 'resale',
    type: 'Vintage & pre-owned specialist', collections: ['vintage-2000s-football-shirts', '2010s-football-shirts'] },
  // Official club stores (Shopify feeds). Titles may omit the club name, so `team` is given.
  { id: 'barca', name: 'Barça Official Store', host: 'store.fcbarcelona.com', currency: 'EUR', country: 'ES', kind: 'retail', official: true, team: 'FC Barcelona',
    type: 'Official club store', collections: ['home-kit', 'away-kit', 'third-kit', 'fourth-kit', 'goalkeeper-kit'] },
  { id: 'realmadrid', name: 'Real Madrid Official Store', host: 'shop.realmadrid.com', currency: 'EUR', country: 'ES', kind: 'retail', official: true, team: 'Real Madrid',
    type: 'Official club store', collections: ['jerseys-kits', 'jerseys-kits-goalkeepers-mens', 'jerseys-kits-home-womens'] },
  { id: 'acmilan', name: 'AC Milan Store', host: 'store.acmilan.com', currency: 'EUR', country: 'IT', kind: 'retail', official: true, team: 'AC Milan',
    type: 'Official club store', collections: ['milan-match-kit'] },
  { id: 'bvb', name: 'BVB Fanshop', host: 'shop.bvb.de', currency: 'EUR', country: 'DE', kind: 'retail', official: true, team: 'Borussia Dortmund',
    type: 'Official club store', collections: ['trikots-replica', 'trikots-authentic', 'sondertrikot', 'torwarttrikot', 'ausweichtrikot'] },
  { id: 'napoli', name: 'SSC Napoli Store', host: 'store.sscnapoli.it', currency: 'EUR', country: 'IT', kind: 'retail', official: true, team: 'SSC Napoli',
    type: 'Official club store', collections: ['ea7-maglie-gara', 'premium-special-edition-maglie-gara', 'premium-limited-edition-maglie-gara'] },
  { id: 'asroma', name: 'AS Roma Store', host: 'store.asroma.com', currency: 'EUR', country: 'IT', kind: 'retail', official: true, team: 'AS Roma',
    type: 'Official club store', collections: ['kit-gara'] },
  { id: 'om', name: 'OM Boutique', host: 'boutique.om.fr', currency: 'EUR', country: 'FR', kind: 'retail', official: true, team: 'Olympique de Marseille',
    type: 'Official club store', collections: ['maillots-officiels', 'maillots-gardien'] },
  { id: 'nufc', name: 'Newcastle United Store', host: 'shop.newcastleunited.com', currency: 'GBP', country: 'UK', kind: 'retail', official: true, team: 'Newcastle United',
    type: 'Official club store', collections: ['all-26-27-kit', 'all-25-26-kit'] },
  { id: 'betis', name: 'Real Betis Store', host: 'shop.realbetisbalompie.es', currency: 'EUR', country: 'ES', kind: 'retail', official: true, team: 'Real Betis',
    type: 'Official club store', collections: ['equipaciones-real-betis', 'equipacion-portero-real-betis'] },
  // Unlicensed copy sellers (India). Listed separately and labelled on the site.
  { id: 'fanaacs', name: 'Fanaacs', host: 'fanaacs.com', currency: 'INR', country: 'IN', kind: 'unofficial', licensed: false, sellerPhotos: 7,
    type: 'Unlicensed copies', collections: [{ handle: null, pages: 6 }] },
  { id: 'zealevince', name: 'Zeal Evince', host: 'zealevince.in', currency: 'INR', country: 'IN', kind: 'unofficial', licensed: false, sellerPhotos: 1,
    type: 'Unlicensed copies', source: 'woo', maxPages: 16, salesRank: true },
  { id: 'jerseyarena', name: 'The Jersey Arena', host: 'thejerseyarena.in', currency: 'INR', country: 'IN', kind: 'unofficial', licensed: false, sellerPhotos: 2,
    type: 'Unlicensed copies', source: 'woo', maxPages: 16, salesRank: true },
  { id: 'footballmonk', name: 'FootballMonk', host: 'footballmonk.in', currency: 'INR', country: 'IN', kind: 'unofficial', licensed: false, sellerPhotos: 4,
    type: 'Unlicensed copies', source: 'woo', maxPages: 16, salesRank: true },
  { id: 'elitejersey', name: 'Elite Jersey', host: 'elitejersey.in', currency: 'INR', country: 'IN', kind: 'unofficial', licensed: false, sellerPhotos: 3,
    type: 'Unlicensed copies', source: 'woo', maxPages: 16, salesRank: true },
  { id: 'dribble', name: 'The Dribble Store', host: 'www.thedribblestore.com', currency: 'INR', country: 'IN', kind: 'unofficial', licensed: false, sellerPhotos: 6,
    type: 'Unlicensed copies', collections: [{ handle: null, pages: 6 }] },
  { id: 'championskit', name: 'Champions Kit', host: 'championskit.in', currency: 'INR', country: 'IN', kind: 'unofficial', licensed: false, sellerPhotos: 5,
    type: 'Unlicensed copies', collections: [{ handle: null, pages: 6 }] },
];
for (const st of STORES) st.licensed ??= true;

/* Unlicensed sellers abbreviate club names; expand them before matching teams. */
const ABBREV = [
  [/\bRL\s+Madrid\b/gi, 'Real Madrid'], [/\bBRC\b/g, 'Barcelona'], [/\bARS\b/g, 'Arsenal'], [/\bLIV\b/g, 'Liverpool'],
  [/\bCHEL\b/g, 'Chelsea'], [/\bAC\s+MIL\b/gi, 'AC Milan'], [/\bMIL\b/g, 'Milan'], [/\bAJX\b/g, 'Ajax'], [/\bTOTHAM\b/gi, 'Tottenham'],
  [/\bMAN\s+UTD\b/gi, 'Manchester United'], [/\bMUFC\b/g, 'Manchester United'], [/\bMCFC\b/g, 'Manchester City'], [/\bJUVE\b/gi, 'Juventus'],
  [/\bBVB\b/g, 'Borussia Dortmund'], [/\bATM\b/g, 'Atletico Madrid'], [/^\s*\[[^\]]*\]\s*/, ''],
];
const expandAbbrev = title => ABBREV.reduce((t, [re, rep]) => t.replace(re, rep), title);
const MAX_PAGES = 4; // 250 products per page

/* ---------------------------------------------------------------- fetch -- */
const sleep = ms => new Promise(r => setTimeout(r, ms));

/** Read an image's pixel size from its first bytes (JPEG / PNG / WebP), without downloading it all. */
async function probeImageSize(url) {
  try {
    const res = await fetch(url, { headers: { 'User-Agent': UA, Range: 'bytes=0-49151' } });
    if (!res.ok && res.status !== 206) return null;
    const b = new Uint8Array(await res.arrayBuffer());
    const u16 = i => (b[i] << 8) | b[i + 1], le16 = i => b[i] | (b[i + 1] << 8), le24 = i => b[i] | (b[i + 1] << 8) | (b[i + 2] << 16);
    if (b[0] === 0x89 && b[1] === 0x50) return { w: (b[16] << 24 | b[17] << 16 | b[18] << 8 | b[19]) >>> 0, h: (b[20] << 24 | b[21] << 16 | b[22] << 8 | b[23]) >>> 0 };
    if (b[0] === 0xff && b[1] === 0xd8) {
      for (let i = 2; i < b.length - 9;) {
        if (b[i] !== 0xff) { i++; continue; }
        const m = b[i + 1];
        if ((m >= 0xc0 && m <= 0xcf) && ![0xc4, 0xc8, 0xcc].includes(m)) return { h: u16(i + 5), w: u16(i + 7) };
        i += 2 + u16(i + 2);
      }
      return null;
    }
    if (String.fromCharCode(...b.slice(8, 12)) === 'WEBP') {
      const kind = String.fromCharCode(...b.slice(12, 16));
      if (kind === 'VP8 ') return { w: le16(26) & 0x3fff, h: le16(28) & 0x3fff };
      if (kind === 'VP8L') { const v = b[21] | (b[22] << 8) | (b[23] << 16) | (b[24] << 24); return { w: (v & 0x3fff) + 1, h: ((v >> 14) & 0x3fff) + 1 }; }
      if (kind === 'VP8X') return { w: le24(24) + 1, h: le24(27) + 1 };
    }
    return null;
  } catch { return null; }
}
async function mapLimit(items, limit, fn) {
  let i = 0;
  await Promise.all(Array.from({ length: limit }, async () => { while (i < items.length) { const k = i++; await fn(items[k], k); } }));
}
async function getJSON(url) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' } });
      if (res.status === 404) return null;
      if (res.status === 429) {
        if (attempt === 3) { console.warn(`  ! ${url}: rate-limited (429), skipped`); return null; }
        await sleep(15000 * attempt); continue;
      }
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
    const path = handle ? `/collections/${handle}/products.json` : '/products.json';
    const data = await getJSON(`https://${store.host}${path}?limit=250&page=${page}`);
    const items = data?.products ?? [];
    out.push(...items);
    if (items.length < 250) break;
  }
  return out;
}

/* Official brand sites that publish schema.org Product data on their listing
   pages (the same structured data they publish for search engines). */
async function getText(url) {
  try {
    const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'text/html' } });
    return res.ok ? await res.text() : null;
  } catch (e) { console.warn(`  ! ${url}: ${e.message}`); return null; } finally { await sleep(PAUSE_MS * 1.5); }
}
async function jsonLdProducts(store, path, maxPages) {
  const out = [];
  for (let page = 1; page <= maxPages; page++) {
    const html = await getText(`https://${store.host}/in/en/${path}${page > 1 ? `?page=${page}` : ''}`);
    if (!html) break;
    let found = 0;
    for (const m of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
      let d; try { d = JSON.parse(m[1]); } catch { continue; }
      if (d['@type'] !== 'ItemList') continue;
      for (const { item } of d.itemListElement ?? []) {
        if (!item?.url || !item.offers) continue;
        found++;
        const u = new URL(item.url);
        out.push({
          id: u.pathname, title: item.name, handle: u.pathname, url: item.url, vendor: item.brand?.name ?? '',
          options: [], tags: '', images: item.image ? (/\/global\/\d+\/\d+\/[^/]+\/fnd\//.test(item.image)
            // PUMA's CDN has flat front (fv) and back (bv) shots beside the model photo
            ? ['fv', 'bv'].map(v => ({ width: 2000, src: String(item.image).replace(/(\/global\/\d+\/\d+\/)[^/]+(\/fnd\/)/, `$1${v}$2`) })).concat({ width: 2000, src: String(item.image) })
            : [{ width: 2000, src: String(item.image) }]) : [],
          variants: [{ price: String(item.offers.price), compare_at_price: null, available: /InStock/i.test(item.offers.availability ?? '') }],
        });
      }
    }
    if (!found) break;
  }
  return out;
}

/* WooCommerce shops: the public Store API (/wp-json/wc/store/v1/products). */
async function wooProducts(store, { orderby = null, pages = store.maxPages ?? 10, perPage = 100 } = {}) {
  const out = [];
  const dec = s => String(s ?? '').replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#039;|&apos;/g, "'");
  for (let page = 1; page <= pages; page++) {
    const items = await getJSON(`https://${store.host}/wp-json/wc/store/v1/products?per_page=${perPage}&page=${page}${orderby ? `&orderby=${orderby}&order=desc` : ''}`);
    if (!Array.isArray(items) || !items.length) break;
    for (const it of items) {
      const minor = 10 ** (it.prices?.currency_minor_unit ?? 2);
      const price = +(it.prices?.price ?? 0) / minor, regular = +(it.prices?.regular_price ?? 0) / minor;
      if (!price) continue;
      const sizeAttr = (it.attributes ?? []).find(a => /size/i.test(a.name));
      const sizes = (sizeAttr?.terms ?? []).map(t => dec(t.name));
      out.push({
        id: it.id, title: dec(it.name), handle: it.slug, url: it.permalink, vendor: '', tags: (it.categories ?? []).map(c => c.name).join(','),
        options: sizes.length ? [{ name: 'Size' }] : [],
        // WordPress keeps originals up to 2560px; '-scaled' / full-size src are large
        images: (it.images ?? []).slice(0, 6).map(im => ({ src: im.src, width: /-\d+x\d+\.\w+$/.test(im.src) ? 600 : 1500 })),
        variants: (sizes.length ? sizes : [null]).map(z => ({ option1: z, price: String(price), compare_at_price: regular > price ? String(regular) : null, available: !!it.is_in_stock })),
      });
    }
    if (items.length < perPage) break;
  }
  return out;
}

/* Listings checked by hand (for stores without a public feed): data/manual-listings.json */
async function manualListings() {
  try { return JSON.parse(await readFile(new URL('../data/manual-listings.json', import.meta.url), 'utf8')); }
  catch { return { stores: [], listings: [] }; }
}

/* -------------------------------------------------------------- parsing -- */
const word = s => new RegExp(`(^|[^a-z0-9])(${s})([^a-z0-9]|$)`);
const NOT_A_SHIRT = word([
  'shorts?', 'socks?', 'jackets?', 'track ?top', 'track ?pants?', 'tracksuit', 'hoodie', 'sweatshirt', 'sweat', 't-shirt', 'tee',
  'polo', 'training', 'pre-match', 'pre match', 'prematch', 'black ?out', 'warm-?up', 'anthem', 'drill', 'bench coat', 'coat', 'scarf', 'cap', 'hat',
  'poster', 'card', 'trophy', 'ball', 'mini ?kit', 'baby', 'infant', 'bib', 'box set', 'windrunner', 'windbreaker', 'gilet', 'vest',
  'sweater', 'half zip', 'quarter zip', '1/4 zip', 'pants', 'bottoms', 'boots?', 'gloves', 'shin', 'bag', 'mug', 'badge', 'pin',
  'flag', 'keyring', 'framed?', 'book', 'sticker', 'towel', 'pyjamas?', 'robe', 'singlet', 'tank', 'beanie', 'backpack',
  'photo', 'print', 'canvas', 'coasters?', 'mugs?', 'tea ?cups?', 'coffee ?cups?', 'key ?chains?', 'key ?rings?', 'magnets?', 'bottles?', 'cushions?', 'pillows?',
  'phone', 'covers?', 'wallets?', 'pantaloncini', 'calzettoni', 'pantalon(es)?', 'calcetines', 'medias', 'stutzen', 'hose',
  'bambin[oa]', 'nin[oa]s?', 'kinder', "junior's", 'calentamiento', 'entrenamiento', 'allenamento', 'aufwarm\\w*', 'signed', 'firmada',
  'baloncesto', 'basket(ball)?', 'track ?suits?', 'warm ?up', 'cricket', 'strike top', 'name set', 'cropped', 'boots?', 'cleats?', 'lanyards?', 'wrist ?bands?', 'posters?', 'stickers?', 'decals?', 'gift', 'miniature', 'dress', 'skirt', 'leggings?', 'kids?', "kid's", 'youth', 'juniors?', 'boys', 'girls', 'toddler',
  'child(ren)?', 'infants?', 'figure', 'replica trophy', 'template', 'track jack', 'baseball', 'nsw', 'woven', 'overshirt',
  'giacca', 'pallone', 'mesi', 'enfants?', 'infantil', 'echarpe', 'bebes?', 'camp collar', 'graphic', 'lifestyle', 'travel', 'presentation', 'rain', 'fleece', 'crew', 'knit', 'jersey dress',
].join('|'));
const KIDS_TAG = /(^|,)\s*(age_kids|kids|youth|junior)\s*(,|$)/i;

const BRANDS = [
  ['adidas originals', 'adidas'], ['adidas', 'adidas'], ['nike', 'Nike'], ['puma', 'Puma'], ['umbro', 'Umbro'], ['kappa', 'Kappa'],
  ['lotto', 'Lotto'], ['diadora', 'Diadora'], ['hummel', 'Hummel'], ['le coq sportif', 'Le Coq Sportif'], ['lcs', 'Le Coq Sportif'],
  ['reebok', 'Reebok'], ['new balance', 'New Balance'], ['under armour', 'Under Armour'], ['castore', 'Castore'], ['macron', 'Macron'],
  ['joma', 'Joma'], ['errea', 'Errea'], ['score draw', 'Score Draw'], ['admiral', 'Admiral'], ['mizuno', 'Mizuno'], ['asics', 'Asics'],
  ['fila', 'Fila'], ['uhlsport', 'Uhlsport'], ['pony', 'Pony'], ['kelme', 'Kelme'], ['penalty', 'Penalty'], ['topper', 'Topper'],
  ['olympikus', 'Olympikus'], ['foundry', 'Foundry'], ['ellesse', 'Ellesse'], ['bukta', 'Bukta'], ['copa', 'COPA'], ['marathon', 'Marathon'],
  ['erima', 'Erima'], ['patrick', 'Patrick'], ['sondico', 'Sondico'], ['warrior', 'Warrior'], ['legea', 'Legea'], ['meyba', 'Meyba'], ['six5six', 'SIX5SIX'], ['shiv naresh', 'Shiv Naresh'],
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

/* Special editions get their own page under their real name, e.g. "FC Barcelona × Coldplay".
   Returns a display name, or null for the regular kit. */
const EDITIONS = [
  [/messi farewell/, 'Messi Farewell'], [/farewell/, 'Farewell'], [/avengers|marvel/, 'Avengers'], [/terrace icons?/, 'Terrace Icons'], [/lfstlr/, 'LFSTLR'],
  [/cultural story/, 'Cultural Story'], [/kidsuper/, 'KidSuper'], [/club world cup|\bcwc\b/, 'Club World Cup'],
  [/\bwinners?\b/, 'Winners'], [/\bdragon\b/, 'Dragon Edition'], [/concept/, 'Concept'], [/tribute/, 'Tribute'],
  [/anime|naruto|one piece|goku/, 'Anime Edition'], [/(chinese|lunar) new year/, 'Lunar New Year'], [/christmas|x-?mas/, 'Christmas'],
  [/ramadan|eid\b/, 'Ramadan'], [/pride/, 'Pride'], [/halloween/, 'Halloween'], [/dia de (los )?muertos/, 'Día de Muertos'],
  [/anniversary/, 'Anniversary'], [/centenary|centenario/, 'Centenary'], [/heritage/, 'Heritage'], [/us pack/, 'US Pack'],
];
const COLLAB_STOP = '(home|away|third|fourth|jersey|shirt|kit|top|edition|special|player|fan|fifa|world|club|season|premium|authentic|replica|\\d|\\(|\\[|$)';
const KNOWN_COLLABS = ['travis scott', 'coldplay', 'cold play', 'y-3', 'y3', 'y 3', 'rosalia', 'drake', 'rolling stones', 'karol g', 'motomami', 'ed sheeran', 'jordan',
  'bape', 'palace', 'stone island', 'off-white', 'versace', 'kobe', 'nts', 'salehe bembury', 'aape', 'sean wotherspoon'];
const titleCase = s => s.replace(/\b([a-z])/g, c => c.toUpperCase()).replace(/\bNts\b/, 'NTS').replace(/\bBape\b/, 'BAPE')
  .replace(/^Cold Play$/, 'Coldplay').replace(/^Y[- ]?3$/, 'Y-3').replace(/\bEl Clasico\b/, 'El Clásico');
/* For generic "special edition" titles, name the design from the title's own words
   ("Barcelona Voltage Special Edition Jersey 25-26" -> "Voltage"). */
const EDITION_FILLER = new RegExp(`\\b(${['jersey', 'jerseys', 'shirt', 'kit', 'season', 'player', 'players', 'fan', 'fans', 'version', 'premium', 'quality',
  'football', 'soccer', 'fc', 'cf', 'sc', 'the', 'and', "men'?s", "women'?s", 'mens', 'womens', 'unisex', 'full', 'half', 'sleeves?', 'long', 'short',
  'customi[sz]able', 'authentic', 'replica', 'home', 'away', 'third', 'world', 'cup', 'national', 'team', 'official', 'new', 'edition',
  'special', 'se', 'limited', 'match', 'stadium', 'adults?', 'kids?', 'with', 'name', 'number'].join('|')})\\b`, 'g');
function designName(t, alias) {
  let s = t.replace(/\[[^\]]*\]|\([^)]*\)/g, ' ');
  if (alias) s = s.replace(alias, ' ');
  s = s.replace(/\b\d{2,4}\s*[-/]\s*\d{2,4}\b|\b(19|20)\d{2}\b|\b\d+\b/g, ' ').replace(EDITION_FILLER, ' ').replace(/[^a-z' -]/g, ' ');
  const words = s.split(/\s+/).filter(w => w.length > 1 && w !== 'x').slice(0, 4);
  return words.length ? titleCase(words.join(' ')) : null;
}
function editionOf(t, alias) {
  for (const name of KNOWN_COLLABS) if (word(name).test(t)) return `× ${titleCase(name)}`;
  const generic = () => { const d = designName(t, alias); return d ? `${d} Edition` : 'Special Edition'; };
  const m = t.match(new RegExp(`(^|\\s)x\\s+([a-z][a-z.'&-]*(?:\\s+[a-z][a-z.'&-]*){0,3}?)(?=\\s+${COLLAB_STOP})`));
  if (m && !/^(l|xl|xxl|large)$/.test(m[2]) && !/^copa\b/.test(m[2])) { // 'x COPA' = COPA's own retro label
    const partner = (alias ? m[2].replace(alias, ' ') : m[2]).replace(/\s+/g, ' ').trim();
    if (partner) return `× ${titleCase(partner)}`;
  }
  for (const [re, name] of EDITIONS) if (re.test(t)) return name;
  if (/(?<!fan|player|star|\d)\s+edition\b/.test(t)) return generic();
  return null;
}

function kitOf(t) {
  // brand collaborations ("adidas x NTS", "Nike x Kobe") are special editions, not the regular kit
  if (/(adidas|nike|puma|umbro|kappa|new balance|castore|hummel|macron)\s+x\s+[a-z]/.test(t)) return 'Special';
  // design editions, concept and tribute shirts are not the club's real home/away kit
  // ("Fan Edition" / "Player Edition" / "2 Star Edition" are real kits and stay put)
  if (/(?<!fan|player|star|\d)\s+edition\b/.test(t) || word('concept|dragon|anime|tribute|fan[- ]made|graphic|lifestyle|icon edition').test(t)) return 'Special';
  if (word('goal ?keeper|gk|keeper|portero|portiere|gardien|torwart\\w*').test(t)) return 'Goalkeeper';
  if (word('tercera|terza|ausweich\\w*').test(t)) return 'Third';
  if (word('cuarta').test(t)) return 'Fourth';
  if (word('segunda|seconda|exterieur|ausw(a|ae)rts\\w*').test(t)) return 'Away';
  if (word('primera|domicile|heim\\w*').test(t)) return 'Home';
  if (word('sondertrikot').test(t)) return 'Special';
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
  if (!store.licensed) p = { ...p, title: expandAbbrev(p.title).replace(/\b(\d{2})\s+(\d{2})\s+season\b/i, '$1/$2 season') };
  const t = norm(p.title);
  if (NOT_A_SHIRT.test(t) || /overshirt|t-shirt|tshirt/.test(t) || KIDS_TAG.test(tags)) return null;
  if (store.id === 'prodirect' && !/subtype_shirts/.test(tags)) return null;
  if (/goatskins/i.test(p.vendor)) return null; // host-city box sets, not team kits

  // Team: title first, then a store-provided "Team" option (resale stores)
  let team = findTeam(p.title);
  if (!team) {
    const ti = p.options?.findIndex(o => /team/i.test(o.name ?? o));
    const raw = ti >= 0 ? p.variants[0]?.[`option${ti + 1}`] : null;
    if (raw && !/clubs|zone|other|international/i.test(raw)) team = findTeam(raw);
  }
  if (!team && store.team) team = findTeam(store.team);
  if (!team) return null;

  if (store.onlyLeague && team.league !== store.onlyLeague) return null;
  let season = seasonOf(t);
  if (!season && store.official) season = { label: 'Current', start: CURRENT_FROM + 1 };
  if (!season) return null;
  const era = season.start >= CURRENT_FROM && season.label !== 'Heritage' ? 'current' : 'classic';
  const fit = word("women'?s|womens|ladies|mujer|donna|frauen|damen").test(t) && !/women'?s team/.test(t) ? 'Women' : 'Men';
  const kit = kitOf(t);
  const edition = editionOf(t, team.alias);

  let version, condition = 'New';
  const isPlayerSpec = word('authentic|match|player issue|player version|player edition|dri-fit adv|vapor|heat\\.rdy|pro').test(t);
  if (store.kind === 'unofficial') {
    version = 'Unofficial';
  } else if (store.kind === 'resale') {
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
  // No shirt sells for under ~$5 (₹420); cheaper items are accessories that slipped past the title filter.
  if (cheapest.price * fx < 5) return null;
  const rrpLocal = Math.max(cheapest.price, cheapest.cmp || 0);

  return {
    // "1998", "1998/99" and "Current" (club stores) for the same start year are the same shirt: one page
    key: [team.name, edition ? `Special:${edition}` : kit, /^(\d{4}(\/\d{2})?|Current)$/.test(season.label) ? `Y${season.start}` : season.label, fit].join('|'),
    team, season, era, fit, kit: edition ? 'Special' : kit, edition,
    offer: {
      storeId: store.id,
      handle: p.handle,
      url: p.url ?? `https://${store.publicHost ?? store.host}/products/${p.handle}`,
      title: p.title,
      version, condition,
      licensed: store.licensed !== false,
      style: store.licensed === false ? (isPlayerSpec ? 'Player-style' : 'Fan-style') : undefined,
      brand: brandOf(p.vendor, p.title),
      currency: store.currency,
      priceLocal: cheapest.price,
      rrpLocal,
      price: +(cheapest.price * fx).toFixed(2),
      rrp: +(rrpLocal * fx).toFixed(2),
      onSale: rrpLocal > cheapest.price * 1.04,
      sizes,
      inStock: avail.length > 0,
      printing: printingOf(p.title) ?? (/^([^|]{3,30}) \| /.test(p.title) && !/^(custom|signed)\b/i.test(p.title) ? titleCase(p.title.split(' | ')[0].toLowerCase()) : null),
      image: sharpImages(p.images)[0] ?? null,
      images: sharpImages(p.images).slice(0, 6),
      imgW: Math.min(...(p.images ?? []).slice(0, 2).map(i => i.width || 0), 99999) || 0,
      checked: p.checked ?? null,
    },
  };
}

/** Photos at least MIN_PHOTO px wide (unknown sizes are kept), so the gallery never shows blurry, upscaled images. */
const MIN_PHOTO = 700;
function sharpImages(images = []) {
  return images.filter(i => i?.src && (i.width == null || i.width >= MIN_PHOTO)).map(i => cleanImg(i.src));
}
// Full-resolution image URL without size parameters; the site requests the size it needs.
const cleanImg = u => (/cdn\.shopify|\/cdn\/shop\//.test(u) ? u.split('?')[0] : u);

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
    const sources = store.source === 'woo'
      ? [{ label: 'store api', load: () => wooProducts(store) }]
      : store.source === 'jsonld'
      ? store.pages.map(([path, n]) => ({ label: path, load: () => jsonLdProducts(store, path, n) }))
      : (store.collections ?? []).map(c => {
          const { handle, pages } = typeof c === 'string' ? { handle: c, pages: MAX_PAGES } : c;
          return { label: handle ?? 'all products', load: () => collectionProducts(store, handle, pages) };
        });
    for (const { label: handle, load } of sources) {
      const products = await load();
      for (const p of products) {
        if (seen.has(p.id)) continue;
        seen.add(p.id);
        const parsed = parseProduct(store, p);
        if (!parsed) continue;
        kept++;
        let g = groups.get(parsed.key);
        if (!g) groups.set(parsed.key, g = { ...parsed, offers: [], labels: {} });
        g.offers.push(parsed.offer); g.labels[parsed.season.label] = (g.labels[parsed.season.label] || 0) + 1;
      }
      console.log(`   ${handle}: ${products.length} products`);
    }
    storeStats[store.id] = { scanned: seen.size, listed: kept };
    for (const handle of store.bestSellers ?? []) {
      const products = await collectionProducts(store, handle, 1);
      bestLists.push({ storeId: store.id, kind: 'list', handle, handles: products.map(p => p.handle), parsed: products.map(p => parseProduct(store, p)) });
    }
    if (store.salesRank) {
      // WooCommerce 'popularity' = products ordered by their recorded total sales
      const products = await wooProducts(store, { orderby: 'popularity', pages: 1, perPage: 60 });
      bestLists.push({ storeId: store.id, kind: 'sales', handle: 'popularity', handles: products.map(p => p.handle), parsed: products.map(p => parseProduct(store, p)) });
    }
  }

  // Hand-checked listings
  const manual = await manualListings();
  for (const ms of manual.stores ?? []) STORES.push({ ...ms, kind: ms.kind ?? 'retail', manual: true });
  for (const l of manual.listings ?? []) {
    const store = STORES.find(s => s.id === l.storeId);
    if (!store) { console.warn(`  ! manual listing for unknown store ${l.storeId}`); continue; }
    const sizes = l.sizes ?? [];
    const parsed = parseProduct({ ...store, currency: l.currency ?? store.currency }, {
      id: l.url, title: l.title, handle: l.url, url: l.url, vendor: l.brand ?? '', tags: '', checked: l.checked,
      options: sizes.length ? [{ name: 'Size' }] : [], images: l.image ? [{ src: l.image }] : [],
      variants: sizes.length ? sizes.map(z => ({ option1: z, price: String(l.price), compare_at_price: l.rrp ? String(l.rrp) : null, available: l.inStock !== false }))
        : [{ price: String(l.price), compare_at_price: l.rrp ? String(l.rrp) : null, available: l.inStock !== false }],
    });
    if (!parsed) { console.warn(`  ! could not parse manual listing: ${l.title}`); continue; }
    if (l.version) parsed.offer.version = l.version;
    let g = groups.get(parsed.key);
    if (!g) groups.set(parsed.key, g = { ...parsed, offers: [], labels: {} });
    g.offers.push(parsed.offer); g.labels[parsed.season.label] = (g.labels[parsed.season.label] || 0) + 1;
  }

  // Build jerseys
  const today = new Date().toISOString().slice(0, 10);
  let history = {};
  try { history = JSON.parse(await readFile(HISTORY, 'utf8')); } catch { /* first run */ }

  const jerseys = [];
  const keyToId = new Map();
  for (const g of groups.values()) {
    // season label: the most-used one, preferring the "1998/99" form, never "Current" when a real one exists
    const lbl = Object.entries(g.labels).sort((a, b) => ((b[0] !== 'Current') - (a[0] !== 'Current')) ||
      (b[0].includes('/') - a[0].includes('/')) || (b[1] - a[1]))[0][0];
    g.season = { ...g.season, label: lbl };
    const offers = g.offers.sort((a, b) => (b.inStock - a.inStock) || a.price - b.price);
    const inStock = offers.filter(o => o.inStock);
    const pool = inStock.length ? inStock : offers;
    // Brand from licensed listings (copies often carry no or wrong brand info)
    const brandCounts = {};
    const brandSrc = offers.filter(o => o.licensed && o.brand !== 'Other');
    for (const o of (brandSrc.length ? brandSrc : offers)) brandCounts[o.brand] = (brandCounts[o.brand] || 0) + 1;
    const brand = Object.entries(brandCounts).sort((a, b) => b[1] - a[1])[0][0];
    const id = slug(`${g.team.name}-${g.edition ?? g.kit}-${g.season.label}-${g.fit === 'Women' ? 'womens' : ''}`);
    keyToId.set(g.key, id);
    const minPrice = Math.min(...pool.map(o => o.price));
    // Daily lowest-price history, accumulated across runs
    const h = history[id] ?? [];
    if (!h.length || h[h.length - 1][0] !== today) h.push([today, minPrice]); else h[h.length - 1][1] = minPrice;
    history[id] = h.slice(-120);

    jerseys.push({
      id, team: g.team.name, league: g.team.league, national: g.team.national, colors: g.team.colors,
      kit: g.kit, season: g.season.label, seasonStart: g.season.start, era: g.era, fit: g.fit, brand,
      title: `${g.team.name} ${g.edition ?? g.kit} ${g.season.label}${g.fit === 'Women' ? " (Women's)" : ''}`,
      edition: g.edition ?? null,
      ...(() => {
        // Photo plan: official (licensed) photos first, sharpest listing first. Gaps are filled later
        // (post-pass) from other listings of the same jersey, up to 5 photos.
        const rankOf = o => (o.licensed ? 0 : (STORES.find(st => st.id === o.storeId)?.sellerPhotos ?? 99));
        const withPics = [...offers].filter(o => (o.images.length || o.image) && rankOf(o) < 99);
        const lic = withPics.filter(o => o.licensed).sort((a, b) =>
          (Math.min(b.imgW, 1600) - Math.min(a.imgW, 1600)) || (b.images.length - a.images.length) || (b.inStock - a.inStock));
        const images = [], sources = [];
        for (const o of lic) {
          for (const u of (o.images.length ? o.images : [o.image])) if (u && !images.includes(u) && images.length < 5) { images.push(u); sources.push({ storeId: o.storeId, official: true }); }
          if (images.length >= 5) break;
        }
        const sellers = withPics.filter(o => !o.licensed).sort((a, b) => rankOf(a) - rankOf(b) || (b.images.length - a.images.length));
        return { image: images[0] ?? null, images, imageSources: sources,
          _fill: images.length < 5 ? sellers.map(o => ({ storeId: o.storeId, images: o.images.length ? o.images : [o.image] })) : null };
      })(),
      offers: offers.map(({ handle, images, imgW, ...o }) => ({ ...o, handle, image: o.licensed ? o.image : null })),
      minPrice, maxPrice: Math.max(...pool.map(o => o.price)),
      storeCount: new Set(offers.map(o => o.storeId)).size,
      inStock: inStock.length > 0,
      history: history[id],
      bestSeller: null,
    });
  }

  // Fill galleries to 5 photos with the selling shops' own photos. Their feeds don't report sizes, so
  // each photo is measured first: >= 600px short side, or >= 400px while the jersey has fewer than 3 photos.
  const needy = jerseys.filter(j => j._fill?.length);
  let measured = 0, added = 0;
  // sizes are cached between runs (data/image-sizes.json); failed checks are retried with a pause
  const SIZE_CACHE = new URL('../data/image-sizes.json', import.meta.url);
  let sizeCache = {};
  try { sizeCache = JSON.parse(fs.readFileSync(SIZE_CACHE, 'utf8')); } catch {}
  const sizeOf = async u => {
    if (sizeCache[u]) return { w: sizeCache[u][0], h: sizeCache[u][1] };
    for (let attempt = 0; attempt < 3; attempt++) {
      const sz = await probeImageSize(u); measured++;
      if (sz?.w && sz?.h) { sizeCache[u] = [sz.w, sz.h]; return sz; }
      await sleep(1500 * (attempt + 1));
    }
    return null;
  };
  await mapLimit(needy, 4, async j => {
    const pending = [];
    for (const cand of j._fill.slice(0, 8)) for (const u of cand.images.slice(0, 5)) if (!j.images.includes(u)) pending.push({ u, storeId: cand.storeId });
    const small = [];
    for (const { u, storeId } of pending) {
      if (j.images.length >= 5) break;
      const sz = await sizeOf(u);
      if (!sz) continue;
      const min = Math.min(sz.w, sz.h);
      if (min >= 600) { j.images.push(u); j.imageSources.push({ storeId, official: false, px: min }); added++; }
      else if (min >= 400) small.push({ u, storeId, px: min });
    }
    // smaller photos (400-599px, AI-upscaled later) only while the gallery has fewer than 3
    for (const x of small.sort((a, b) => b.px - a.px)) {
      if (j.images.length >= 3) break;
      j.images.push(x.u); j.imageSources.push({ storeId: x.storeId, official: false, px: x.px }); added++;
    }
    j.image = j.images[0] ?? null;
  });
  const live = new Set(jerseys.flatMap(j => j._fill?.flatMap(c => c.images) ?? []));
  fs.writeFileSync(SIZE_CACHE, JSON.stringify(Object.fromEntries(Object.entries(sizeCache).filter(([u]) => live.has(u)))));
  for (const j of jerseys) {
    delete j._fill;
    j.photoSource = j.imageSources[0] ? (j.imageSources[0].official ? 'official' : 'seller') : null;
    j.photoStore = j.imageSources[0]?.storeId ?? null;
  }
  console.log(`  photos: measured ${measured} seller images, added ${added}; ${jerseys.filter(j => j.images.length >= 4).length}/${jerseys.length} jerseys have 4+ photos`);

  // Best sellers: reciprocal rank across real sales rankings (WooCommerce shops' recorded
  // total sales) and stores' own curated best-seller lists (weighted half).
  const byKey = new Map(jerseys.map(j => [j.id, j]));
  const idOf = parsed => parsed && keyToId.get(parsed.key);
  for (const list of bestLists) {
    let rank = 0;
    const seen = new Set();
    const weight = list.kind === 'sales' ? 1 : 0.5;
    for (const parsed of list.parsed) {
      const j = parsed && byKey.get(idOf(parsed));
      if (!j || seen.has(j.id)) continue; // a jersey counts once per list (fan + player listings)
      seen.add(j.id);
      rank++;
      j.bestSeller ??= { score: 0, lists: [] };
      j.bestSeller.score += weight / rank;
      j.bestSeller.lists.push({ storeId: list.storeId, rank, kind: list.kind });
    }
  }

  jerseys.sort((a, b) => (b.bestSeller?.score ?? 0) - (a.bestSeller?.score ?? 0) || b.storeCount - a.storeCount || a.minPrice - b.minPrice);

  const catalog = {
    generatedAt: new Date().toISOString(),
    bestSellerSources: bestLists.map(l => ({ storeId: l.storeId, kind: l.kind })),
    fxToUSD: FX_TO_USD,
    stores: STORES.map(({ collections, bestSellers, pages, source, ...s }) => ({ ...s, url: s.url ?? `https://${s.publicHost ?? s.host}`, ...storeStats[s.id] })),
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
