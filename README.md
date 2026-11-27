# Jersey House

Every football jersey, from every store, in one place. Compare real prices, versions, sizes and stock without visiting each shop.

## Features

- **Home page:** the top 3 best-selling jerseys, plus a way into the full catalogue.
- **One page per jersey, every store that sells it**, sorted by price, with a link to each store's product page.
- **Filters:** era (current/classic), league, club/nation, kit, version (Player / Fan / Retro / Vintage), fit (men's/women's), brand, store, your size, price range, in stock, on sale, hide pre-owned, with player name. Each option shows a live count.
- **Quality at a glance:** what player, fan, retro and vintage versions mean, with typical fabric, fit and crest per brand.
- **Size-aware:** pick your size and listings without it in stock disappear.
- **Price history:** builds up from daily refreshes.
- **Compare** up to 3 jerseys side by side, and **save** favourites (kept in the browser).
- **Currency switch** (USD / EUR / GBP / INR), light & dark themes, shareable URLs, mobile layout.

## Real data, for free

The catalogue in `data/catalog.json` is built from the **public Shopify product feeds** (`/collections/<name>/products.json`) of real football-shirt stores. No API keys, no paid services:

| Store | What it sells | Currency |
|---|---|---|
| FIFA Official Store | National-team jerseys | USD |
| Pro:Direct Sport | Current club & national kits, official retro | GBP |
| COPA | Retro reissues | EUR |
| Vintage Football Shirts | Vintage & new-with-tags resale | GBP |
| Cult Kits | Vintage originals | GBP |
| Football Shirt Collective | Vintage originals | GBP |

The script only requests paths each store's `robots.txt` allows (it does **not** use `?sort_by=`, which these stores disallow for bots). It sends one request at a time with a pause in between and identifies itself with its own user agent.

It recognises the team, season, kit (home/away/third/GK), version (player, fan, retro reissue, vintage original), condition, sizes in stock and printed player names from each listing. Then it groups the same jersey from different stores into one page.

**Top 3 best sellers.** Stores don't publish sales numbers. The home page ranks jerseys by their position on the best-seller lists the stores publish themselves (FIFA Store's and COPA's), and says so on the page.

### Refresh the data

```bash
node scripts/fetch-catalog.mjs
```

This takes about a minute. On Node 22.21+ behind an HTTPS proxy, prefix it with `NODE_USE_ENV_PROXY=1`. Each run also appends today's lowest price per jersey to `data/history.json`, which feeds the price-history chart. Run it daily (cron, or a scheduled GitHub Action) to keep prices fresh and build up history.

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
