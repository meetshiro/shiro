# House rules for the code

What a change to Shiro keeps to. They are also useful in a fork, where nobody has to follow them.

## Before a change goes in

- `pnpm check` (lint, typecheck and unit tests) and `pnpm e2e` pass.
- Every interface string is in each language's file in `packages/ui/src/i18n` (`en`, `fr`, `de`,
  `es`, `hi`, `ja`), with that language's typography (in French, a non-breaking space before
  `: ; ! ?` and guillemets « »). No string concatenation
  for sentences.
- Copy follows the brand book: sentence case, no emoji, no exclamation marks, no em dashes.
  The website's English headings are the exception: they are in title case.
- Colours, type and spacing come from the design tokens only.
- Both themes (Paper and Ink) are checked; every control works by keyboard, with a visible focus
  ring and a screen-reader label.
- Local projects and local AI never touch the network.

## What's new

A change a writer would notice (a new feature, a new tool, a change in how something works or what
it costs) gets an entry in What's new: a card in the app's corner and a post on meetshiro.com, both
made from the same words. Fixes, refactors, internal tools and docs get none; small changes that
ship together can share one. Entries are written when a release is prepared (`pnpm ship news` in
Shiro Cloud lists what merged since the website that is live), not in each pull request.

An entry is three things, in one commit:

1. At the top of `PRODUCT_UPDATES` in `packages/ui/src/whatsNew/updates.ts`: a permanent kebab-case
   `id` (the post's address and what each writer's "seen" holds), the date, the picture's file, and
   in each language a title (60 characters at most), a line (50 to 160, it must make sense on its
   own) and the picture's alt text, plus the post's own `slug` in every language but English.
2. The picture, `packages/ui/src/assets/whats-new/<id>.webp`, 1600 by 900, taken from the app by a
   test of its own in `apps/desktop/e2e/whats-new-pictures.spec.ts`
   (`SHIRO_PICTURES=1 pnpm e2e whats-new-pictures -g <id>`).
3. The posts on meetshiro.com, written by Shiro's maintainers in the website's own repository: the
   title, lede, date and picture come from the entry.

`packages/ui/test/whatsNew.test.ts` and the website's build hold the shape: an entry without its
picture fails here, and one without its posts fails the website's build. Never insert an entry below the top: only what is above a writer's
last seen entry is new to them.

## Design tokens

Colours, type, spacing, radius, shadows and layout sizes come from
`packages/ui/tokens/tokens.json`, the Shiro design system. `pnpm --filter @shiro/ui tokens`
regenerates `tokens.css` (CSS variables for the Paper and Ink themes) and the Tailwind theme from
it. The reading variants in `color.variants`, high contrast and the background tints, are derived
from the Paper and Ink values at build time and set by `data-contrast` and `data-tint` on the root;
a test checks every text pair still passes 4.5:1 in each. Components never hard-code a colour; a
test fails if one does.

## Layout of the code

See the table in [README.md](../README.md). Logic in `core`, `editor` and `ai` gets unit tests;
user flows get Playwright tests in `apps/desktop/e2e`.
