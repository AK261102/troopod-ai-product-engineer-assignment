# AI workflow notes

What I delegated on this build, where it failed me, and what I would
systematise if I had to do twenty more.

---

## The shape of it

I ran this as **agent-does-the-volume, I-own-the-spec-and-the-verdict**. Not
autocomplete, and not "generate a theme and hope". The division that worked:

| I did | The agent did |
| --- | --- |
| Read the prototype and decided the four-layer architecture | Wrote the CSS ports rule by rule |
| Decided what becomes a metafield vs a section setting vs a block | Wrote the schemas, then the seeder |
| Decided which three sections to build and which two to cut | Wrote the seed catalogue and rasterised the art |
| Every judgement call in [BUILD-NOTES](BUILD-NOTES.md#what-i-changed-and-why) | Drafted the notes from the commit history |

The rule I hold to: **an agent is allowed to decide *how*, never *whether*.**
Every entry in the "what I changed" table is a decision I made and can defend in
an interview. The agent's job was to execute them without me typing 3,000 lines
of CSS.

## What I delegated, concretely

**Mechanical extraction.** The prototype hides real assets inside itself: 14
base64 SVGs in CSS custom properties, four water layers inlined in the body,
four detailed product SVGs inside shop cards. Scripting the extraction took
minutes and produced the store's actual product images. This was the highest
leverage move in the build — it turned "find or fake product photography" into a
non-problem *and* guaranteed pixel-identical rendering.

**CSS porting.** ~800 lines of prototype CSS → scoped, prefixed section
stylesheets. Genuinely mechanical, genuinely tedious, and the failure mode
(a typo'd value) is caught by looking at the page.

**Schema boilerplate.** Section schemas are verbose and highly patterned. I
specified the settings; the agent wrote the JSON, including presets.

**The seeder.** ~350 lines of Admin API GraphQL — staged uploads, variant bulk
update, inventory set, idempotent find-by-handle. Well-documented API surface,
lots of boilerplate, easy to verify by running it.

## Where it failed me

Four failures, all instructive.

**1. It invented translation keys that do not exist.** The card and price
snippets called `products.product.regular_price` and
`general.accessibility.image_unavailable`. Both are plausible. Both are wrong —
Dawn nests them at `products.product.price.regular_price`, and the second does
not exist at all. `shopify theme check` caught all four as errors in about ten
seconds.

*The lesson:* an agent's failure mode is not gibberish, it is **confident,
idiomatic-looking wrongness**. Plausibility is exactly what makes it dangerous.
A linter that knows the platform is worth more than any amount of re-reading.

**2. It duplicated an `xmlns` attribute** while extracting SVGs, because the
guard checked whether the string *started with* `<svg xmlns` when the real
markup was `<svg viewBox="…" xmlns="…">`. Every rasterised image came out as a
red XML parser error page. Caught only because I rendered one and **looked at
it**.

*The lesson:* the check has to be on the artefact, not on the code that makes
it. "The script ran without errors" and "the PNG contains a bottle" are
different claims.

**3. It wrote a `git commit` that swept unrelated files** into a commit whose
message described only one of them. Commit history is explicitly graded here,
and a message that lies about its diff is worse than a terse one. I reset and
rebuilt the history into one commit per concern.

*The lesson:* `git add -A` is where agents quietly destroy reviewability. Stage
explicitly, per concern.

**4. It initially wanted hero and tier prices as typed section settings.** That
is a perfectly reasonable-looking schema and it violates the central
requirement — real Shopify data. Caught in review, before code. Cheapest
possible place to catch it.

*The lesson:* the review that matters is on the **plan**, not the diff. Ten
minutes on the architecture saved an hour of rework.

## The pattern underneath

The failures split cleanly:

- **Verifiable by a machine** (wrong locale keys, invalid Liquid, malformed
  JSON) → caught free by `shopify theme check`, `node --check`, `json.load`.
- **Verifiable only by looking** (broken PNG, wrong spacing, animation not
  firing) → caught only by rendering the artefact.
- **Not verifiable at all** (should this be a metafield?) → the agent has no
  opinion worth trusting, and this is the part of the job that is actually mine.

Most of what went wrong was in category two, which is precisely the category
that "the tests pass" does not cover.

## What I'd systematise for twenty more of these

**1. A verification gate the agent cannot skip.**
`shopify theme check --fail-level error`, `node --check` on every script, and
JSON parse on every template, as a pre-commit hook. Four errors in this build
were caught by the first of those. Non-negotiable, and free.

**2. Visual regression as the definition of done.**
For a "make it look exactly like this file" job, the prototype *is* the
fixture. A Playwright harness that screenshots the prototype and the rendered
section side by side at 375 / 768 / 1440 and diffs them would convert
"pixel-accurate" from a claim into a check. This is the single highest-value
thing I would build first, because it is the one thing an agent cannot
self-certify and it is the requirement at the top of every brief of this kind.

**3. A house context pack.**
Most of my correction budget went on things that are constant across every
project: scope CSS to a wrapper so it cannot leak into Dawn's other templates;
never `git add -A`; prices come from variants; mount/teardown against
`shopify:section:*`; handle sold-out / no-image / long-title in the shared card,
not per section. That is a document, written once, that would have prevented
failures 3 and 4 outright.

**4. A section scaffold.**
Every section here has the same skeleton: `.purelane` wrapper, scoped
stylesheet, `data-purelane-reveal`, depth attribute, schema with presets,
locale-backed strings. Generating that shell removes the most repetitive work
and, more usefully, makes the conventions structural rather than remembered.

**5. Extraction as a first-class step.**
"Mine the prototype for real assets before writing any code" paid for itself
several times here. For a repeatable pipeline it is a script: pull every data
URI and inline SVG out of a prototype, rasterise, and emit a seed catalogue
stub. Most agency prototypes hide their assets the same way.

**6. Keep the agent off the irreversible surface.**
Extraction, CSS, schemas, seeders: delegate freely, all reversible. Pushing a
theme to a live store, running a seeder against production, force-pushing:
mine, every time. Nothing on this build touched a live store without me.

## The honest summary

The agent wrote most of the lines. It did not make a single decision in the
"what I changed and why" table, and every one of its four failures was caught by
either a platform linter or by me looking at the actual output. That ratio —
delegate the volume, own the spec and the verdict, and never trust a self-report
over an artefact — is the workflow, and it is what makes running several of
these in parallel plausible rather than reckless.
