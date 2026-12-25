# @shiro/sdk (preview)

The Shiro plugin SDK and API client. MIT licensed.

This is a preview: the plugin API may change before the plugin gallery opens. The full design is
in [docs/plugins/spec.md](../../docs/plugins/spec.md); working examples are in
[examples/plugins](../../examples/plugins).

## Plugins

A plugin is a folder with a `shiro-plugin.json` manifest. It brings any mix of six layers:

| Layer      | What it is                                                        | Runs code |
| ---------- | ----------------------------------------------------------------- | --------- |
| Skills     | `SKILL.md` folders: guidance the chat can turn on                 | No        |
| Actions    | Markdown prompts with front matter: Write, Rewrite, Analyze, Chat | No        |
| Script     | One sandboxed worker that registers commands, exporters, tools…   | Yes       |
| Panels     | UI: drawn by the script with Shiro's components, or an HTML page  | Yes       |
| Connectors | MCP servers the chat can use once the writer turns them on        | No        |
| Story      | Trackers, checks, views, calendars, marks and relation labels     | Some      |

A bare skill folder (a `SKILL.md` and no manifest) installs as a plugin with one skill.

### Permissions

| Permission   | What it allows                                                                           |
| ------------ | ---------------------------------------------------------------------------------------- |
| `read`       | The project card, the outline, scenes, World as of a scene, people's comments, the focus |
| `suggest`    | Text, insertion, field and World proposals, which wait for the writer                    |
| `comment`    | Comments, private to the writer until shared                                             |
| `ai`         | Model calls on the writer's models; the plugin never chooses a model                     |
| `media`      | Image and video jobs on the writer's providers                                           |
| `storage`    | 1 MB of its own per project, kept with the project                                       |
| `ui`         | Panels                                                                                   |
| `network`    | https requests to the `hosts` listed, each approved by the writer once                   |
| `connectors` | Bundled MCP connector definitions                                                        |

Nothing lets a plugin edit prose directly, read another project, or read keys.

### A script

```json
{
  "id": "com.example.word-cloud",
  "name": "Word cloud",
  "version": "0.1.0",
  "description": "The words you use most.",
  "author": "Ines",
  "repository": "https://github.com/example/word-cloud",
  "main": "main.js",
  "permissions": ["read", "ui"],
  "contributes": {
    "commands": [{ "id": "top-words", "title": "Top words", "titleFr": "Mots fréquents" }],
    "panels": [{ "id": "cloud", "title": "Word cloud", "location": "side" }]
  }
}
```

```ts
definePlugin((shiro) => {
  const top = async () => {
    const counts = new Map<string, number>()
    for (const row of await shiro.outline()) {
      const scene = await shiro.scene(row.id)
      for (const w of scene.body.toLowerCase().match(/\p{L}+/gu) ?? [])
        counts.set(w, (counts.get(w) ?? 0) + 1)
    }
    return [...counts].sort((a, b) => b[1] - a[1]).slice(0, 10)
  }
  shiro.commands.register('top-words', async () => {
    await shiro.notify((await top()).map(([w, n]) => `${w} ${n}`).join(', '))
  })
  shiro.panels.register('cloud', async (ui) =>
    ui.list({
      items: (await top()).map(([w, n]) => ui.item({ title: w, subtitle: `${n} times` })),
    }),
  )
})
```

Shiro provides `definePlugin` as a global in the plugin's worker, so a plain `main.js` runs as it
is. With TypeScript, `import { definePlugin } from '@shiro/sdk'` and bundle it into one file.

The script registers what its manifest declares: `commands`, `exporters`, `importers`,
`analyzers` (Analyze menu entries that return comments), `checkers` (grammar and style
underlined as the writer types; see [examples/plugins/grammar](../../examples/plugins/grammar)),
`variables` (for its actions' prompts), `tools` (offered to the chat as
`<last part of the id>_<tool id>`) and `panels`. It
reads with `shiro.project()`, `outline()`, `scene()`, `focus()`, `world.list()`,
`comments.list()`; proposes with `suggest()`, `insert()`, `fields()`, `world.propose()`,
`comments.add()`; and uses `ai.complete()`, `ai.stream()`, `ai.run(action)`, `media.image()`,
`media.video()`, `storage.get/set`, `on(event)`, `notify()`, `panels.open()` and `panels.post()`.

A plugin that fails three times in a row, or takes longer than 30 seconds, is paused until the
writer resumes it. Its AI and media calls count against the writer's credits, under a monthly cap
the writer can set per plugin.

### Panels

Component panels are plain data the script returns; Shiro draws them in both themes:
`stack`, `list`, `item`, `detail`, `heading`, `text`, `form`, `button`, `action`, `tabs`,
`image`, `video`, `progress`, `empty`, `chart` and `table`.

HTML panels (`"html": "panel/index.html"`) run in an `<iframe sandbox="allow-scripts">` with no
network: scripts and styles come inline or from the plugin's own files. The page talks to Shiro
with the MCP Apps protocol (JSON-RPC 2.0 over `postMessage`): `ui/initialize`, then `tools/call`
to the plugin's tools; it receives `ui/notifications/tool-result` when the script calls
`shiro.panels.post()`. Shiro's tokens arrive as `--shiro-*` CSS variables and
[`@shiro/sdk/panel.css`](panel.css) is applied to every page. Images and clips the plugin made
with `media` reach the page as `data:` URLs.

Panels open as a tab beside Shiro and Comments (`side`), a full view under the project (`view`),
a sheet (`sheet`) or a dialog (`dialog`).

### Story data

A plugin can add to Shiro's story data (docs/analysis section 20). Files need no code:

- `contributes.trackers`: tracker files, shown in World › Trackers as the plugin's.
- `contributes.storyChecks`: check files, as in `.shiro/actions/`.
- `contributes.views`: chart view files for Board › Charts.
- `contributes.calendars`: calendar entries the writer can add to the World from Story time.
- `contributes.marks` and `contributes.relations`: mark kinds and relation labels.

An item given as `{ "id": … }` instead of a file is the script's, and needs `main` and the `read`
permission:

```js
definePlugin((shiro) => {
  // A check: findings name scenes the check was given, within two seconds.
  shiro.checks.register('reveal-order', (ctx) => [
    {
      key: 'k',
      message: 'Joss cites the glove too early.',
      passages: [{ scene: ctx.scenes[0].id }],
    },
  ])
  // A view drawn with Shiro's components.
  shiro.views.register('clue-board', async (ui) => ui.table(['Clue'], [['torn glove']]))
  // A calendar engine, for a calendar entry with `engine: plugin:stardate`.
  shiro.calendars.register('stardate', { parse: (text) => null, format: (minutes) => null })
})
```

The script reads with `shiro.data.query`, `shiro.facts.list` and `shiro.facts.at`,
`shiro.findings.list`, `shiro.ledger.list` and `shiro.marks.list`, and records with
`shiro.ledger.add` and `shiro.facts.record` (these need `suggest`) and `shiro.marks.add` (which
needs `comment`). What it records waits in the ledger as found, for the writer to keep. Scenes and entries hidden from Shiro
never reach it. See `examples/plugins/mystery` and `examples/plugins/stardate`.

### Testing

`@shiro/sdk/test` runs a plugin against a fake Shiro, with the app's permission checks:

```ts
import { testPlugin } from '@shiro/sdk/test'

const t = await testPlugin(manifest, setup, { scenes: [{ title: 'Arrival', body: 'The tide…' }] })
await t.host.runCommand('top-words')
expect(t.notes[0]).toContain('tide')
```

A checker runs the same way: `await t.host.runChecker('grammar', { language: 'en', locale: 'en',
paragraphs: ['a apple'] })` returns the issues Shiro would underline.

`parseManifest` checks a manifest and lists every problem; `checkPluginCode` and `reviewRoute`
say what the gallery would do with a package. `createPluginHost` is the app's side.

### The CLI

```sh
shiro plugin new my-plugin --layer panel   # action, skill, structure, template, script or panel
shiro plugin check my-plugin
shiro plugin dev my-plugin                 # the desktop app installs it once you approve it there
shiro plugin pack my-plugin
shiro plugin publish my-plugin
```

## API client

`ShiroClient` calls Shiro's HTTP API, on cloud projects or on the project open in the desktop
app (Settings, Agents, local server):

```ts
import { LOCAL_API, ShiroClient } from '@shiro/sdk'

const shiro = new ShiroClient({ token: process.env.SHIRO_TOKEN!, base: LOCAL_API })
console.log(await shiro.outline())
await shiro.tool('note', { text: 'Check the tide tables for chapter 3' })
```

Writes go through Shiro's tools with the same rules as any agent: in Manual mode they arrive as
proposals the writer applies or rejects.
