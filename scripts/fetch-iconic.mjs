#!/usr/bin/env node
/* ==========================================================================
   Iconic photos: for each team + season in the catalogue, find a freely
   licensed photo of that team from that season (title celebrations, finals,
   line-ups) on the matching English Wikipedia season article, e.g.
   "2025–26 Arsenal F.C. season" or "Argentina at the 1986 FIFA World Cup".

   Only Creative Commons / public-domain photos are used, and each keeps its
   photographer, licence and source link so the site can credit it.

   Results are cached in data/iconic.json (misses are retried after 30 days)
   and copied onto the jerseys in data/catalog.json as `iconic`.

   Usage: node scripts/fetch-iconic.mjs   (ICONIC_MAX=300 lookups, ICONIC_MINUTES=25 per run)
   ========================================================================== */
import { readFile, writeFile } from 'node:fs/promises';

const CATALOG = new URL('../data/catalog.json', import.meta.url);
const CACHE = new URL('../data/iconic.json', import.meta.url);
const API = 'https://en.wikipedia.org/w/api.php';
const UA = 'JerseyHouseBot/1.0 (football kit price comparison; uses CC-licensed photos with credit)';
const MAX = +(process.env.ICONIC_MAX || 300);
const BUDGET_MS = +(process.env.ICONIC_MINUTES || 25) * 60_000; // stop looking up new photos after this long
const RETRY_MISS_DAYS = 30;
const MIN_W = 2400, MIN_H = 1300; // original photo size (px)
const WORLD_CUPS = new Set([1930, 1934, 1938, 1950, 1954, 1958, 1962, 1966, 1970, 1974, 1978, 1982, 1986, 1990, 1994, 1998, 2002, 2006, 2010, 2014, 2018, 2022, 2026]);
const EUROS = new Map([[1980, 1980], [1984, 1984], [1988, 1988], [1992, 1992], [1996, 1996], [2000, 2000], [2004, 2004], [2008, 2008], [2012, 2012], [2016, 2016], [2020, 2020], [2021, 2020], [2024, 2024]]);

const sleep = ms => new Promise(r => setTimeout(r, ms));
const strip = s => String(s ?? '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const fold = s => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

async function api(params) {
  const url = `${API}?${new URLSearchParams({ format: 'json', action: 'query', ...params })}`;
  for (let attempt = 1; attempt <= 5; attempt++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': UA } });
      if (res.status === 429) {
        const wait = (+res.headers.get('retry-after') || 30) * 1000;
        console.warn(`  … rate-limited, waiting ${wait / 1000}s`);
        await sleep(wait + 1000); continue;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (e) {
      if (attempt === 5) { console.warn(`  ! ${e.message}`); return null; }
      await sleep(2000 * attempt);
    } finally { await sleep(1200); }
  }
  return null;
}

/** Wikipedia article titles to try for a team + season. */
function queries(j) {
  const y = j.seasonStart;
  const m = String(j.season).match(/^(\d{4})\/(\d{2})$/);
  if (j.national) {
    const out = [];
    const year = m ? y + 1 : y; // "2025/26" for a nation → tournament in 2026
    for (const yy of [year, y]) {
      if (WORLD_CUPS.has(yy)) out.push(`${j.team} at the ${yy} FIFA World Cup`);
      if (EUROS.has(yy)) out.push(`${j.team} at UEFA Euro ${EUROS.get(yy)}`);
    }
    return [...new Set(out)];
  }
  if (m) return [`${y}–${m[2]} ${j.team} season`];
  if (/^\d{4}$/.test(j.season)) return [`${j.season} ${j.team} season`, `${y}–${String((y + 1) % 100).padStart(2, '0')} ${j.team} season`];
  return [];
}

const BAD_FILE = /logo|crest|badge|emblem|kit|map|stadium|ground|arena|flag|signature|palmares|trophy cabinet|chart|graph|\.svg|icon|mascot|museum|programme|ticket|poster/i;
const BAD_DESC = /\b(manager|chairman|owner|stadium|ground|arena|museum|mural|statue|logo|crest|map)\b/i;
const GOOD = /celebrat|lift|trophy|champion|final|line[- ]?up|team photo|squad|players|goal|scor|match|against|\bvs?\.?\b|during|parade|kick[- ]off/gi;

async function findIconic(j) {
  const teamWord = fold(j.team).split(/\s+/).find(w => w.length >= 4) || fold(j.team);
  for (const q of queries(j)) {
    const s = await api({ list: 'search', srsearch: q, srlimit: 3 });
    const hit = s?.query?.search?.find(h => fold(h.title).includes(teamWord) && (h.title.includes(String(j.seasonStart)) || h.title.includes(String(j.seasonStart + 1))));
    if (!hit) continue;
    // 1) list the article's images and keep likely photos (season articles carry dozens of kit diagrams)
    const list = await api({ prop: 'images', titles: hit.title, imlimit: 'max' });
    const files = Object.values(list?.query?.pages ?? {}).flatMap(p => p.images ?? []).map(i => i.title)
      .filter(t => /\.jpe?g$/i.test(t) && !BAD_FILE.test(t)).slice(0, 25);
    if (!files.length) continue;
    // 2) details for just those photos
    const d = await api({ titles: files.join('|'), prop: 'imageinfo', iiprop: 'url|size|extmetadata|mime', iiurlwidth: 2000 });
    const cands = [];
    for (const p of Object.values(d?.query?.pages ?? {})) {
      const ii = p.imageinfo?.[0];
      // only large originals, so the photo stays sharp when shown big on high-resolution screens
      if (!ii || ii.mime !== 'image/jpeg' || ii.width < MIN_W || ii.height < MIN_H || ii.width < ii.height * 0.9) continue;
      if (BAD_FILE.test(p.title)) continue;
      const m = ii.extmetadata ?? {};
      const license = strip(m.LicenseShortName?.value);
      if (!/^(cc|public domain|pd)/i.test(license)) continue;
      const desc = strip(m.ImageDescription?.value).slice(0, 220);
      if (BAD_DESC.test(desc) && !/celebrat|lift|team/i.test(desc)) continue;
      const fd = fold(desc + ' ' + p.title);
      let score = (fd.includes(teamWord) ? 2 : 0) + Math.min(3, (fd.match(GOOD) ?? []).length) + (fd.includes(String(j.seasonStart)) || fd.includes(String(j.seasonStart + 1)) ? 1 : 0);
      if (score < 3) continue;
      cands.push({
        score,
        src: ii.thumburl || ii.url, width: ii.thumbwidth || ii.width, height: ii.thumbheight || ii.height, origWidth: ii.width, origHeight: ii.height,
        file: p.title.replace(/^File:/, ''), source: ii.descriptionurl,
        article: hit.title, articleUrl: `https://en.wikipedia.org/wiki/${encodeURIComponent(hit.title.replace(/ /g, '_'))}`,
        caption: desc || p.title.replace(/^File:|\.jpe?g$/gi, ''),
        artist: strip(m.Artist?.value).slice(0, 120) || 'Unknown photographer',
        license, licenseUrl: m.LicenseUrl?.value ?? null,
      });
    }
    cands.sort((a, b) => b.score - a.score || b.width - a.width);
    if (cands[0]) { const { score, ...best } = cands[0]; return best; }
  }
  return null;
}

async function main() {
  const catalog = JSON.parse(await readFile(CATALOG, 'utf8'));
  let cache = {};
  try { cache = JSON.parse(await readFile(CACHE, 'utf8')); } catch { /* first run */ }
  const now = Date.now();
  const keyOf = j => `${j.team}|${j.season}`;

  // Most visible first: best sellers, current kits, jerseys sold by more stores
  const seen = new Set(), todo = [];
  const order = [...catalog.jerseys].sort((a, b) => (b.bestSeller?.score ?? 0) - (a.bestSeller?.score ?? 0) ||
    (b.era === 'current') - (a.era === 'current') || b.storeCount - a.storeCount);
  for (const j of order) {
    const k = keyOf(j);
    if (seen.has(k)) continue; seen.add(k);
    const c = cache[k];
    if (c?.src && c.origWidth >= MIN_W) continue; // entries from before the size rule are re-checked
    if (c?.miss && now - c.miss < RETRY_MISS_DAYS * 864e5) continue;
    if (!queries(j).length) continue;
    todo.push(j);
  }
  console.log(`${todo.length} team-seasons to look up (max ${MAX} this run)`);
  let found = 0, n = 0;
  const t0 = Date.now();
  for (const j of todo.slice(0, MAX)) {
    if (Date.now() - t0 > BUDGET_MS) { console.log(`  time budget reached; the rest continue next run`); break; }
    n++;
    const res = await findIconic(j);
    cache[keyOf(j)] = res ? { ...res, checked: new Date().toISOString().slice(0, 10) } : { miss: now };
    if (res) { found++; console.log(`  ✓ ${keyOf(j)} — ${res.caption.slice(0, 70)}`); }
    if (n % 20 === 0) await writeFile(CACHE, JSON.stringify(cache, null, 0));
  }
  await writeFile(CACHE, JSON.stringify(cache, null, 0));

  let attached = 0;
  for (const j of catalog.jerseys) {
    const c = cache[keyOf(j)];
    if (c?.src && c.origWidth >= MIN_W) { j.iconic = c; attached++; } else delete j.iconic;
  }
  await writeFile(CATALOG, JSON.stringify(catalog));
  console.log(`✓ looked up ${n}, found ${found}; ${attached} jerseys now have an iconic photo`);
}

main().catch(e => { console.error(e); process.exit(1); });
