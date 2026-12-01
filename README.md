<p align="center"><img src="logo.svg" width="72" alt="Product Spec Finder logo"></p>

# [Product Spec Finder](https://shamilhabeebnelli.github.io/specfinder-site/)

Choose a brand. Find the model. Know the details. Source-linked specifications
for appliances and electronics sold in India, with spacing/hyphen/case-insensitive
model search and a collision-safe compare view.

**Live site:** https://shamilhabeebnelli.github.io/specfinder-site/
(moves to a denelli.in subdomain once the domain owner adds the DNS record)

## How the live lookup works

This site is static (GitHub Pages); the catalogue lives in this repository as
JSON (`data/`). When a model is missing:

1. Open a [model request](../../issues/new?template=model-request.md) (or run the
   *Model live lookup* workflow manually).
2. The GitHub Actions run reads the brand's official store, verifies the exact
   model identity against the source, strips price/stock rows, caches one photo,
   and commits the record into the shared catalogue.
3. Pages redeploys and the model is searchable for everyone, usually within a
   few minutes.

Fetches are single polite requests with a fixed identifying User-Agent and no
retries after a refusal. Automatic adapters today: **Preethi** (official Shopify
store). Other brands are curated by hand until their source has a reviewed
adapter (`tools/fetch_model.py`).

The catalogue is a partial, dated snapshot of official captures — not a complete
inventory, not live prices, not stock claims. Brand names and photos belong to
their owners.

## Development

- `index.html`, `app.js`, `base.css`, `style.css` — the static app (no build step)
- `search.js`, `compare.js` — matching and comparison logic, shared verbatim
  with the private hosted File
- `data/index.json` — light search index; `data/brand/<brand>.json` — full records
- `tools/fetch_model.py` — live-lookup adapters; `tools/test_fetch_model.py` —
  offline parser/matching tests (run in CI before every fetch)

© 2026 denelli.in · Copyright, strictly prohibited.
