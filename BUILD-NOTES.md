# Purelane → Shopify (Dawn) — build notes

**Assignment:** convert `reference/purelane-homepage.html` into production Dawn sections.
**Scope shipped:** Hero, Shop / product grid, Bundles. Combos + Reviews rail: see *Gaps* at the end.

---

## Architecture

The prototype is a single 1,716-line file: two global `<style>` blocks, one page-level IIFE,
and every price, product name, rating and image hardcoded. None of that survives contact with
the theme editor, so the port is organised in four layers.

### 1. Design-token layer — `assets/purelane-base.css`

Everything the prototype declared once at `:root` and reused everywhere: colour tokens, the
`.d1`–`.d4` type scale, `.glass` / `.glass-2` surfaces, `.btn` variants, the `.rv` reveal
primitive, `.wrap` and `.sec` shells. Loaded once from `layout/theme.liquid`.

This is the only Dawn file the build modifies, and it is a two-line addition.

### 2. Per-section CSS

Each section ships its own stylesheet and every rule is scoped under
`#shopify-section-{{ section.id }}`. In the prototype `.card`, `.tier` and `.combo` are global
class names; two instances of the same section on one page would fight over them. Scoping is
what makes "add the section twice" a non-event.

### 3. Shared snippets — the reusable layer

The brief calls it out: *"Several sections render similar cards."*

| Snippet | Used by |
|---|---|
| `purelane-product-media.liquid` | grid cards, bundle tier strip, hero stage |
| `purelane-product-card.liquid`  | product grid |
| `purelane-price.liquid`         | cards, tiers, hero price flag |
| `purelane-icon.liquid`          | every section (single inline-SVG source) |

One image renderer means the sold-out / no-image / long-title edge cases are handled in one
place rather than three.

### 4. Behaviour — `assets/purelane.js`

Rewritten from the prototype's single page-level IIFE into per-section initialisers bound to
`shopify:section:load` / `:unload` / `:select`. The original binds a global `scroll` listener
and queries `document` on first paint; adding, removing or reordering a section in the editor
leaves it observing detached nodes and the animations silently die. That is precisely the
"survives the theme editor, including the animations" bar.

---

## Metafields / metaobjects

Definitions and the CLI commands that create them live in `docs/metafields.md`.

---

## What I'd flag about the original file

*(filled in as the build lands — see git history)*
