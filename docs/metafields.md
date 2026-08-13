# Metafield definitions

Four definitions, all on **Product**. `seed/seed.mjs` creates them idempotently;
they are listed here in full so they can also be created by hand in
**Settings → Custom data → Products**, and so the list is reviewable without
running anything.

| Namespace | Key            | Type                     | Used by                          |
| --------- | -------------- | ------------------------ | -------------------------------- |
| `custom`  | `badge`        | Single line text         | Product card pill                |
| `custom`  | `benefit`      | Single line text         | Bundle / combo product captions   |
| `reviews` | `rating`       | Rating (1.0–5.0)         | Product card rating              |
| `reviews` | `rating_count` | Integer                  | Product card review count         |

---

## Why these, and not section settings

The prototype had "Best seller", "★ 4.8" and "237 reviews" typed into the
markup next to each product. Moving those into section settings would have been
the quick port, and the wrong one: the facts belong to the *product*, not to the
homepage. A merchant who reorders the grid, features a product in a second
section, or edits it from the product page expects the badge to travel with it.

So they are product metafields. The card reads them; nothing about them is
homepage-specific.

### `custom.badge`

The pill in the corner of the card — "Best seller", "New", "Top rated". Free
text rather than a fixed list, because a marketing team will want "Back in
stock" or "Limited" during a campaign without waiting on a developer. Blank
means no pill.

Sold-out products ignore this and show a sold-out pill instead: availability is
a fact about the product that outranks a marketing label, and showing "Best
seller" on something nobody can buy is worse than showing nothing.

### `custom.benefit`

The one-line "Cuts grease instantly" caption that appears under each product
inside bundle and combo layouts. In the prototype this was written into the
combo markup, which meant the same product carried a different sentence in
different combos with nothing keeping them consistent.

### `reviews.rating` and `reviews.rating_count`

Deliberately the **standard Shopify namespace**, not a `custom.*` invention.

`reviews.rating` / `reviews.rating_count` are the keys Shopify's own Product
Reviews app and most third-party review apps (Judge.me, Loox, Okendo, Yotpo)
write to. Using them means the day the store installs a real reviews app, the
cards populate from genuine review data with no theme change at all. A
`custom.rating` field would have to be migrated.

`rating` is the `rating` metafield type rather than a decimal, so it carries its
own scale — the card renders "4.8 out of 5" from the field itself instead of
assuming a five-point scale that a future app might not use.

Cards hide the rating block entirely when a product has no rating, rather than
rendering an empty star row.

---

## Creating them by hand

**Settings → Custom data → Products → Add definition**, then for each row:

1. **Name** — as in the table below
2. **Namespace and key** — click *Edit* under the auto-generated one and set it exactly
3. **Type** — as in the table
4. Leave access to the default (storefronts can read it)

| Name         | Namespace and key      | Type                    | Extra                     |
| ------------ | ---------------------- | ----------------------- | ------------------------- |
| Card badge   | `custom.badge`         | Single line text        | —                         |
| Benefit line | `custom.benefit`       | Single line text        | —                         |
| Rating       | `reviews.rating`       | Rating                  | Min `1.0`, max `5.0`      |
| Rating count | `reviews.rating_count` | Integer                 | —                         |

For `reviews.rating` and `reviews.rating_count`, Shopify usually offers these as
**standard definitions** — if the "Rating" and "Rating count" suggestions appear
when you start typing, take them, as they come pre-wired to the same keys.

---

## Metaobjects

None were needed for the three sections built.

The reviews rail, which is not in this submission, is the section that wants
one: a review is a record with an author, a rating, a title, a body and an
optional product reference, and there is no native Shopify object for that
outside a reviews app. The shape it would take:

```
Metaobject: purelane_review
  author         single line text     required
  location       single line text
  rating         integer 1-5          required
  title          single line text     required
  body           multi line text      required
  product        product reference
  verified       boolean
```

The rail would then take a `metaobject_list` setting, so a merchant curates
which reviews appear rather than the section hardcoding them — and the same
metaobject entries could feed a reviews page later without being re-entered.

Noted here rather than built, because the brief asks to be straight about what
was cut.
