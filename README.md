# Shiro

Scrivener's structure, Sudowrite's AI. Your words stay yours.

Shiro is a book-writing app for novelists and non-fiction writers. Projects are plain Markdown
vaults on your own disk, the desktop app works offline with no account, and the AI runs on a
local model, your own API key, or Shiro Cloud. The interface is in English, French, German, Spanish,
Hindi and Japanese.

Download the app for Mac at [meetshiro.com](https://meetshiro.com), or build it from this
repository.

This repository holds the open-source part of Shiro: the desktop app, the shared packages it is
built from and the command-line tool. The desktop app runs on its own, with no Shiro server. The
web and phone apps, the cloud service, the website and the browser extension live in a separate,
private repository and import the same packages.

## What is here

| Path              | Holds                                                                            | Licence  |
| ----------------- | -------------------------------------------------------------------------------- | -------- |
| `packages/core`   | Vault format, binder and metadata model, World mention detection, compile engine | MIT      |
| `packages/editor` | TipTap editor, typography rules per language, CriticMarkup, Yjs binding          | MIT      |
| `packages/sdk`    | Plugin SDK, API client                                                           | MIT      |
| `packages/ui`     | Vue views, components and the design system as CSS variables                     | AGPL-3.0 |
| `packages/ai`     | Context engine, tool prompts per language, model adapters                        | AGPL-3.0 |
| `apps/desktop`    | Tauri shell (macOS, Windows, Linux); the same client also builds for the web     | AGPL-3.0 |
| `apps/cli`        | The `shiro` command-line tool                                                    | AGPL-3.0 |

Each package carries its own `LICENSE` file; anything without one is under the AGPL-3.0 in
[LICENSE](LICENSE). The name Shiro, its logo and the app's pictures, illustrations and music are
not covered by these licences: forks may use the code, not the name or the art. See
[TRADEMARKS.md](TRADEMARKS.md).

Some comments cite design notes as `docs/<topic>`. Only the developer docs (`docs/agents`,
`docs/plugins`, `docs/webhooks.md`) are published here; the others are Shiro's internal notes. Likewise,
some generated drawings and music tables name the `studio/` scripts that made them; those scripts
stay with Shiro, and their output here is Shiro's art (see TRADEMARKS.md).

## Getting started

You need Node 22, pnpm 10 and, for the desktop shell, Rust and the
[Tauri 2 prerequisites](https://v2.tauri.app/start/prerequisites/).

```sh
pnpm install
pnpm dev            # the client in a browser at http://localhost:1420
pnpm tauri dev      # the desktop app
pnpm test           # unit tests (Vitest)
pnpm e2e            # browser tests (Playwright)
pnpm lint && pnpm typecheck
```

## Command-line tool

The `shiro` command compiles, exports, counts and checks any Shiro project or folder of Markdown,
and serves it to AI agents over MCP. It is on npm as
[`@meetshiro/cli`](https://www.npmjs.com/package/@meetshiro/cli) (`npx shiro` runs someone else's
package):

```sh
npx @meetshiro/cli help
```

Or build it from this repository:

```sh
pnpm install
pnpm --filter @meetshiro/cli build
node apps/cli/dist/cli.js help
node apps/cli/dist/cli.js mcp ./MyNovel   # an MCP server on stdio, for any agent
```

`apps/cli/dist` is self-contained: copy it anywhere and run `node dist/cli.js`. Over MCP an agent
gets the same tools as on the desktop app's local server, except `write`, which needs Shiro's own
Write model: the agent writes the prose itself and inserts it with `edit`.

To connect an agent to a Shiro Cloud account instead, use the hosted server at
`https://api.meetshiro.com/mcp`; the ready-made connection files (Claude plugin, Gemini
extension, MCP Registry entry) are in [meetshiro/shiro-mcp](https://github.com/meetshiro/shiro-mcp).

## Design tokens

Colours, type, spacing, radius, shadows and layout sizes come from
`packages/ui/tokens/tokens.json`, the Shiro design system. `pnpm --filter @shiro/ui tokens`
regenerates `tokens.css` (CSS variables for the Paper and Ink themes) and the Tailwind theme from
it. The reading variants in `color.variants`, high contrast and the background tints, are derived
from the Paper and Ink values at build time and set by `data-contrast` and `data-tint` on the root;
a test checks every text pair still passes 4.5:1 in each. Components never hard-code a colour; a
test fails if one does.

## Privacy

The desktop app makes no call to a Shiro server. Fonts are bundled, telemetry is opt-in, and local
projects and local AI never touch the network. A browser test fails on any request that leaves the
app.

## Forks, requests and bugs

Fork Shiro and make it yours. Pull requests from outside are not taken: to ask for something, write
to hello@meetshiro.com, and to report a bug, open an issue. [CONTRIBUTING.md](CONTRIBUTING.md) says
more.
