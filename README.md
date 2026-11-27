# Jersey House

Every football jersey, from every store, in one place. Compare prices, versions, sizes, delivery and build quality without visiting each shop.

## Features

- **One catalogue across stores.** Each jersey lists every store that sells it, sorted by delivered price (price + shipping).
- **Filters:** league, club/nation, kit (home/away/third/GK), version (Player / Fan / Retro), brand, store, your size, price range, in stock, on sale, new only, name & number printing. Each option shows a live count of matching jerseys.
- **Quality at a glance.** Player vs. Fan breakdown: fabric tech, fit, crest application, weight and material.
- **Size-aware.** Pick your size and any store without it in stock is hidden. Low stock is flagged.
- **Price history.** 12-week lowest-price sparkline, plus a "12-wk low" badge.
- **Compare** up to 3 jerseys side by side, and **save** favourites (kept in the browser).
- **Currency switch** (USD / EUR / GBP / INR), light & dark themes, shareable URLs (filters and the open jersey are kept in the query string).
- Responsive: filters turn into a bottom sheet on mobile.

## Run it

It's a static site with no build step:

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000. Any static host (GitHub Pages, Netlify, Vercel) works as-is.

## Structure

```
index.html          page shell
css/styles.css      design system + layout
js/data.js          catalogue, stores, quality reference (SAMPLE DATA)
js/jersey-svg.js    procedural kit artwork + sparkline
js/app.js           filtering, rendering, dialogs, state
```

## Data

The stores, prices and stock in `js/data.js` are **generated sample data**, and the store names are made up. To go live, replace `buildCatalog()` with data from real retailer feeds (affiliate product feeds, store APIs, or a scraper you're allowed to run). Keep the same `Jersey` / `Offer` shapes, which are documented at the top of the file, and the UI keeps working.
