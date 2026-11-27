/* ==========================================================================
   Jersey House — catalogue data
   --------------------------------------------------------------------------
   Everything here is SAMPLE data, generated deterministically so the UI can
   be developed before real store feeds are connected. Swap `buildCatalog()`
   for a fetch against your aggregation API when it exists; the rest of the
   app only depends on the shapes documented below.
   ========================================================================== */

/** Deterministic PRNG so the catalogue is identical on every load. */
function mulberry32(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hashString(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

/* --------------------------------------------------------------------------
   Stores (fictional retailers used for the demo)
   -------------------------------------------------------------------------- */
export const STORES = [
  { id: 'clubstore', name: 'Official Club Store', short: 'Club Store', rating: 4.9, reviews: 18420, type: 'Official club retailer',
    shipping: 7.99, freeOver: 120, delivery: [3, 6], returns: 30, priceFactor: 1.04, verified: true, tone: '#d9c08a',
    perks: ['Printing at source', 'Guaranteed authentic'] },
  { id: 'pitchside', name: 'Pitchside Supply', short: 'Pitchside', rating: 4.8, reviews: 9312, type: 'Authorised retailer',
    shipping: 4.99, freeOver: 80, delivery: [2, 4], returns: 30, priceFactor: 0.97, verified: true, tone: '#7fd49a',
    perks: ['Free returns', 'Price-match'] },
  { id: 'kitroom', name: 'The Kit Room', short: 'Kit Room', rating: 4.6, reviews: 6120, type: 'Authorised retailer',
    shipping: 5.99, freeOver: 100, delivery: [3, 5], returns: 28, priceFactor: 0.95, verified: true, tone: '#8ab4ff',
    perks: ['Name & number service'] },
  { id: 'terrace', name: 'Terrace & Co.', short: 'Terrace & Co.', rating: 4.7, reviews: 3870, type: 'Boutique · curated',
    shipping: 9.99, freeOver: 150, delivery: [4, 7], returns: 21, priceFactor: 1.02, verified: true, tone: '#e9a8c9',
    perks: ['Gift wrapping', 'Hand-checked stock'] },
  { id: 'matchday', name: 'Matchday Depot', short: 'Matchday', rating: 4.2, reviews: 22104, type: 'Discount retailer',
    shipping: 3.99, freeOver: 60, delivery: [5, 9], returns: 14, priceFactor: 0.86, verified: true, tone: '#f2b66d',
    perks: ['Lowest-price focus'] },
  { id: 'golazo', name: 'Golazo Store', short: 'Golazo', rating: 4.5, reviews: 5402, type: 'Authorised retailer',
    shipping: 6.49, freeOver: 90, delivery: [3, 6], returns: 30, priceFactor: 0.93, verified: true, tone: '#c9a3ff',
    perks: ['Student discount'] },
  { id: 'northbank', name: 'Northbank Classics', short: 'Northbank', rating: 4.4, reviews: 2210, type: 'Retro & pre-owned specialist',
    shipping: 5.49, freeOver: 110, delivery: [4, 8], returns: 14, priceFactor: 0.9, verified: true, tone: '#9fd8d4',
    perks: ['Condition graded', 'Vintage authentication'] },
];
export const STORE_BY_ID = Object.fromEntries(STORES.map(s => [s.id, s]));

/* --------------------------------------------------------------------------
   Build quality reference — what you actually get per brand & version
   -------------------------------------------------------------------------- */
export const QUALITY = {
  adidas: {
    Player: { tech: 'HEAT.RDY', fit: 'Slim, athletic', crest: 'Heat-applied, lightweight', weight: 140, fabric: '100% recycled polyester, engineered knit', score: 5 },
    Fan:    { tech: 'AEROREADY', fit: 'Regular, relaxed', crest: 'Embroidered / woven', weight: 175, fabric: '100% recycled polyester, piqué', score: 4 },
  },
  Nike: {
    Player: { tech: 'Dri-FIT ADV', fit: 'Slim, athletic', crest: 'Heat-applied, lightweight', weight: 135, fabric: '100% recycled polyester, zoned mesh', score: 5 },
    Fan:    { tech: 'Dri-FIT', fit: 'Standard', crest: 'Embroidered', weight: 170, fabric: '100% recycled polyester, double knit', score: 4 },
  },
  Puma: {
    Player: { tech: 'ULTRAWEAVE', fit: 'Slim, athletic', crest: 'Heat-applied', weight: 130, fabric: 'Recycled polyester, ultralight weave', score: 5 },
    Fan:    { tech: 'dryCELL', fit: 'Regular', crest: 'Embroidered / woven', weight: 165, fabric: '100% recycled polyester', score: 4 },
  },
  'New Balance': {
    Player: { tech: 'NB Dry', fit: 'Slim', crest: 'Heat-applied', weight: 145, fabric: 'Recycled polyester, mapped ventilation', score: 5 },
    Fan:    { tech: 'NB Dry', fit: 'Athletic', crest: 'Embroidered', weight: 175, fabric: 'Recycled polyester', score: 4 },
  },
  Retro: {
    Retro:  { tech: 'Reissue', fit: 'Boxy, period-correct', crest: 'Embroidered', weight: 210, fabric: 'Cotton-feel polyester, heavyweight', score: 4 },
  },
};

export const VERSION_INFO = {
  Player: { label: 'Player version', short: 'Player', blurb: 'Identical to what is worn on the pitch. Lighter, tighter, more breathable.' },
  Fan:    { label: 'Fan / Stadium',  short: 'Fan',    blurb: 'Built for the stands. Heavier fabric, roomier cut, embroidered crest.' },
  Retro:  { label: 'Retro reissue',  short: 'Retro',  blurb: 'Classic kits remade or sourced pre-owned and condition graded.' },
};

export const SIZES = ['XS', 'S', 'M', 'L', 'XL', '2XL', '3XL'];
export const KIT_TYPES = ['Home', 'Away', 'Third', 'Goalkeeper'];

/* --------------------------------------------------------------------------
   Clubs & national teams.  Colour + pattern drive the rendered kit art.
   pattern: solid | stripes | hoops | sash | halves | pinstripe | gradient
            | sleeves | chevron | band
   -------------------------------------------------------------------------- */
const K = (p, s, t, pattern = 'solid') => ({ p, s, t, pattern });

const TEAMS = [
  // Premier League
  { name: 'Arsenal', crest: 'AFC', league: 'Premier League', brand: 'adidas', kits: { Home: K('#db0007', '#ffffff', '#9c824a', 'sleeves'), Away: K('#1c2a4a', '#e6c46b', '#ffffff', 'chevron'), Third: K('#e9e4d4', '#16325c', '#c8102e') } },
  { name: 'Chelsea', crest: 'CFC', league: 'Premier League', brand: 'Nike', kits: { Home: K('#034694', '#ffffff', '#dba111'), Away: K('#f5f0e1', '#034694', '#c9a227', 'pinstripe'), Third: K('#0b0b0b', '#9b7bff', '#ffffff', 'gradient') } },
  { name: 'Liverpool', crest: 'LFC', league: 'Premier League', brand: 'adidas', kits: { Home: K('#c8102e', '#f6eb61', '#ffffff'), Away: K('#f4f1ea', '#c8102e', '#0b0b0b', 'band'), Third: K('#0f3d34', '#e6b8b0', '#ffffff', 'chevron') } },
  { name: 'Manchester City', crest: 'MCFC', league: 'Premier League', brand: 'Puma', kits: { Home: K('#6cabdd', '#ffffff', '#1c2c5b'), Away: K('#1c2c5b', '#6cabdd', '#e6e6e6', 'gradient'), Third: K('#f2ede0', '#6cabdd', '#1c2c5b', 'pinstripe') } },
  { name: 'Manchester United', crest: 'MUFC', league: 'Premier League', brand: 'adidas', kits: { Home: K('#da291c', '#ffffff', '#0b0b0b'), Away: K('#f0ebe0', '#da291c', '#0b0b0b', 'chevron'), Third: K('#14182a', '#fbe122', '#da291c', 'band') } },
  { name: 'Tottenham Hotspur', crest: 'THFC', league: 'Premier League', brand: 'Nike', kits: { Home: K('#ffffff', '#132257', '#132257'), Away: K('#132257', '#9fe2bf', '#ffffff', 'gradient'), Third: K('#2b2b2b', '#e6dccb', '#c8b28a', 'pinstripe') } },
  { name: 'Newcastle United', crest: 'NUFC', league: 'Premier League', brand: 'adidas', kits: { Home: K('#0b0b0b', '#ffffff', '#41b6e6', 'stripes'), Away: K('#2a5a3a', '#f4e7c4', '#ffffff'), Third: K('#41b6e6', '#0b0b0b', '#ffffff', 'band') } },
  { name: 'Aston Villa', crest: 'AVFC', league: 'Premier League', brand: 'adidas', kits: { Home: K('#670e36', '#95bfe5', '#f1c40f', 'sleeves'), Away: K('#f4f2ec', '#670e36', '#95bfe5'), Third: K('#95bfe5', '#670e36', '#ffffff', 'chevron') } },

  // La Liga
  { name: 'Real Madrid', crest: 'RMCF', league: 'La Liga', brand: 'adidas', kits: { Home: K('#ffffff', '#c8a951', '#1b2a6b'), Away: K('#1b2a6b', '#c8a951', '#ffffff', 'pinstripe'), Third: K('#e8d7c3', '#0b0b0b', '#c8a951', 'gradient') } },
  { name: 'FC Barcelona', crest: 'FCB', league: 'La Liga', brand: 'Nike', kits: { Home: K('#a50044', '#004d98', '#edbb00', 'stripes'), Away: K('#f2d16b', '#a50044', '#004d98'), Third: K('#5ee0b7', '#0b1d3a', '#ffffff', 'gradient') } },
  { name: 'Atlético Madrid', crest: 'ATM', league: 'La Liga', brand: 'Nike', kits: { Home: K('#cb3524', '#ffffff', '#272e61', 'stripes'), Away: K('#272e61', '#cb3524', '#ffffff', 'band'), Third: K('#ecdfc8', '#cb3524', '#272e61') } },
  { name: 'Real Betis', crest: 'RBB', league: 'La Liga', brand: 'Nike', kits: { Home: K('#00954c', '#ffffff', '#ffffff', 'stripes'), Away: K('#1a1a1a', '#00954c', '#ffffff'), Third: K('#f5e6b8', '#00954c', '#1a1a1a', 'sash') } },

  // Serie A
  { name: 'Juventus', crest: 'JUV', league: 'Serie A', brand: 'adidas', kits: { Home: K('#0b0b0b', '#ffffff', '#d4af37', 'stripes'), Away: K('#f2c6cf', '#0b0b0b', '#ffffff'), Third: K('#1a2b4c', '#d4af37', '#ffffff', 'chevron') } },
  { name: 'Inter Milan', crest: 'INT', league: 'Serie A', brand: 'Nike', kits: { Home: K('#0068a8', '#0b0b0b', '#d4af37', 'stripes'), Away: K('#ffffff', '#0068a8', '#0b0b0b', 'sash'), Third: K('#1e1e1e', '#5ac8fa', '#ffffff', 'gradient') } },
  { name: 'AC Milan', crest: 'ACM', league: 'Serie A', brand: 'Puma', kits: { Home: K('#c8102e', '#0b0b0b', '#ffffff', 'stripes'), Away: K('#f7f5ef', '#c8102e', '#0b0b0b', 'band'), Third: K('#2a2a2a', '#e5c27a', '#c8102e', 'pinstripe') } },
  { name: 'SSC Napoli', crest: 'SSCN', league: 'Serie A', brand: 'Puma', kits: { Home: K('#12a0d7', '#ffffff', '#003c82'), Away: K('#f4f4f4', '#12a0d7', '#003c82', 'chevron'), Third: K('#0e1a2b', '#12a0d7', '#e6e6e6', 'gradient') } },

  // Bundesliga
  { name: 'Bayern Munich', crest: 'FCB', league: 'Bundesliga', brand: 'adidas', kits: { Home: K('#dc052d', '#ffffff', '#0066b2', 'band'), Away: K('#f4f1e8', '#dc052d', '#0066b2'), Third: K('#0b0b0b', '#dc052d', '#ffffff', 'chevron') } },
  { name: 'Borussia Dortmund', crest: 'BVB', league: 'Bundesliga', brand: 'Puma', kits: { Home: K('#fde100', '#0b0b0b', '#0b0b0b', 'chevron'), Away: K('#0b0b0b', '#fde100', '#ffffff'), Third: K('#e8e6df', '#0b0b0b', '#fde100', 'pinstripe') } },
  { name: 'Bayer Leverkusen', crest: 'B04', league: 'Bundesliga', brand: 'New Balance', kits: { Home: K('#e32221', '#0b0b0b', '#ffffff', 'halves'), Away: K('#f2f2f2', '#e32221', '#0b0b0b'), Third: K('#0b0b0b', '#e32221', '#ffffff', 'gradient') } },

  // Ligue 1
  { name: 'Paris Saint-Germain', crest: 'PSG', league: 'Ligue 1', brand: 'Nike', kits: { Home: K('#004170', '#da291c', '#ffffff', 'band'), Away: K('#f6f4ef', '#004170', '#da291c', 'band'), Third: K('#1a1a1a', '#d6b56b', '#ffffff', 'gradient') } },
  { name: 'Olympique de Marseille', crest: 'OM', league: 'Ligue 1', brand: 'Puma', kits: { Home: K('#ffffff', '#2faee0', '#c9a227'), Away: K('#2faee0', '#ffffff', '#0b2240', 'chevron'), Third: K('#0b2240', '#2faee0', '#ffffff', 'pinstripe') } },

  // Rest of world
  { name: 'Celtic', crest: 'CFC', league: 'Scottish Premiership', brand: 'adidas', kits: { Home: K('#018749', '#ffffff', '#ffffff', 'hoops'), Away: K('#0b0b0b', '#c9a227', '#018749'), Third: K('#f2e9d0', '#018749', '#0b0b0b', 'pinstripe') } },
  { name: 'Inter Miami', crest: 'IMCF', league: 'MLS', brand: 'adidas', kits: { Home: K('#f7b5cd', '#0b0b0b', '#0b0b0b'), Away: K('#231f20', '#f7b5cd', '#ffffff', 'band'), Third: K('#ffffff', '#f7b5cd', '#231f20', 'chevron') } },
  { name: 'Al Nassr', crest: 'NSR', league: 'Saudi Pro League', brand: 'adidas', kits: { Home: K('#fdd200', '#1e3c8c', '#1e3c8c'), Away: K('#1e3c8c', '#fdd200', '#ffffff', 'gradient'), Third: K('#f2f2f2', '#1e3c8c', '#fdd200', 'sash') } },

  // National teams — World Cup 2026
  { name: 'Argentina', crest: 'AFA', league: 'International', national: true, brand: 'adidas', kits: { Home: K('#75aadb', '#ffffff', '#0b0b0b', 'stripes'), Away: K('#1b1f3b', '#75aadb', '#d4af37', 'chevron') } },
  { name: 'Brazil', crest: 'CBF', league: 'International', national: true, brand: 'Nike', kits: { Home: K('#fedf00', '#009b3a', '#002776'), Away: K('#002776', '#fedf00', '#009b3a', 'gradient') } },
  { name: 'France', crest: 'FFF', league: 'International', national: true, brand: 'Nike', kits: { Home: K('#21304d', '#c8a951', '#ffffff'), Away: K('#f4f2ec', '#21304d', '#ed2939', 'pinstripe') } },
  { name: 'England', crest: 'ENG', league: 'International', national: true, brand: 'Nike', kits: { Home: K('#ffffff', '#1d2c5e', '#cf142b'), Away: K('#a6192e', '#1d2c5e', '#ffffff', 'gradient') } },
  { name: 'Germany', crest: 'DFB', league: 'International', national: true, brand: 'adidas', kits: { Home: K('#ffffff', '#0b0b0b', '#dd0000', 'band'), Away: K('#2c1b47', '#e86fb0', '#ffffff', 'gradient') } },
  { name: 'Spain', crest: 'RFEF', league: 'International', national: true, brand: 'adidas', kits: { Home: K('#c60b1e', '#ffc400', '#14213d'), Away: K('#f2ead8', '#c60b1e', '#ffc400', 'chevron') } },
  { name: 'Portugal', crest: 'FPF', league: 'International', national: true, brand: 'Puma', kits: { Home: K('#a4161a', '#006600', '#e6c35c', 'halves'), Away: K('#f3efe2', '#006600', '#a4161a', 'sash') } },
  { name: 'Italy', crest: 'FIGC', league: 'International', national: true, brand: 'adidas', kits: { Home: K('#0b4ea2', '#ffffff', '#d4af37'), Away: K('#ffffff', '#0b4ea2', '#009246', 'band') } },
  { name: 'Netherlands', crest: 'KNVB', league: 'International', national: true, brand: 'Nike', kits: { Home: K('#f36c21', '#1d2c5e', '#ffffff'), Away: K('#1d2c5e', '#f36c21', '#ffffff', 'chevron') } },
  { name: 'Japan', crest: 'JFA', league: 'International', national: true, brand: 'adidas', kits: { Home: K('#0b1f5c', '#ffffff', '#c8102e', 'chevron'), Away: K('#f4f1ea', '#0b1f5c', '#c8102e', 'pinstripe') } },
];

/** Classic kits available from retro / pre-owned sellers. */
const RETRO = [
  { team: 'Manchester United', season: '1998/99', kit: 'Home', colors: K('#da291c', '#ffffff', '#0b0b0b'), story: 'Treble-winning season home shirt.' },
  { team: 'AC Milan',          season: '1988/89', kit: 'Home', colors: K('#c8102e', '#0b0b0b', '#ffffff', 'stripes'), story: 'The Sacchi-era Rossoneri classic.' },
  { team: 'Brazil',            season: '2002',    kit: 'Home', colors: K('#fedf00', '#009b3a', '#002776'), story: 'Penta — fifth World Cup title.' },
  { team: 'Argentina',         season: '1986',    kit: 'Home', colors: K('#75aadb', '#ffffff', '#0b0b0b', 'stripes'), story: 'The Mexico ’86 shirt.' },
  { team: 'Netherlands',       season: '1988',    kit: 'Home', colors: K('#f36c21', '#ffffff', '#1d2c5e', 'chevron'), story: 'Euro ’88 geometric icon.' },
  { team: 'Arsenal',           season: '2003/04', kit: 'Home', colors: K('#db0007', '#ffffff', '#9c824a', 'sleeves'), story: 'The Invincibles.' },
  { team: 'FC Barcelona',      season: '2008/09', kit: 'Home', colors: K('#a50044', '#004d98', '#edbb00', 'stripes'), story: 'First sextuple campaign.' },
  { team: 'Germany',           season: '1990',    kit: 'Home', colors: K('#ffffff', '#0b0b0b', '#dd0000', 'chevron'), story: 'Italia ’90 tricolour chevrons.' },
  { team: 'Juventus',          season: '1995/96', kit: 'Home', colors: K('#0b0b0b', '#ffffff', '#d4af37', 'stripes'), story: 'Champions League winners.' },
  { team: 'Liverpool',         season: '2004/05', kit: 'Home', colors: K('#c8102e', '#ffffff', '#f6eb61'), story: 'The night in Istanbul.' },
];

/* Base RRP in USD per version */
const BASE_PRICE = { Player: 159.99, Fan: 99.99, Retro: 84.99 };

const slug = s => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
const round99 = n => Math.max(9, Math.round(n) - 0.01);
const pick = (rand, arr) => arr[Math.floor(rand() * arr.length)];
function sample(rand, arr, n) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a.slice(0, n);
}

function makeSizes(rand, sparse = false) {
  const out = {};
  for (const size of SIZES) {
    const r = rand();
    const edge = size === 'XS' || size === '3XL';
    const missChance = (sparse ? 0.42 : 0.16) + (edge ? 0.22 : 0);
    out[size] = r < missChance ? 0 : r < missChance + 0.14 ? 1 + Math.floor(rand() * 3) : 4 + Math.floor(rand() * 30);
  }
  return out;
}

function makeOffer(rand, jersey, store, version) {
  const base = BASE_PRICE[version] * (jersey.national ? 0.97 : 1) * (jersey.kit === 'Goalkeeper' ? 0.96 : 1);
  const rrp = round99(base * (store.id === 'clubstore' ? 1 : 1 + (rand() - 0.5) * 0.04));
  let price = round99(base * store.priceFactor * (0.95 + rand() * 0.1));
  let condition = 'New';
  if (version === 'Retro' && store.id === 'northbank' && rand() < 0.55) {
    condition = pick(rand, ['Pre-owned · Excellent', 'Pre-owned · Very good', 'Pre-owned · Good']);
    price = round99(price * (condition.endsWith('Excellent') ? 0.92 : condition.endsWith('Very good') ? 0.8 : 0.66));
  }
  const onSale = rand() < 0.28;
  if (onSale) price = round99(price * (0.7 + rand() * 0.18));
  price = Math.min(price, rrp);
  const sizes = makeSizes(rand, condition !== 'New');
  const shipping = price >= store.freeOver ? 0 : store.shipping;
  return {
    id: `${jersey.id}__${store.id}__${version}__${condition.length}`,
    storeId: store.id,
    version,
    condition,
    price,
    rrp,
    onSale: price <= rrp * 0.9,
    shipping,
    total: +(price + shipping).toFixed(2),
    sizes,
    inStock: Object.values(sizes).some(q => q > 0),
    personalisation: version !== 'Retro' && rand() < 0.6,
    delivery: store.delivery,
  };
}

function makePriceHistory(rand, current, rrp) {
  // 12 weekly points, trending toward the current price
  const pts = [];
  let v = rrp * (0.98 + rand() * 0.04);
  for (let i = 0; i < 11; i++) {
    pts.push(+v.toFixed(2));
    const drift = (current - v) * (0.08 + rand() * 0.12);
    v = Math.max(current * 0.9, Math.min(rrp * 1.02, v + drift + (rand() - 0.5) * rrp * 0.05));
  }
  pts.push(current);
  // Sometimes there was a short-lived flash sale below today's price
  if (rand() < 0.45) { const k = 3 + Math.floor(rand() * 6); pts[k] = +(current * (0.88 + rand() * 0.08)).toFixed(2); }
  return pts;
}

/**
 * Jersey shape:
 * { id, team, crest, league, national, brand, kit, season, year, retro, colors,
 *   title, released (ISO), story?, offers: Offer[], history: number[],
 *   minPrice, maxPrice, rrp, storeCount, popularity }
 */
function buildCatalog() {
  const jerseys = [];
  let releaseCursor = Date.UTC(2025, 5, 1);

  for (const team of TEAMS) {
    const season = team.national ? '2026' : '2025/26';
    const kits = { ...team.kits };
    // Goalkeeper kits for a handful of the biggest clubs
    if (['Real Madrid', 'Liverpool', 'Manchester City', 'FC Barcelona', 'Bayern Munich', 'Argentina'].includes(team.name)) {
      const gk = team.name.length % 2 ? K('#1f8a70', '#0b0b0b', '#c4f24f', 'gradient') : K('#ff8a3d', '#1a1a1a', '#ffffff', 'chevron');
      kits.Goalkeeper = gk;
    }
    for (const [kit, colors] of Object.entries(kits)) {
      releaseCursor += 86400000 * (2 + (hashString(team.name + kit) % 6));
      jerseys.push({
        id: slug(`${team.name}-${kit}-${season}`),
        team: team.name, crest: team.crest, league: team.league, national: !!team.national,
        brand: team.brand, kit, season, retro: false, colors,
        title: `${team.name} ${kit} ${season}`,
        released: new Date(releaseCursor).toISOString().slice(0, 10),
      });
    }
  }
  for (const r of RETRO) {
    const team = TEAMS.find(t => t.name === r.team);
    jerseys.push({
      id: slug(`${r.team}-retro-${r.season}`),
      team: r.team, crest: team.crest, league: team.league, national: !!team.national,
      brand: 'Retro', kit: r.kit, season: r.season, retro: true, colors: r.colors, story: r.story,
      title: `${r.team} ${r.kit} ${r.season}`,
      released: '2025-03-01',
    });
  }

  const currentStores = STORES.filter(s => s.id !== 'northbank');
  const retroStores = STORES.filter(s => ['northbank', 'terrace', 'golazo', 'kitroom', 'matchday'].includes(s.id));

  for (const j of jerseys) {
    const rand = mulberry32(hashString(j.id));
    const offers = [];
    if (j.retro) {
      const stores = sample(rand, retroStores.filter(s => s.id !== 'northbank'), 1 + Math.floor(rand() * 3));
      stores.unshift(STORE_BY_ID.northbank);
      for (const s of stores) offers.push(makeOffer(rand, j, s, 'Retro'));
      if (rand() < 0.7) offers.push(makeOffer(rand, j, STORE_BY_ID.northbank, 'Retro')); // a second, graded copy
    } else {
      const n = 3 + Math.floor(rand() * 4); // 3–6 stores
      const stores = sample(rand, currentStores, n);
      if (!stores.includes(STORE_BY_ID.clubstore) && rand() < 0.6) stores[0] = STORE_BY_ID.clubstore;
      for (const s of stores) {
        const r = rand();
        if (j.kit === 'Goalkeeper') { offers.push(makeOffer(rand, j, s, r < 0.3 ? 'Player' : 'Fan')); continue; }
        if (r < 0.45) { offers.push(makeOffer(rand, j, s, 'Fan')); offers.push(makeOffer(rand, j, s, 'Player')); }
        else if (r < 0.8) offers.push(makeOffer(rand, j, s, 'Fan'));
        else offers.push(makeOffer(rand, j, s, 'Player'));
      }
    }
    // Make sure at least one offer is in stock
    if (!offers.some(o => o.inStock)) { offers[0].sizes.M = 6; offers[0].sizes.L = 3; offers[0].inStock = true; }
    j.offers = offers.sort((a, b) => a.total - b.total);
    const prices = offers.map(o => o.price);
    j.minPrice = Math.min(...prices);
    j.maxPrice = Math.max(...prices);
    j.rrp = Math.max(...offers.map(o => o.rrp));
    j.storeCount = new Set(offers.map(o => o.storeId)).size;
    j.history = makePriceHistory(rand, j.minPrice, j.rrp);
    j.popularity = Math.round((rand() * 60 + (j.kit === 'Home' ? 40 : j.kit === 'Goalkeeper' ? 0 : 15) - (j.retro ? 22 : 0)) * 10) / 10;
  }
  return jerseys;
}

export const CATALOG = buildCatalog();

export const LEAGUES = [...new Set(CATALOG.map(j => j.league))];
export const BRANDS = [...new Set(CATALOG.map(j => j.brand))];
export const TEAMS_LIST = [...new Set(CATALOG.map(j => j.team))].sort((a, b) => a.localeCompare(b));

/* Currency — base prices are USD. Static demo rates. */
export const CURRENCIES = {
  USD: { rate: 1, locale: 'en-US', digits: 2 },
  EUR: { rate: 0.93, locale: 'de-DE', digits: 2 },
  GBP: { rate: 0.79, locale: 'en-GB', digits: 2 },
  INR: { rate: 84.5, locale: 'en-IN', digits: 0 },
};
