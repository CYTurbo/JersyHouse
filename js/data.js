/* ==========================================================================
   Jersey House — catalogue loader
   --------------------------------------------------------------------------
   Real listings come from data/catalog.json, built by
   scripts/fetch-catalog.mjs from the stores' public product feeds.
   ========================================================================== */

let raw = globalThis.__CATALOG__ ?? null;
export let LOAD_ERROR = null;
if (!raw) {
  try {
    const res = await fetch('data/catalog.json', { cache: 'no-cache' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    raw = await res.json();
  } catch (e) {
    LOAD_ERROR = e;
    raw = { generatedAt: null, stores: [], jerseys: [] };
  }
}

export const META = { generatedAt: raw.generatedAt, fx: raw.fxToUSD, bestSellerSources: raw.bestSellerSources ?? [] };

/* Optional pre-packed photos for sandboxed previews that can't load images from
   store websites. Fronts load in the background, chunk by chunk; backs (for the
   the gallery) load when a jersey is opened. Each loaded chunk fires 'jh:thumbs'. */
const PACK = globalThis.__THUMB_PACK__;
const loadedChunks = new Map();
function loadChunk(kind, idx) {
  const key = `${kind}${idx}`;
  if (!loadedChunks.has(key)) {
    loadedChunks.set(key, fetch(PACK[kind].files[idx]).then(r => r.json()).then(map => {
      for (const j of raw.jerseys) {
        if (!map[j.id]) continue;
        if (kind === 'front') { j.image = map[j.id]; j.images = [map[j.id], ...(j.images.slice(1))]; }
        else {
          const g = map[j.id];
          j.images = [j.image, ...(g.images ?? [])].filter(Boolean);
          if (g.iconic && j.iconic) j.iconic = { ...j.iconic, src: g.iconic };
        }
      }
      globalThis.dispatchEvent(new CustomEvent('jh:thumbs', { detail: { kind, ids: Object.keys(map) } }));
    }).catch(() => {}));
  }
  return loadedChunks.get(key);
}
if (PACK) {
  for (const j of raw.jerseys) { j.image = null; j.images = []; if (j.iconic) j.iconic = { ...j.iconic, src: null }; }
  (async () => { for (let i = 0; i < PACK.front.files.length; i++) await loadChunk('front', i); })();
}
/** Make sure a jersey's full photo gallery is available (preview only). */
export function ensureGallery(id) {
  if (!PACK?.gallery) return Promise.resolve();
  const idx = PACK.gallery.map[id];
  return idx == null ? Promise.resolve() : loadChunk('gallery', idx);
}
export const THUMBS_READY = Promise.resolve(false);

const TONES = ['#d9c08a', '#7fd49a', '#8ab4ff', '#e9a8c9', '#f2b66d', '#c9a3ff', '#9fd8d4'];
export const STORES = raw.stores.map((s, i) => ({ ...s, tone: TONES[i % TONES.length] }));
export const STORE_BY_ID = Object.fromEntries(STORES.map(s => [s.id, s]));
export const CATALOG = raw.jerseys;

const LEAGUE_ORDER = ['Premier League', 'La Liga', 'Serie A', 'Bundesliga', 'Ligue 1', 'International', 'Indian Super League', 'Championship',
  'Scottish Premiership', 'Eredivisie', 'Primeira Liga', 'MLS', 'Saudi Pro League', 'South America'];
const present = new Set(CATALOG.map(j => j.league));
export const LEAGUES = [...LEAGUE_ORDER.filter(l => present.has(l)), ...[...present].filter(l => !LEAGUE_ORDER.includes(l))];

const brandCounts = {};
for (const j of CATALOG) brandCounts[j.brand] = (brandCounts[j.brand] || 0) + 1;
export const BRANDS = Object.entries(brandCounts).filter(([b]) => b !== 'Other').sort((a, b) => b[1] - a[1]).map(([b]) => b);
export const TEAMS_LIST = [...new Set(CATALOG.map(j => j.team))].sort((a, b) => a.localeCompare(b));
export const KIT_TYPES = ['Home', 'Away', 'Third', 'Fourth', 'Goalkeeper', 'Special'].filter(k => CATALOG.some(j => j.kit === k));
export const SIZES = ['XS', 'S', 'M', 'L', 'XL', '2XL', '3XL', '4XL'];

export const VERSION_INFO = {
  Player:  { label: 'Player / Authentic', short: 'Player',  blurb: 'Same spec as worn on the pitch. Lighter, tighter, more breathable.' },
  Fan:     { label: 'Fan / Stadium',      short: 'Fan',     blurb: 'Built for the stands. Heavier fabric, roomier cut, usually an embroidered crest.' },
  Retro:   { label: 'Retro reissue',      short: 'Retro',   blurb: 'Brand-new remakes of classic kits, sold by official licence holders.' },
  Vintage: { label: 'Vintage original',   short: 'Vintage', blurb: 'The original shirt from that season, sourced and condition-checked by a specialist.' },
  Unofficial: { label: 'Unofficial copy', short: 'Copy', blurb: 'An unlicensed replica. Not made or approved by the club or kit brand; quality, fit and materials vary.' },
};

/* Typical build spec by brand — general product knowledge, not per-listing data. */
export const QUALITY = {
  adidas: {
    Player: { tech: 'HEAT.RDY', fit: 'Slim, athletic', crest: 'Heat-applied', weight: '~140 g' },
    Fan:    { tech: 'AEROREADY', fit: 'Regular', crest: 'Embroidered / woven', weight: '~175 g' },
  },
  Nike: {
    Player: { tech: 'Dri-FIT ADV', fit: 'Slim, athletic', crest: 'Heat-applied', weight: '~135 g' },
    Fan:    { tech: 'Dri-FIT', fit: 'Standard', crest: 'Embroidered', weight: '~170 g' },
  },
  Puma: {
    Player: { tech: 'ULTRAWEAVE', fit: 'Slim, athletic', crest: 'Heat-applied', weight: '~130 g' },
    Fan:    { tech: 'dryCELL', fit: 'Regular', crest: 'Embroidered / woven', weight: '~165 g' },
  },
  'New Balance': {
    Player: { tech: 'NB Dry', fit: 'Slim', crest: 'Heat-applied', weight: '~145 g' },
    Fan:    { tech: 'NB Dry', fit: 'Athletic', crest: 'Embroidered', weight: '~175 g' },
  },
};
export const GENERIC_QUALITY = {
  Player:  { tech: 'Lightweight performance knit', fit: 'Slim', crest: 'Usually heat-applied', weight: 'Light' },
  Fan:     { tech: 'Standard polyester', fit: 'Regular', crest: 'Usually embroidered', weight: 'Medium' },
  Retro:   { tech: 'Period-style fabric', fit: 'Relaxed, period-correct', crest: 'Embroidered', weight: 'Medium–heavy' },
  Unofficial: { tech: 'Varies by seller', fit: 'Varies; check the seller’s size chart', crest: 'Varies (printed or embroidered)', weight: 'Varies' },
  Vintage: { tech: 'Original fabric of its era', fit: 'Era-dependent (90s shirts run large)', crest: 'As originally made', weight: 'Varies' },
};

export const CURRENCIES = {
  USD: { rate: 1, locale: 'en-US', digits: 2 },
  EUR: { rate: 1 / (raw.fxToUSD?.EUR || 1.08), locale: 'de-DE', digits: 2 },
  GBP: { rate: 1 / (raw.fxToUSD?.GBP || 1.27), locale: 'en-GB', digits: 2 },
  INR: { rate: 1 / (raw.fxToUSD?.INR || 1 / 84.5), locale: 'en-IN', digits: 0 },
};
