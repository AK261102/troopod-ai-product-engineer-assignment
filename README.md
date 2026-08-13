# Purelane — AI Product Engineer assignment

`purelane-homepage.html`, a single-file design prototype, rebuilt as production
Shopify sections on stock Dawn.

**Sections built:** Hero · Bundles · Shop / product grid — plus the animated
backdrop they sit on.
**Not built:** Best-selling combos, Reviews rail — see
[BUILD-NOTES › Gaps](BUILD-NOTES.md#gaps).

## Read these

| | |
| --- | --- |
| [BUILD-NOTES.md](BUILD-NOTES.md) | What I'd flag about the original file, what I changed and why, what I cut |
| [AI-WORKFLOW.md](AI-WORKFLOW.md) | What I delegated, where it failed, what I'd systematise |
| [docs/metafields.md](docs/metafields.md) | The four metafield definitions, and the metaobject the reviews rail would need |

## Layout

```
assets/purelane-*.css        tokens, shared components, one stylesheet per section
assets/purelane.js           section behaviour, mounted per section lifecycle
assets/purelane-*.woff2      self-hosted Outfit and Inter
assets/purelane-water-*.svg  backdrop art, extracted from the prototype
sections/purelane-*.liquid   backdrop, hero, bundles, product grid
snippets/purelane-*.liquid   media, card, price, icon, fonts
templates/index.json         homepage
seed/                        catalogue, product art, idempotent seeder
reference/                   the untouched prototype, as the spec
docs/DAWN-README.md          Shopify's original Dawn readme
```

Dawn itself is modified in exactly one place: one `{% render %}` line in
`layout/theme.liquid`. Everything else is additive, so the theme can still be
updated against upstream Dawn.

## Running it

```bash
# 1. push the theme to a development store
shopify theme push --store=your-store.myshopify.com --unpublished

# 2. seed products, collections and metafield definitions
export SHOPIFY_STORE=your-store.myshopify.com
export SHOPIFY_ADMIN_TOKEN=shpat_...      # custom app: write_products + write_inventory
node seed/seed.mjs

# 3. lint
shopify theme check
```

`seed.mjs` is idempotent — it finds by handle and updates in place, so it is
safe to re-run after editing `seed/catalog.json`.

## Verification status

`shopify theme check`: **0 offenses** across every Purelane file (the 11
warnings that remain are in stock Dawn). Liquid, JSON and JS all parse clean.

Not yet rendered on a live store — see
[BUILD-NOTES › Gaps](BUILD-NOTES.md#gaps).
