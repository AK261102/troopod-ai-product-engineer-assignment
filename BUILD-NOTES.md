# Purelane → Shopify — build notes

Converting `reference/purelane-homepage.html` into production Dawn sections.

**Built:** Hero, Bundles, Shop / product grid — plus the animated backdrop all
three sit on, which is not one of the five but without it none of them look
like the design.

**Not built:** Best-selling combos, Reviews rail. See [Gaps](#gaps) — I would
rather send three sections I would defend in review than five I would not.

---

## Contents

- [Architecture](#architecture)
- [What I'd flag about the original file](#what-id-flag-about-the-original-file)
- [What I changed, and why](#what-i-changed-and-why)
- [Merchant editability](#merchant-editability)
- [Surviving the theme editor](#surviving-the-theme-editor)
- [Performance](#performance)
- [Accessibility](#accessibility)
- [Edge cases](#edge-cases)
- [Gaps](#gaps)
- [With more time](#with-more-time)

---

## Architecture

Four layers, in dependency order.

**1. Tokens — `assets/purelane-base.css`**
The prototype's `:root` variables, type scale, glass surfaces, buttons and
reveal primitive. Custom properties live on `:root` because they inherit but
paint nothing; every actual *rule* is scoped to `.purelane`, the wrapper each
section emits. This matters: the prototype's base layer opens with
`*{margin:0;padding:0}` and sets `background`, `color` and 74px of bottom
padding on `body`. Loaded globally, Dawn's cart, product, collection and search
templates would all inherit that. Load `/cart` after installing — it is
untouched.

**2. Components — `assets/purelane-components.css` + four snippets**
The reusable layer the brief asks for.

| Snippet                       | Consumed by                             |
| ----------------------------- | --------------------------------------- |
| `purelane-product-media`      | grid cards, bundle tier strip, hero stage |
| `purelane-product-card`       | shop grid                                |
| `purelane-price`              | cards, tiers, hero price flag            |
| `purelane-icon`               | every section                            |

**3. Sections** — `purelane-backdrop`, `purelane-hero`, `purelane-bundles`,
`purelane-product-grid`. Each ships its own stylesheet and is entirely additive.

**4. Behaviour — `assets/purelane.js`** — see
[Surviving the theme editor](#surviving-the-theme-editor).

**Dawn is modified in exactly one place:** a single `{% render 'purelane-fonts' %}`
line in `layout/theme.liquid`, plus the homepage template `templates/index.json`
and an additive `purelane` namespace in `locales/en.default.json`. No Dawn
section, snippet or stylesheet is edited, so the theme can still be updated
against upstream Dawn without conflicts.

`shopify theme check`: **0 offenses** across every Purelane file. The 11
warnings that remain are all in stock Dawn.

---

## What I'd flag about the original file

Things I would raise with whoever owned this prototype, independent of the
Shopify port.

**The shop grid contains four products, rendered eight times.** Cards 1–4 draw
their product with a CSS `background-image` from a base64 data URI; cards 5–8
draw the *same four products* again with 2.9KB of inline `<svg>` each. Two
image techniques for the same thing, and half the section is duplicate content.
A reviewer scrolling the page reads eight products; there are four.

**Duplicate SVG IDs, silently breaking one of the two water layers.** Both
full-viewport background SVGs declare `id="cg"`, `id="wf"` and `id="wf2"`.
Duplicate IDs in one document mean `url(#cg)` resolves to whichever element the
parser reached first — so the second layer was rendering with the *first*
layer's gradient and displacement filter. It looks fine, which is why it
survived; it is not what was drawn.

**The page is blank if the script fails.** `.rv{opacity:0}` is declared in CSS
and only removed by JavaScript. A JS error, a blocked bundle, or a browser
without `IntersectionObserver` leaves every section on the page permanently
invisible. This is a one-line inversion to fix and it removes a total-failure
mode.

**21KB of SVG inlined into the document on every request.** The four water
layers cannot be cached because they are part of the HTML. Every page view
re-downloads them.

**Two full-viewport `feTurbulence` + `feDisplacementMap` surfaces, animating
forever.** These are among the most expensive filter primitives in SVG, running
over 1800×1100 at all times, including when the tab is in the background.

**Prices exist in four places with nothing keeping them in sync.** ₹499 / ₹897
appears in the hero flag, the combo card, the bundle tier and the tier's "Flat
₹166 per product" line. Four hand-edits per price change, and no failure signal
when one is missed.

**`.hero{min-height:100svh}` with `padding-top:150px`** is calibrated against
the prototype's own fixed nav at `top:38px` plus a ticker bar. It is a magic
number that silently breaks the moment the header height changes.

---

## What I changed, and why

The brief's rule: reproduce the visual output exactly, but fix what is wrong
for production and say what changed. Visual output is unchanged in all of these
unless noted.

| # | Change | Why |
|---|--------|-----|
| 1 | Reveal-on-scroll inverted: hidden state applied by JS, not CSS | Removes the blank-page failure mode above |
| 2 | Water SVGs moved to cacheable assets, IDs namespaced per file | −21KB per page view; fixes the duplicate-ID bug |
| 3 | Turbulence filters pause on `visibilitychange`, gated behind a merchant toggle, dropped under reduced motion | Background tabs were burning battery on invisible animation |
| 4 | Fonts self-hosted on Shopify's CDN, two variable files instead of eight static ones | Kills a render-blocking third-party round trip in front of the LCP element; 320KB → 79KB |
| 5 | All prices read from variants | The homepage can no longer disagree with checkout |
| 6 | Hero top padding derives from Dawn's `--header-height` | **Visual change**: the hero sits under Dawn's header rather than a nav that no longer exists |
| 7 | One card / media / price implementation shared by three sections | The brief's reusability requirement; also means edge cases are handled once |
| 8 | Product images are real `<img>` with `srcset`, intrinsic `width`/`height`, lazy below the fold | Background-images cannot be lazy-loaded, report no intrinsic size (so they cost layout shift), and are invisible to assistive tech |
| 9 | Grid tracks use `minmax(0, 1fr)` | A track's default minimum is `min-content`, so one long unbroken word in a title would widen its column and break row alignment |
| 10 | Stage dots became a real tablist: roving `tabindex`, arrow keys, 24px hit area | They were mouse-only click handlers on 6px targets |
| 11 | Every user-facing string moved into `locales/en.default.json` | Theme stays translatable; also what `shopify theme check` requires |
| 12 | Bundle CTA adds to cart | It was an anchor to `#shop` that did nothing |
| 13 | Sold-out, no-image and empty-collection states added | The prototype had no concept of any of them |

**One deliberate choice worth naming:** add-to-cart posts a real form to
`/cart/add` rather than binding to Dawn's AJAX cart drawer. That means it works
with JavaScript disabled and it cannot desync from the cart, but it is a
full-page navigation where Dawn's default is a drawer. If the store runs the
drawer, wiring these through Dawn's `product-form` custom element is a
ten-minute change and I would make it — I left it explicit rather than
half-wired.

**The one place I did not "improve" the design:** the webfonts. Dropping Outfit
and Inter for a system stack would have bought a Lighthouse point and moved
every heading on the page. The brief is explicit that this is a build and not a
redesign, and pixel accuracy is the first thing on the list.

---

## Merchant editability

Nothing a marketing team would plausibly want to change is hardcoded.

**Hero** — headline, intro, both button labels and links, autoplay speed. The
promise badges are blocks (add, remove, reorder, change icon and text) and are
rendered twice from one source: as the desktop side rail and the mobile strip.
The prototype maintained two hardcoded copies of the same three items. Each
product stage is a block: label, up to three products shown, and the product its
price is read from.

**Bundles** — each tier is a block: tag, bundle product, item count, the strip
of products shown, feature list (one per line), button label, and a highlight
toggle. The column count follows the block count, so adding a fourth tier or
removing one does not produce a broken row.

**Shop grid** — collection, product count, desktop columns (2–5), mobile columns
(1–2), and independent toggles for badge, rating, add-to-cart and the view-all
button. The prototype hardcoded 2 columns then 4 above 860px.

**Backdrop** — each depth is a block with three colours; sections declare which
depth they fade to. Water and bubbles are toggleable for low-end devices.

---

## Surviving the theme editor

The requirement singles this out — *"including the animations"* — which is
usually a sign that candidates fail it.

The prototype runs one page-level IIFE: it queries `document` once on load,
binds a global `scroll` listener, and keeps node references forever. Dropped
into a theme unchanged, that produces three distinct bugs:

- a section **added** in the editor is never initialised, so it renders in its
  hidden pre-reveal state and simply stays invisible;
- a section **removed** leaves its `IntersectionObserver` and `setInterval`
  running against detached nodes;
- **reordering** changes the scroll offsets the scene picker reads, with
  nothing to recompute them.

`assets/purelane.js` is instead a registry of modules that mount against a root
element and return a teardown function, driven by `shopify:section:load`,
`:unload`, `:reorder`, `:select` and `:deselect`. First paint and every
subsequent editor change run the same code path, so the editor is not a special
case that can silently rot. A module that throws is caught and logged rather
than taking the rest of the page down with it.

Two details worth calling out:

- The backdrop owns **one** scroll listener for the whole page. Sections opt in
  by carrying `data-purelane-depth`, and the coordinator re-reads them on every
  section change — so the crossfade keeps working through arbitrary
  rearrangement, and no-ops cleanly if the backdrop section is removed.
- Selecting a section or a single hero stage in the editor **freezes** the
  carousel, so a merchant can look at the slide they just edited instead of
  chasing it.

The fixed backdrop also needs no ancestor to establish a containing block —
`transform`, `filter`, `backdrop-filter`, `contain` and `will-change` all would
— so those are explicitly neutralised on the section wrapper.

---

## Performance

Treated as a requirement, per the brief.

- **−21KB HTML per page view**, water art moved to cacheable assets
- **−241KB fonts**, and no third-party connection in front of first paint
- Hero images `loading="eager"` + `fetchpriority="high"`; the first grid row
  eager, everything below lazy
- Every image carries intrinsic `width`/`height` and a `srcset`, so images cost
  no cumulative layout shift — the prototype's background-images reported no
  size at all
- Section CSS loads per section, so a page without the hero never downloads
  hero CSS
- Infinite background animations pause on hidden tabs
- The second water layer and the bubble field are dropped below 760px, as in
  the original

Not yet measured on a real store — see [Gaps](#gaps).

---

## Accessibility

- Reveal animations, the carousel, the water and the bubbles all respect
  `prefers-reduced-motion`, and content is fully readable with JS disabled
- Stage controls are a proper tablist: `role="tab"`/`tabpanel`, `aria-selected`,
  roving `tabindex`, arrow keys, and a 24px hit area behind the 6px dot
- Autoplay pauses on hover **and** on keyboard focus — the prototype paused on
  hover only, so a keyboard user could not read a slide before it moved
- Card ratings announce one clear sentence ("Rated 4.8 out of 5 from 237
  reviews") instead of the visible "★ 4.8 · 237 reviews" fragment
- Add-to-cart buttons carry the product name in a visually-hidden span, so a
  screen-reader user tabbing a grid of eight identical "Add to cart" buttons can
  tell them apart
- Sold-out controls use `disabled` **and** `aria-disabled` so the reason is
  announced rather than the control just going quiet
- Decorative SVG is `aria-hidden` with `focusable="false"`; the focus ring from
  the original is preserved

---

## Edge cases

All three seeded into the **bestsellers** collection deliberately, so they
render in the shop grid where they can be seen rather than sitting in an
unlinked corner of the admin.

| Case | Product | Handling |
|------|---------|----------|
| **Sold out** | Natural herbal floor cleaner | Sold-out pill replaces the marketing badge — availability outranks a marketing label, and "Best seller" on something unbuyable is worse than nothing. Button disabled and relabelled, no submittable form. |
| **No image** | Organic dishwash liquid gel | On-brand placeholder occupying exactly the same box as a real image, so the grid stays aligned. Not Dawn's grey default. |
| **Long title** | *Gentle hydrating liquid handwash with aloe vera…* (108 chars) | Clamped to three lines; the full string stays in the DOM and in the link's accessible name, so nothing is lost to screen readers or SEO. Handled at the layout level too, via `minmax(0, 1fr)`. |

---

## Gaps

Being straight, as asked.

**Not built: best-selling combos.** The horizontal snap rail with product
stacks. It reuses the media snippet and the price snippet, so the remaining
work is the rail layout, the stack composition and a `product_list` metafield
per combo. Realistically 2–3 hours.

**Not built: reviews rail.** The marquee. This one needs a metaobject to be
done properly rather than eight hardcoded quotes — the shape is specified in
`docs/metafields.md`. It is the section I would build next, because the
metaobject is the interesting part and it is the clearest "where a native field
doesn't exist, solve it properly" case in the file.

**Also not built:** ingredients, how-it-works, proof/stats, range strip,
why-bundles, categories, trust bar, signup, sticky mobile CTA, ticker, the
prototype's nav, and the scroll progress rail. All explicitly bonus.

**Store currency is USD, so prices render as `$200.00` rather than `₹200`.**
The catalogue figures are the prototype's rupee values and the amounts are
correct; only the symbol differs. This is a store setting (Settings → Markets),
not a theme one — a one-minute change I have left to the store owner rather
than reconfiguring markets on a store I was handed.

**Lighthouse has not been run.** The performance work is real and reasoned —
see [Performance](#performance) — but I have not put a number on it, so I am
not claiming one.

**Narrow widths are verified, but not on a real device.** Checked at 1440px and
at a 375px layout viewport: no horizontal overflow, the shop grid falls to two
columns, the bundle tiers to one, the desktop promise rail hides and the mobile
strip takes over. Chrome will not size a window below roughly 500px, so the
375px viewport came from zooming the layout viewport rather than from a device
emulator. That exercises the breakpoints and the overflow behaviour; it does
not exercise touch targets, real DPR, or iOS Safari's `svh` handling — which is
the one place the hero's `min-height: 100svh` could still surprise me.

### What running it on a real store actually caught

Four things that no linter, and no amount of re-reading, would have found.
They are the argument for pushing early rather than building blind:

1. **`inline_richtext` rejects `<br>` and `class`.** The ported headline
   `Clean<br>That<br><span class="lime">Lasts</span>` would not upload at all.
   Split into a plain-text heading plus an accent word — which is the better
   setting anyway, since a marketing team should not be hand-writing HTML.

2. **Dawn hides empty elements.** `base.css` ships
   `div:empty, section:empty, p:empty … { display: none }`. The backdrop's
   depth layers and vignette are *deliberately* empty divs — they paint
   nothing but a gradient. `div:empty` is specificity (0,1,1) and beats
   `.pl-scene` at (0,1,0), so Dawn silently hid the entire backdrop and the
   page fell back to flat brand purple. Qualifying with the parent fixes it.
   Worth knowing for any prototype port: purely decorative empty elements are
   invisible on Dawn by default.

3. **`reviews.*` is a reserved namespace with no standard template.**
   Documented above under metafields.

4. **Stacked state classes are a latent blank-page bug.** The reveal used
   `.pl-rv--armed.pl-rv--in` to out-specify `.pl-rv--armed`. That works until
   something else joins the cascade — and when it loses, every animated
   element on the page is invisible. The two states are now mutually
   exclusive classes that JS swaps, so there is no contest to lose. This is
   the same class of failure I flagged in the original file, and I had
   reintroduced a subtler version of it.

---

## With more time

1. **Push, seed, and actually look at it** — the honest first item.
2. **Combos and the reviews rail**, in that order.
3. **Lighthouse on a throttled connection**, then decide whether the backdrop
   earns its cost on mobile. My instinct is that the water layers should be
   desktop-only, but that is a judgement to make against a number, not a hunch.
4. **A real bundle mechanic.** Right now a tier sells a bundle *product*. A
   merchant who wants genuine mix-and-match wants Shopify Bundles or a cart
   transform — worth scoping properly rather than approximating.
5. **`section.settings` for colour schemes**, so the sections can be dropped on
   a light page rather than assuming the dark backdrop.
6. **Visual regression coverage** — the prototype is a perfect fixture, so a
   Playwright screenshot diff between it and the rendered section at 375 / 768 /
   1440 would make "pixel-accurate" a check rather than a claim. This is the
   thing I would most want in place before doing twenty more of these.
