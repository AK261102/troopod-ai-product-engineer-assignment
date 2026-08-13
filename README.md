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

## Live store

- **Storefront:** https://purelanetroopodmyshop.myshopify.com
- **Theme:** `Purelane (Dawn)`, published — stock Dawn 16.0.0 plus the sections in this repo
- Seeded with 12 products, 2 collections and 4 metafield definitions

The storefront password is in the submission email rather than in this
repository, since the repository is public.

## Verification status

`shopify theme check`: **0 offenses** across every Purelane file (the 11
warnings that remain are in stock Dawn).

Rendered and checked at 1440px and at a 375px layout viewport. All three
required edge cases confirmed visually in the shop grid: sold-out (disabled
control, neutral pill), no-image (placeholder holds the cell box, grid stays
aligned) and long-title (clamped to three lines, price row still aligned with
its row).

At 375px: no horizontal overflow, the shop grid falls to two columns, the
bundle tiers to one, the desktop promise rail hides and the mobile strip takes
over. Chrome will not size a window below ~500px, so the 375px viewport was
produced by zooming the layout viewport rather than by a device emulator —
enough to exercise the breakpoints, short of a real handset.

Known gaps — currency symbol, Lighthouse — in
[BUILD-NOTES › Gaps](BUILD-NOTES.md#gaps).
