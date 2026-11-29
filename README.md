# Jersey House

Every football jersey, from every store, in one place. Compare real prices, versions, sizes and stock without visiting each shop.

## Features

- **Home page:** the top 3 best-selling jerseys, plus a way into the full catalogue.
- **One page per jersey, every store that sells it**, sorted by price, with a link to each store's product page.
- **Filters:** era (current/classic), league, club/nation, kit, version (Player / Fan / Retro / Vintage), fit (men's/women's), brand, store, your size, price range, in stock, on sale, hide pre-owned, with player name. Each option shows a live count.
- **Quality at a glance:** what player, fan, retro and vintage versions mean, with typical fabric, fit and crest per brand.
- **Size-aware:** pick your size and listings without it in stock disappear.
- **Photo gallery:** up to five store photos from different angles, ending with an iconic photo of the team from that season (freely licensed, credited).
- **Licensed vs unofficial:** every listing is marked. Licensed sellers get a gold ✓ Licensed badge and appear first; unlicensed copy sellers are listed separately as "Unofficial copies". Filter by seller type.
- **Sharp photos:** each jersey uses the highest-resolution photo set any store offers, requested at the right size for the screen.
- **Indian stores:** PUMA India and SIX5SIX automatically, plus hand-checked adidas India and Nike India prices. A "Sold in India" shortcut filters to them; visitors in India see ₹ by default.
- **Price history:** builds up from daily refreshes.
- **Compare** up to 3 jerseys side by side, and **save** favourites (kept in the browser).
- **Currency switch** (USD / EUR / GBP / INR), light & dark themes, shareable URLs, mobile layout.

## Real data, for free

The catalogue in `data/catalog.json` is built from the **public Shopify product feeds** (`/collections/<name>/products.json`) of real football-shirt stores. No API keys, no paid services:

| Store | What it sells | Currency | Source |
|---|---|---|---|
| FIFA Official Store | National-team jerseys | USD | Shopify feed |
| Pro:Direct Sport | Current club & national kits, official retro | GBP | Shopify feed |
| Lovell Sports | Current club & national kits | GBP | Shopify feed |
| PUMA India | Official PUMA club & national kits, incl. Bengaluru FC | INR | schema.org data on listing pages |
| adidas India, Nike India | Official kits | INR | Hand-checked (`data/manual-listings.json`) |
| Official club stores: FC Barcelona, Real Madrid, AC Milan, Borussia Dortmund, SSC Napoli, AS Roma, Olympique de Marseille, Newcastle United, Real Betis | That club's current kits, with official studio photos | EUR / GBP | Shopify feed |
| Fanaacs | **Unofficial copies** | INR | Shopify feed |
| Zeal Evince, The Jersey Arena, FootballMonk, Elite Jersey | **Unofficial copies** | INR | WooCommerce Store API |
| The Dribble Store, Champions Kit | **Unofficial copies** | INR | Shopify feed |

Stores have a `licensed` flag in `scripts/fetch-catalog.mjs`. Unofficial sellers' listings get version "Unofficial" and are always labelled as copies on the site; their abbreviated club names ("RL Madrid", "BRC", "LIV"…) are expanded so they match the right jersey.
| SIX5SIX | Official ISL kits (Kerala Blasters, Chennaiyin, FC Goa, SC Delhi…) | INR | Shopify feed |
| COPA | Retro reissues | EUR | Shopify feed |
| Vintage Football Shirts | Vintage & new-with-tags resale | GBP | Shopify feed |
| Cult Kits | Vintage originals | GBP | Shopify feed |
| Football Shirt Collective | Vintage originals | GBP | Shopify feed |

### Stores not included, and why

| Store | Reason |
|---|---|
| Official stores of Man Utd, Arsenal, Man City, Liverpool, Chelsea, Spurs, Juventus, Inter, PSG, Atlético, Aston Villa, Atalanta and others | No public product feed, or they block automated visitors. |
| adidas India and Nike India (automatic checks), Ajio, Myntra, Kitbag, UK Soccer Shop, Classic Football Shirts, Subside, World Soccer Shop, soccer.com | Block automated visitors (HTTP 403 / bot protection). We don't try to get around that. |
| Amazon India, Flipkart | Their terms prohibit scraping. Their affiliate programmes (Amazon Associates, Flipkart Affiliate) give legitimate product data for free once you're accepted. |
| Unisport | robots.txt disallows product pages. |
| FanCode Shop | Closed. |

For blocked stores you can still add prices by hand: see **Hand-checked listings** below. The free long-term route is joining each store's **affiliate programme**: most give a free product feed (and pay commission), which is exactly what comparison sites use.

### Hand-checked listings

`data/manual-listings.json` takes listings you've checked in a browser:

```json
{
  "stores": [
    { "id": "adidas-in", "name": "adidas India", "host": "www.adidas.co.in", "url": "https://www.adidas.co.in",
      "currency": "INR", "country": "IN", "type": "Official brand store", "official": true }
  ],
  "listings": [
    { "storeId": "adidas-in", "title": "Arsenal 25/26 Home Jersey", "price": 6999, "rrp": 6999,
      "url": "https://www.adidas.co.in/...", "sizes": ["S", "M", "L", "XL"], "version": "Fan",
      "image": "https://...", "checked": "2026-11-27" }
  ]
}
```

The fetch script merges them with the automatic listings, matches them to the same jersey from other stores, and the site shows the "price checked" date next to them.

The script only requests paths each store's `robots.txt` allows (it does **not** use `?sort_by=`, which these stores disallow for bots). It sends one request at a time with a pause in between and identifies itself with its own user agent.

It recognises the team, season, kit (home/away/third/GK), version (player, fan, retro reissue, vintage original), condition, sizes in stock and printed player names from each listing. Then it groups the same jersey from different stores into one page.

**Iconic photos.** `scripts/fetch-iconic.mjs` looks for a Creative Commons / public-domain photo of each team from that season on the matching Wikipedia season article (e.g. "2025–26 Arsenal F.C. season", "Argentina at the 1986 FIFA World Cup"), and stores the photographer, licence and source so the site can credit it. Results are cached in `data/iconic.json`; teams without a suitable free photo simply show the store photos.

**Watermarks.** Product photos come from the stores. The gallery prefers licensed sellers' photos and only uses unofficial sellers' photos when nothing else exists. We don't edit watermarks out of anyone's photos.

**Top 3 best sellers.** Ranked from real sales data where shops publish it: WooCommerce shops can list products by `popularity`, which is their recorded total sales, so the fetcher reads the top 60 from Zeal Evince, The Jersey Arena, FootballMonk and Elite Jersey. COPA's and FIFA Store's curated best-seller lists count at half weight. Each list contributes 1/rank per jersey; the page names the sources. Caveats: these are all-time totals, mostly from unofficial-copy shops in India. Official brands don't publish sales figures.

**Photos.** Each jersey gets up to 5 photos: official photos from licensed sellers first, then the selling shops' own photos (labelled "Seller's photo · shop"). Seller photos are measured before use (at least 600px, or 480px when nothing better exists). Photos under 800px are AI-upscaled 4× with Real-ESRGAN General x4v3 (`scripts/upscale-images.py`, ONNX on CPU) and served from `img/up/`; the daily job only upscales new photos. Iconic team photos must come from originals of at least 2400px.

### Daily refresh & hosting (GitHub Actions + GitHub Pages, both free)

`.github/workflows/refresh-and-deploy.yml` runs every day at 00:23 UTC (05:53 IST). It re-reads every store, commits the new `data/catalog.json` and `data/history.json`, and publishes the site to GitHub Pages. It also redeploys on every push, and you can run it any time from the **Actions** tab ("Run workflow").

**One-time setup:** in the repo on GitHub, open **Settings → Pages** and set **Source** to **GitHub Actions**. The site then lives at `https://cyturbo.github.io/JersyHouse/`.

To refresh by hand instead:

```bash
node scripts/fetch-catalog.mjs
```

It takes a few minutes. On Node 22.21+ behind an HTTPS proxy, prefix it with `NODE_USE_ENV_PROXY=1`. Each run appends today's lowest price per jersey to `data/history.json`, which feeds the price-history chart.

To add a store, add an entry to `STORES` in `scripts/fetch-catalog.mjs` (any Shopify store whose `/products.json` answers), and add missing teams to `scripts/teams.mjs`.

Currency conversion uses fixed approximate rates in `FX_TO_USD`. Every listing also shows the store's own price.

## Run the site

It's a static site with no build step:

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000. Any static host (GitHub Pages, Netlify, Vercel) works as-is. The page loads `data/catalog.json`, so open it through a server, not as a file.

## Structure

```
index.html              page shell (home view + browse view)
css/styles.css          design system + layout
js/data.js              loads data/catalog.json, brand/version reference
js/jersey-svg.js        drawn kit art (fallback when a photo can't load)
js/app.js               filtering, rendering, dialogs, state
scripts/fetch-catalog.mjs   builds data/catalog.json from store feeds
scripts/teams.mjs           team names, aliases, leagues, colours
data/catalog.json       generated catalogue
data/history.json       generated daily lowest-price history
```
