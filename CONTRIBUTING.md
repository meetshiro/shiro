# Contributing to Shiro

Thank you for helping. A few rules keep Shiro consistent.

## Contributor licence agreement

Every contribution needs a signed contributor licence agreement (CLA) before it can be merged. The
shared packages in this repository also ship inside Shiro's closed web and phone apps, which is
only possible if Shiro can license every contribution under other terms too. The agreement is in
[CLA.md](CLA.md); the CLA assistant asks you to sign it on your first pull request.

## Before you open a pull request

- `pnpm check` (lint, typecheck and unit tests) and `pnpm e2e` pass.
- Every interface string is in both `packages/ui/src/i18n/en.ts` and `fr.ts`, with French
  typography (a non-breaking space before `: ; ! ?`, guillemets « »). No string concatenation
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
   in English and French a title (60 characters at most), a line (50 to 160, it must make sense on
   its own) and the picture's alt text, plus the French post's own `slug`.
2. The picture, `packages/ui/src/assets/whats-new/<id>.webp`, 1600 by 900, taken from the app by a
   test of its own in `apps/desktop/e2e/whats-new-pictures.spec.ts`
   (`SHIRO_PICTURES=1 pnpm e2e whats-new-pictures -g <id>`).
3. The posts on meetshiro.com, written by Shiro's maintainers in the website's own repository: the
   title, lede, date and picture come from the entry.

`packages/ui/test/whatsNew.test.ts` and the website's build hold the shape: an entry without its
picture fails here, and one without its two posts fails the website's build. Never insert an entry below the top: only what is above a writer's
last seen entry is new to them.

## Layout of the code

See the table in [README.md](README.md). Logic in `core`, `editor` and `ai` gets unit tests;
user flows get Playwright tests in `apps/desktop/e2e`.
