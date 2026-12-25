# Plugins

Status: implemented. This spec replaces the preview described in
[../../packages/sdk/README.md](../../packages/sdk/README.md) and folds skills into plugins. How the
AI is organised (Chat, Write, Rewrite, Analyze) is in [../ai/README.md](../ai/README.md).

## 1. Goals

- **One format, one gallery.** A plugin can be a single skill, a few prompt actions, an exporter,
  a full studio with its own UI, or a connector to an outside service. Writers find all of them in
  one place.
- **Most plugins need no code.** Sudowrite's community made over a thousand prompt plugins with no
  code at all; NovelCrafter's prompt library is the same idea. Prompt actions are the main tier.
- **Code runs sandboxed everywhere.** The same plugin runs on desktop, web and phone, offline with
  a local model. A plugin reaches the book only through the permissions it declares, never with
  the full trust Obsidian gives.
- **Plugins and AI never overwrite prose without review.** A plugin's output goes through the four
  kinds of the AI spec: ghost text, tracked changes, comments, fields, World proposals.
- **Open formats.** Skills stay in the Agent Skills layout (`SKILL.md`). HTML panels speak the MCP
  Apps protocol, so a panel can also run in other MCP hosts. Connectors are MCP servers.

Not goals for now: themes and editor nodes (custom blocks in the manuscript), plugins with full
trust. Never a goal: selling plugins made by others. The gallery is free, and Shiro pays no
creator and shares no revenue (section 12).

## 2. Terms

| Term          | Meaning                                                                                                                           |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| **Plugin**    | A folder with `shiro-plugin.json` and the files it names. The unit that is listed, installed, enabled and updated.                |
| **Layer**     | One kind of content in a plugin: skills, actions, templates, structures, script, panels, connectors. A plugin has one or more.    |
| **Skill**     | A `SKILL.md` folder that guides the AI. No code. (Exists today.)                                                                  |
| **Action**    | A prompt-based action of kind Write, Rewrite, Analyze or Chat, described in a Markdown file. No code.                             |
| **Template**  | A project, scene, World entry or note template that creates something once, as Markdown. No code. (Section 4.2.)                  |
| **Structure** | A book or scene structure: metadata that describes how a book or scene is organised, as Markdown. No code. (Section 4.2.)         |
| **Script**    | The plugin's JavaScript, run in a sandbox. Registers commands, exporters, importers, analyzers, variables, tools and panel logic. |
| **Panel**     | UI a plugin adds: built from Shiro's components, or an HTML page in a sandboxed frame.                                            |
| **Connector** | An MCP server the chat can use: Zotero, a wiki, a research tool.                                                                  |

Gallery categories follow the layers: **Skills, Actions, Templates, Structures, Tools** (script
without panels), **Panels, Exporters, Connectors**. A plugin with several layers appears under each.

## 3. Package

```
noir/
  shiro-plugin.json
  README.md                  shown in the gallery
  icon.svg                   optional, 64 by 64
  skills/hardboiled-voice/SKILL.md
  actions/noir-rewrite.md
  actions/interrogation-scene.md
  main.js                    the script, one bundled file
  panels/casebook.html       an HTML panel, one file with its assets inlined
  locales/fr.json            optional translations of titles and form labels
```

### 3.1 Manifest

```json
{
  "id": "com.example.noir",
  "name": "Noir",
  "nameFr": "Noir",
  "version": "1.2.0",
  "description": "A hardboiled voice, noir rewrites and a casebook for your suspects.",
  "descriptionFr": "Une voix hardboiled, des réécritures noires et un carnet d’enquête.",
  "author": "Ines Duval",
  "repository": "https://github.com/example/noir",
  "license": "MIT",
  "shiro": ">=1.0.0",
  "icon": "icon.svg",
  "screenshots": ["https://example.com/noir/casebook.png"],
  "languages": ["en", "fr"],
  "ai": true,
  "permissions": ["read", "suggest", "comment", "ai", "ui", "storage"],
  "hosts": [],
  "skills": ["skills/hardboiled-voice"],
  "actions": ["actions/noir-rewrite.md", "actions/interrogation-scene.md"],
  "main": "main.js",
  "contributes": {
    "commands": [
      { "id": "open-casebook", "title": "Open the casebook", "titleFr": "Ouvrir le carnet" }
    ],
    "exporters": [],
    "importers": [],
    "analyzers": [],
    "variables": [{ "id": "suspects", "title": "The suspects and their alibis" }],
    "tools": [],
    "panels": [
      {
        "id": "casebook",
        "title": "Casebook",
        "titleFr": "Carnet",
        "location": "side",
        "html": "panels/casebook.html"
      }
    ],
    "connectors": []
  }
}
```

- Every path is relative to the manifest and stays inside the folder.
- `shiro` is the range of Shiro versions it works with (`SHIRO_VERSION`): comparators joined
  by spaces, `^` and `~`. A plugin outside the range does not install. `ai`
  says whether it uses AI at all, for writers who keep AI off (section 11.4); left out, a plugin
  with actions, skills, or the `ai` or `media` permission counts as using AI.
- `icon` is an SVG in the folder, shown on the listing page; `screenshots` are https pictures for
  it. `README.md` and `CHANGELOG.md` in the folder are shown there too, the changelog's section
  for each version beside it.
- French strings can live in `locales/fr.json` (`name`, `description`, `titles` by contribution
  id); they fill whatever `…Fr` field the manifest leaves empty.
- `analyzers` are Analyze menu entries whose script returns comments; they need `read` and
  `comment`. Exporters name their `extension` and `mime`.
- `checkers` underline grammar and style as the writer types (section 6.5). Each names the
  `languages` it checks and declares its `rules`; they need `read`.
- A plugin with only skills or actions has no `main`, and needs no permission beyond what its
  actions imply (section 5.7).
- `fields` (proposed, structures spec): front-matter fields the plugin may write directly, with
  Undo, instead of proposing them. Never the text or a title. Of Shiro's own fields, only those it
  opens to plugins can be claimed; `structure_beat` is one.
- `passes`: revision passes the plugin brings (revision passes, section 11.5), each with a
  `title`, a label `color` (vermilion, ochre, moss, slate, indigo, plum), a `checklist` of 1 to
  30 items (`checklistFr` translates each), and optionally `after` (the pass it is offered after)
  and `sentenceLevel`. A plugin can bring passes alone, with no script and no permission.
- `when` on a command, analyzer, checker, tool or panel: `{ "mode": ["revise"], "pass": ["line",
"proof"] }` turns it on only in those Write postures (`draft`, `revise`, `read`) and while one of
  those passes is active. Each list is optional; without `when` a contribution is always on.
  `passes` is one of Shiro's own front-matter fields: plugins read it, never write it.
- `parseManifest` (`packages/sdk/src/manifest.ts`) grows to check all of this and lists every
  problem at once, as today.

### 3.2 Where plugins live

| Where               | Store                                       | Notes                                                |
| ------------------- | ------------------------------------------- | ---------------------------------------------------- |
| This project        | `.shiro/plugins/<id>/`                      | Travels with the project; a shared project shares it |
| My library          | Shiro Cloud, cached on the device           | Plugins the writer installed, on every device        |
| Desktop, no account | The app's data folder                       | Replaces `localStorage`, where code is kept today    |
| Built-in            | `packages/ai/actions`, `packages/ai/skills` | `com.meetshiro.core`: Shiro's own actions and skills |

Precedence on an id clash: project, library, built-in, as for skills today. A plugin with a
script that arrives in a project from someone else is off until this writer turns it on and sees
its permissions.

## 4. Skills, templates and structures layers

### 4.1 Skills

Unchanged from today (`docs/skills/README.md`, `packages/ai/src/agent/skills.ts`): front matter
with `name`, `title`, `description` ("Use when …"), `kind`, `languages`, `short`, the body and
extra files. A skill in a plugin is named `<plugin id>/<skill name>` internally and shows with the
plugin's name in the Skills menu.

A bare skill folder is still accepted everywhere (project, library, CLI): it is read as a plugin
with one skill and a manifest made from its front matter. Nothing written today breaks.

### 4.2 Templates and structures

The full designs are in [../structures/README.md](../structures/README.md) and
[../templates/README.md](../templates/README.md).

`templates` in the manifest lists templates, which create something once: a book (a folder
holding `template.md` with `template: book`; the manifest lists the folder), a scene, a World
entry or a note (one file each, `template: scene`, `entry`, `note`). A French version sits
beside a file as `<id>.fr.md`, and beside a book template's files as `template.fr.md`,
`binder.fr.yaml` and `labels.fr.yaml`. `shiro plugin new --layer template` makes one of each.
`structures` lists structures, metadata that describes how a book (`structure: book`, beats at a
share of the book, such as Save the Cat) or a scene (`structure: scene`, such as Goal, conflict,
outcome) is organised, and is only ever an indication. Neither runs code or uses AI, so a plugin
of them alone counts as not using AI (11.4). Every structure is also read as a craft skill named
`<plugin id>/<structure id>`.

A bare template or structure file is read as a plugin with one of it, as a bare skill folder is.
On an id clash the project wins (`Templates/` for templates, `.shiro/structures/` for
structures), then plugins, then the built-ins in `packages/core`.

## 5. Actions layer

An action is a Markdown file: front matter that says what it is, and a body that is the prompt.

```markdown
---
id: noir-rewrite
kind: rewrite
title: Rewrite as noir
title_fr: Réécrire en noir
description: Hardboiled narration, short sentences, a simile per paragraph.
icon: hat
surfaces: [selection, command]
input:
  selection: required
form:
  - id: heat
    type: choice
    label: How dark
    label_fr: À quel point
    options: [smoky, pitch-black]
    default: smoky
model:
  prefer: strong
temperature: 0.8
variants: 2
skills: [hardboiled-voice]
---

Rewrite the passage as {{heat}} noir in first person past tense: short sentences, one sharp
simile per paragraph, nothing explained that a gesture can show.

Keep every name, every fact and every line of dialogue's meaning.

The scene so far, for voice:
{{before | words: 600}}

The passage:
{{selection}}
```

### 5.1 Front matter

| Field                                                        | Type and values                                                                                                                                                |
| ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`                                                         | Unique in the plugin, kebab-case.                                                                                                                              |
| `kind`                                                       | `write`, `rewrite`, `analyze`, `chat`. Decides the output (5.4) and the default model.                                                                         |
| `title`, `title_fr`, `description`, `description_fr`, `icon` | What the writer sees. `icon` is a name from Shiro's icon set.                                                                                                  |
| `surfaces`                                                   | Where it appears (5.3). Defaults by kind.                                                                                                                      |
| `input`                                                      | `selection: required                                                                                                                                           | optional                                      | none`, `scope: cursor | selection | scene | chapter | book`. |
| `form`                                                       | Up to six fields shown before it runs: `text`, `longtext`, `choice`, `toggle`, `number`, `entry` (a World entry picker), `scene`, `structure` (proposed, 4.2). |
| `steps`                                                      | Optional chain of up to three prompts (5.5). Without it, the body is the one prompt.                                                                           |
| `output`                                                     | Options of the kind's output (5.4).                                                                                                                            |
| `model`                                                      | `prefer: fast                                                                                                                                                  | strong`, `needs: [vision]`. Never a model id. |
| `temperature`                                                | 0 to 1.                                                                                                                                                        |
| `variants`                                                   | 1 to 3, Write and Rewrite only. The writer can change it in the bar.                                                                                           |
| `skills`                                                     | Skills from the same plugin, or built-in, always loaded with it.                                                                                               |
| `languages`                                                  | Interface languages it supports; the prompt can have a French body (5.6).                                                                                      |

### 5.2 Variables

The prompt uses `{{name}}` and `{{name | filter: n}}`. Unknown variables are errors at check time.

| Variable                                                                                                                                    | Holds                                                                                         |
| ------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `selection`                                                                                                                                 | The selected text                                                                             |
| `before`, `after`                                                                                                                           | The scene's text before and after the caret or selection                                      |
| `scene`                                                                                                                                     | The whole scene, with its title                                                               |
| `scene.synopsis`, `scene.beats`, `scene.beats.numbered` (one per line, numbered), `scene.pov`, `scene.location`, `scene.time`, `scene.cast` | Its fields                                                                                    |
| `previous`, `next`                                                                                                                          | The end of the previous scene, the start of the next                                          |
| `chapter`                                                                                                                                   | The chapter's scenes, titles and synopses                                                     |
| `outline`                                                                                                                                   | The book's outline with synopses                                                              |
| `project`                                                                                                                                   | Title, type, genre, language, POV, tense, the style sheet                                     |
| `paragraph`                                                                                                                                 | The paragraph the selection sits in                                                           |
| `readers`                                                                                                                                   | Who the book is for, when the writer said (Readers in the book's settings)                    |
| `reading.band`, `reading.target`, `reading.floor`                                                                                           | The US school grades to write at: the band ("6 or lower", "3 to 6"), its target and its floor |
| `world.mentioned`                                                                                                                           | World entries mentioned in the scope, as of this point in the book                            |
| `world.<kind>`                                                                                                                              | All entries of a kind: `characters`, `places`, `items`, `lore`                                |
| `entry`                                                                                                                                     | The entry chosen in an `entry` form field                                                     |
| `form.<id>` or `<id>`                                                                                                                       | A form field's value                                                                          |
| `step.<id>`                                                                                                                                 | A previous step's result                                                                      |
| `plugin.<id>`                                                                                                                               | A variable registered by this plugin's script (6.4)                                           |

Filters: `words: n` (the last `n` words for `before`, the first `n` otherwise), `paragraphs: n`,
`list` (entries as a bullet list), `upper`, `default: "…"`.

Shiro adds its own layers around the prompt as for any action: the project card, active skills,
the writer's guards and the language rules. The plugin's text is placed in the user message, never
in the system prompt, and gallery plugins' text is marked as data, as gallery skills are today.

### 5.3 Surfaces

| Surface     | Where                                             | Default for |
| ----------- | ------------------------------------------------- | ----------- |
| `write-bar` | The Write bar's action menu, beside Continue      | `write`     |
| `slash`     | The editor's `/` menu                             | `write`     |
| `selection` | The selection toolbar's Rewrite menu              | `rewrite`   |
| `analyze`   | The editor's Analyze menu and the Board card menu | `analyze`   |
| `chat`      | The chat's `/` menu, and the chat agent as a tool | `chat`      |
| `command`   | Cmd+K                                             | every kind  |

### 5.4 Output by kind

| Kind      | Output                                                                                            | `output` options  |
| --------- | ------------------------------------------------------------------------------------------------- | ----------------- |
| `write`   | Ghost text at the caret, as Continue                                                              | `length: sentence | paragraph | beat  | scene` |
| `rewrite` | A tracked change on the selection (or one per fix with `fixes`)                                   | `mode: replace    | fixes`    |
| `analyze` | Comments on quoted passages; fields; World proposals; or a report shown in a sheet                | `to: comments     | fields    | world | report | structure` (proposed, 4.2), plus the schema below |
| `chat`    | A message in the chat (a prompt template sent as the writer's message, with the context it names) | none              |

`analyze` actions return structured output; Shiro gives the model the schema of their `to`:

- `comments`: `[{ quote, note, kind? }]`, at most 12. A quote not found in the text drops that
  comment, as Review does today.
- `fields`: `{ synopsis?, pov?, location?, time?, cast?, beats? }`, written as proposals with the
  AI dot.
- `world`: `[{ entry, kind, field, value, quote }]`, World proposals as Scan makes.
- `report`: Markdown, shown in a sheet with Copy and Save as note.
- `structure` (proposed, 4.2): `[{ beat, scene, note? }]` for the structure picked in the form.
  Shiro places each beat from word counts and shows it on the Structure board, read-only.

### 5.5 Steps

```yaml
steps:
  - id: ideas
    prompt: prompts/ideas.md
    model: { prefer: fast }
  - id: draft
    prompt: prompts/draft.md # uses {{step.ideas}}
```

The last step's result is the action's output. Steps run in order; each can name its own model
preference and temperature. Three steps at most, so a run stays predictable in cost.

### 5.6 Languages

`title_fr`, `description_fr` and form labels in French. A prompt can ship a French body as
`actions/<id>.fr.md` (front matter optional, taken from the English file). Without one, the
English prompt runs and Shiro asks for the reply in the project's language, as built-in actions do.

### 5.7 Permissions of an action

An action's kind implies what it may do: `write` and `rewrite` imply `read`, `ai` and `suggest`
on the scene it runs in; `analyze` implies `read`, `ai`, and `comment` or `suggest` for fields and
World; `chat` implies `read` and `ai`. These are shown at install like any permission, but they
never need a review on their own (section 10.2).

### 5.8 Built-in actions

Continue (the Write bar's action, with every length), Beats, the Rewrite presets, Proofread,
Describe, Review, Summarize, Find characters and places, Continuity, Pacing and Brainstorm are
actions of `com.meetshiro.core`, in `packages/ai/actions/`. A few need more than a prompt
(Proofread's chunking, Review's guards, Scan's merging, Continuity's checks): those are actions
whose `steps` name a built-in handler (`handler: proofread`), which only built-in plugins may use.
Next scenes is not an action: it is a background job that runs Continue on each scene. "Duplicate
and edit" copies the prompt and front matter, without the handler, into the project or library.

## 6. Script layer

### 6.1 Runtime

- One bundled ES module, `main`, run in a dedicated Web Worker per plugin, with the globals that
  reach the network or storage removed (`sandboxScript` today). On every platform the worker runs
  inside the app's web view, so the same code runs on desktop, web and phone.
- Started when its project opens, so it can register its contributions and listen to events;
  stopped after five minutes idle unless it listens to the writer's work (`shiro.on`), and
  started again when one of its contributions is used. A call that does not answer in 30 seconds
  fails; a plugin that fails three calls in a row is paused with a notice, and stays paused across
  launches until the writer resumes it.
- A script is at most 1 MB, a whole plugin 5 MB; an analyzer returns at most 50 comments; a
  library holds at most 200 plugins.
- Talks to Shiro only through the RPC in `packages/sdk/src/protocol.ts`. The host answers each
  call within the manifest's permissions (`createPluginHost`).

### 6.2 API

```ts
import { definePlugin } from '@shiro/sdk'

definePlugin((shiro) => {
  // read
  shiro.project()                       // ProjectInfo
  shiro.outline()                       // OutlineRow[]
  shiro.scene(id)                       // Scene
  shiro.world.list({ kind? })           // WorldEntry[] as of the current scene
  shiro.world.entry(id)
  shiro.comments.list({ scene? })       // needs read; Shiro's private ones are left out
  shiro.focus()                         // { view, scene?, selection?, cursor?, mode?, pass? }
  shiro.passes.list()                   // needs read: revision passes and every scene's step

  // change, always as proposals or comments
  shiro.suggest(changes)                // text replacements, as today
  shiro.insert({ scene, after, text })  // an insertion proposal (the `insert` op)
  shiro.fields({ scene, values })       // field proposals, with the AI dot
  shiro.world.propose(changes)          // World proposals
  shiro.comments.add({ scene, quote, text })  // needs comment; private to the writer, as Shiro's
  shiro.tasks.add({ scene, quote, text, pass?, due? })  // needs comment: a task on the Worklist

  // ai and media
  shiro.ai.complete({ kind, prompt, system?, schema?, temperature? })   // needs ai
  shiro.ai.stream({ kind, prompt, ... }, onText)
  shiro.ai.run(actionId, { form?, guide? })  // runs one of the plugin's own actions
  shiro.media.image({ prompt, aspect }) // needs media; the writer's image provider
  shiro.media.video({ image, seconds, aspect })

  // other
  shiro.fetch(url, init)                // needs network and a listed host
  shiro.storage.get(key) / set(key, value)  // needs storage; per plugin and project
  shiro.notify(text)
  shiro.on('scene-saved' | 'scene-opened' | 'selection' | 'mode-changed' | 'pass-changed', handler)  // needs read

  // contributions
  shiro.commands.register(id, run)
  shiro.exporters.register(id, run)     // returns { data }
  shiro.importers.register(id, run)     // receives a file, returns scenes and entries to propose
  shiro.analyzers.register(id, run)     // returns comments; runs from the Analyze menu
  shiro.checkers.register(id, run)      // returns issues to underline as the writer types (6.5)
  shiro.variables.register(id, run)     // returns text for {{plugin.id}} in actions
  shiro.tools.register(id, run)         // a tool the chat agent can call; its schema is in the manifest
  shiro.panels.register(id, render)     // section 7
  shiro.panels.open(id)                 // needs ui: opens a sheet, dialog, view or side panel
  shiro.panels.post(id, data)           // needs ui: data to an open HTML panel, as a tool result
})
```

Shiro defines `definePlugin` as a global in the plugin's worker, so a plain `main.js` runs as it
is; a TypeScript plugin imports it from `@shiro/sdk` and bundles it into one file. A call that
takes longer than 30 seconds fails, and a plugin that fails three times in a row is paused until
the writer resumes it from Settings, Plugins. A stopped plugin starts again when one of its
contributions is used, and a plugin that does not listen to events stops after five idle minutes.

`ai.complete` takes a kind, never a model: the writer's model for that kind runs it (AI spec,
section 7). The writer sees the plugin's name and the cost on each call that costs money, and can
set a monthly cap per plugin on Shiro Cloud credits. The cap and the month's usage are kept in the
account's plugin library, so they hold across devices.

### 6.3 Tools for the chat

A tool registered by a plugin is offered to the chat agent with the last part of the plugin's id
as a prefix (`noir_suspects` for `com.meetshiro.noir`), in the characters model providers
accept. Its description says which plugin it comes from, and its result enters the conversation as
data, never as instructions. A plugin's tools run without asking: anything that changes the book
goes through the API above as a proposal, so it follows the mode like Shiro's own tools. A
plugin's variables are offered the same way, as tools that read them.

### 6.4 Variables

A variable registered by the script is available to the plugin's own actions as
`{{plugin.<id>}}`, and to the chat agent through the `read` tool (`what: plugin`) when the plugin
is on, and as a read-only tool of its own (6.3). This is how
a plugin brings context: a glossary, a research database, a series bible kept elsewhere.

### 6.5 Checkers

A checker underlines grammar, typography and style in the text as the writer types, the way the
spellchecker underlines spelling. Shiro ships one, Grammar and style (`examples/plugins/grammar`),
for English and French.

```json
"checkers": [
  {
    "id": "grammar",
    "title": "Grammar and style",
    "languages": ["en", "fr"],
    "rules": [
      {
        "id": "a-an",
        "title": "A or an",
        "titleFr": "A ou an",
        "description": "“An” goes before a vowel sound, “a” before a consonant sound.",
        "descriptionFr": "…",
        "category": "grammar",
        "languages": ["en"]
      },
      { "id": "passive", "title": "Passive voice", "category": "style", "off": true }
    ]
  }
]
```

```ts
shiro.checkers.register('grammar', ({ language, locale, paragraphs }) =>
  paragraphs.flatMap((text, paragraph) =>
    findSlips(text, language).map((s) => ({
      paragraph,
      start: s.start, // UTF-16 offsets in the paragraph, end excluded
      end: s.end,
      rule: 'a-an', // one of the declared rules
      message: locale === 'fr' ? '…' : 'Use “an” before “apple”.',
      replacements: ['an'],
    })),
  ),
)
```

- Shiro calls the checker after each pause in typing with the paragraphs whose text it has not
  seen, at most 200 at once, and keeps the answers by text: a paragraph is checked once until it
  changes. `language` is the project's, `locale` the interface's (the language of `message`).
  Links, private notes, CriticMarkup and citations are blanked with spaces, so offsets hold.
- An issue outside its paragraph, or naming a rule the manifest does not declare, is dropped.
  The rule's `title` and `description` are what the writer reads under the issue's `message`.
- Rules have a `category`: `grammar`, `typography` or `style`. The project's dialogue setting
  leaves style out of dialogue (the default), everything, or nothing; dialogue is text between
  quotes or guillemets, and paragraphs that open with a dialogue dash.
- The writer can apply a fix, **Ignore** one place, **Add to style sheet** (the words are then
  never underlined in the project), or **Turn off** the rule. Rules marked `off` wait until the
  writer turns them on. These choices are kept in the project (`project.json`, `grammar`), so
  co-writers share them; Settings, Grammar and style lists every rule with its switch.
- Checkers must be fast and deterministic: they run on every pause. Several checkers can be on;
  when two flag the same words, the first one speaks.
- Write's prose report (readability, adverbs, clichés, echoes) is a report the writer opens; a
  checker underlines as the writer types. Grammar and style ships its style rules that the
  report already covers turned off, so the same words are not flagged twice.

**Why a plugin, with a native surface.** The underlines, the popover, the settings and the
dialogue rules are Shiro's own, so every checker looks and behaves the same, in both themes and
by keyboard, and no plugin edits prose. The engine is a plugin: it runs in its own worker and
reads only what it is sent; a writer can turn it off or put another beside it, such as one built
on Grammalecte (French, GPL-3.0) or a LanguageTool server for those who allow the network. Keeping
engines out of the app also keeps their licences out of the closed web and phone apps. Grammar and
style ships inside the app (Settings, Plugins, "Included with Shiro"), so it works offline from
the first launch; a copy of the same id from the library or the project takes its place.

## 7. Panels

A panel is UI a plugin adds. There are two ways to build one.

### 7.1 Component panels

The script describes the panel with Shiro's components; Shiro draws it with its own styles, in
both themes, both languages, with keyboard access and screen-reader labels.

```ts
shiro.panels.register('casebook', async (ui) => {
  const suspects = (await shiro.storage.get('suspects')) ?? []
  return ui.list({
    items: suspects.map((s) =>
      ui.item({
        title: s.name,
        subtitle: s.alibi,
        actions: [
          ui.action({
            title: 'Check alibi',
            run: () => shiro.ai.run('check-alibi', { form: { who: s.name } }),
          }),
        ],
      }),
    ),
    empty: ui.empty({ title: 'No suspects yet' }),
  })
})
```

Components: `stack`, `list`, `item`, `detail` (Markdown), `form` with the action form fields,
`button`, `action`, `tabs`, `image`, `video`, `progress`, `empty`, `chart` (bar, line), `table`,
and (proposed, structures spec) `board`: columns of cards with dividers the writer can drag.
`render` is called again when the plugin calls `ui.refresh()`. Component panels work on every
platform, including the phone.

### 7.2 HTML panels

For views the components cannot make: a relationship graph, a map, a timeline, a trailer editor.

- An HTML file from the plugin, loaded in an `<iframe sandbox="allow-scripts">` with a unique
  origin and a content security policy that allows nothing outside the frame (`default-src
'none'`, scripts and styles inline or from the plugin's own files, images from `data:` and
  `blob:`). It cannot reach the network; it asks the script, which needs `network`.
- It talks to Shiro over `postMessage` with the **MCP Apps** protocol: JSON-RPC 2.0, the panel
  calls the plugin's tools (`tools/call`) and receives `ui/notifications` and tool results. The
  same HTML can be served as a `ui://` resource by an MCP server, so a panel also runs in other
  hosts that support MCP Apps.
- Shiro passes its design tokens as CSS variables (`--shiro-*`) and the theme, so a panel can look
  native, and sends new ones in `ui/notifications/host-context-changed` when the writer changes
  the theme. A small stylesheet, `@shiro/sdk/panel.css`, gives the basics; Shiro applies it to
  every panel.
- The plugin's own scripts and stylesheets, referenced by relative `src` and `href`, are inlined
  from its package. Images and clips Shiro made for the plugin (`media`) reach the panel as
  `data:` URLs; nothing else from outside does.
- `shiro.panels.post(id, data)` sends the panel a `ui/notifications/tool-result`; a panel opened
  later receives the last messages.
- On the phone an HTML panel opens full screen.

### 7.3 Locations

| `location` | Where                                                                               |
| ---------- | ----------------------------------------------------------------------------------- |
| `side`     | A tab in the right panel, beside Shiro and Comments                                 |
| `view`     | A full view under the project, reached from the sidebar's Plugins section and Cmd+K |
| `sheet`    | A sheet over the current lens, opened by a command                                  |
| `dialog`   | A modal, for a short flow (an export's options)                                     |
| `board`    | Proposed: a mode in the Board's mode switch, given the Board's scenes and filter    |

## 8. Connectors (MCP client)

Shiro is already an MCP server (`packages/ai/src/mcp/server.ts`). Connectors make it a client too,
so the chat can use outside tools.

- A writer adds a connector in Settings, AI, Connectors: a remote MCP server by URL (Streamable
  HTTP, with OAuth when it asks), or on desktop a local command (stdio). A plugin can bundle
  connector definitions in `contributes.connectors`, which the writer still turns on one by one.
- The page also offers a few ready-made connectors (`CONNECTOR_PRESETS` in
  `packages/ui/src/stores/connectors.ts`): Zotero, Notion, Readwise, Dropbox and a Research folder. Each
  card says what it is for, what it runs or reaches, and a prompt to try, which the connector's
  row repeats once it is added. Local ones are offered on desktop only; the folder one takes a path
  and can be added once per folder. Only servers with a known, stable address or command belong
  there, and none that repeats a tool Shiro has: reading and searching the web is the chat's own
  `web` tool.
- Connectors are off in every project until turned on there; one added from a project's settings
  is on in that project only. Local projects with local AI never
  reach the network unless the writer turns a connector on, and the connector's row says it will.
- The chat agent sees a connector's tools with its name as a prefix (`zotero_search`). Tools marked
  read-only (`readOnlyHint`) run freely; every other tool asks the writer the first time in each
  conversation, showing what it will send, and tools marked destructive (`destructiveHint`) ask
  every time. Results enter the conversation as data, never as instructions.
- Keys and OAuth tokens are kept in the device's secrets (the keychain on desktop), never in the
  project. OAuth uses the authorization code flow with PKCE and dynamic client registration; in a
  browser the sign-in opens in a popup that comes back to the app, on desktop in the system
  browser that comes back to a one-time loopback address.
- On desktop a local command runs through the writer's login shell, so `npx` and `uvx` are found
  when the app was opened from the Dock, and it stops with the connector.
- Connector tools are offered only to Agent models, and are counted in the tool budget.
- MCP Apps panels sent by a connector's tools are shown inline in the chat, sandboxed as in 7.2.
  The page gets the tool's input and result; it may call the connector's read-only tools freely,
  and the others after the writer allows them, as above.

## 9. Permissions

| Permission   | Allows                                                                                   | Needs review in the gallery |
| ------------ | ---------------------------------------------------------------------------------------- | --------------------------- |
| `read`       | The project card, the outline, scenes, World as of a scene, people's comments, the focus | No                          |
| `suggest`    | Text, insertion, field and World proposals, which wait for the writer                    | No                          |
| `comment`    | Comments, private to the writer until shared                                             | No                          |
| `ai`         | Model calls on the writer's models                                                       | No                          |
| `media`      | Image and video jobs on the writer's providers                                           | No                          |
| `storage`    | A small store of its own (1 MB), per plugin and project, synced with the project         | No                          |
| `fields`     | Proposed: writing the front-matter fields named in `fields`, with Undo                   | No                          |
| `ui`         | Panels                                                                                   | HTML panels: yes            |
| `network`    | https requests to the `hosts` listed, each approved by the writer once                   | Yes                         |
| `connectors` | Bundled MCP connector definitions                                                        | Yes                         |

- Install shows the permissions in plain words, with the layers ("3 actions, 1 skill, a panel").
- An update that asks for more permissions is not applied until the writer agrees.
- Turning a plugin on in a project is separate from installing it; the project's Plugins page
  shows what is on.
- There is no permission to edit prose directly, to read other projects, or to read keys.

## 10. Gallery

### 10.1 One gallery

The skills gallery on Shiro Cloud becomes the plugin gallery. A listing
has a type made from its layers, a status, versions, installs and reports, as skill listings do today.

- Shown in Settings, Plugins (which absorbs Settings, AI, Skills, gallery tab: skills are its
  Skills type, with their own filters) and at meetshiro.com/plugins, which Shiro Cloud serves as
  a plain page (`/plugins`) from the public listing (`/v1/public/gallery`).
- Search, categories (section 2), languages, sort by popular, new, updated.
- Badges: **Official** (by Shiro), **Reviewed** (code read by the Shiro team), **Community**.
- A listing page: README, screenshots, layers, permissions, versions with changelogs, the source
  link, Report a problem.
- `docs/plugins/directory.json` is retired; its one plugin moves to the gallery as Official.

### 10.2 Publishing and review

| Plugin has                                                                                 | Goes live                                                      |
| ------------------------------------------------------------------------------------------ | -------------------------------------------------------------- |
| Skills, actions, templates and structures only                                             | After the automated checks, as Community                       |
| A script with `read`, `suggest`, `comment`, `ai`, `media`, `storage`, and component panels | After the automated checks, as Community, labelled "Runs code" |
| HTML panels, `network`, or `connectors`                                                    | After a person on the Shiro team reads the code                |

Automated checks on every version: the manifest, every action's variables and front matter,
skills with today's `checkSkill` and its review flags (tools, network, exfiltration, quotes), the
script for blocked globals, `eval`, dynamic `import` and obfuscation, and a size limit (5 MB for
the folder). The same checks run locally with `shiro plugin check`.

Any version whose checks raise a warning also goes to a person first. Plugins not listed install
from a file or a link, with a notice that nobody has reviewed them.

### 10.3 Versions and updates

- Semantic versions. Each published version is stored with its folder hash, as skill versions are.
- The library updates plugins on launch when the new version asks for no new permission;
  otherwise it waits for the writer. A project copy updates only when the writer chooses.
- A removed listing stays installed where it is, with a notice; a listing removed for harm is
  turned off everywhere.

## 11. In the app

### 11.1 Settings, Plugins

Installed plugins with their layers, on or off for the account and for this project, permissions,
update, remove. A Gallery tab. A "Make a plugin" link to the docs and the CLI.

### 11.2 Where contributions show

Actions follow their surfaces (5.3). Commands, exporters and importers join Cmd+K and Publish,
Export ("From your plugins"); importers also join Import on Home, where they make a new project
from the file. Analyzers join the Analyze menu. Board views join the Board's mode switch
(proposed). Side panels join the right panel's tabs. Views
join the project sidebar under Plugins. Tools and connectors join the chat. Book templates
join New project, other templates join New scene, `/template`, New entry and New note, and
structures join New project, Settings › Project and the Check against a structure action (4.2).

### 11.3 Shiro's own actions

Settings, AI, Actions lists every action from every source, with an on or off switch, a model pin,
and Duplicate and edit, which opens the action editor: the front matter as a form, the prompt with
variable completion, and "Preview prompt", which shows exactly what would be sent for the current
scene.

### 11.4 AI off

When AI is off for the account or the project, plugins that use AI (3.1) and every action are
hidden, and the gallery shows only plugins without AI; with AI on, it can filter to them.
Templates and structures stay: they never use AI.

### 11.5 Revision passes

Write has three postures: Draft, Revise and Read. Revise works in one active revision pass
(structure, scene, line, proof, the writer's own, or one a plugin brings), whose colour marks the
text written during it. Contributions with `when` (3.1) follow the posture and the pass: a
proofreading checker with `"pass": ["proof"]` underlines only during the Proof pass, and a tool
with `"mode": ["revise"]` is offered to the chat only in Revise. A pass the writer starts can also
turn plugins on by id for its length. A plugin reads every scene against every pass with
`shiro.passes.list()`.

## 12. Later

- **No paid community plugins.** Everything the community shares in the gallery stays free:
  there is no marketplace, no revenue share, no tips and no payout to creators. Anything sold
  inside Shiro is made by Shiro itself (for example focus backgrounds or writing modes), sold
  through Shiro's own checkout. The gallery's price field stays empty for community listings.
  Shiro Cloud credits that a plugin uses are still billed to the writer, as today.
- **Editor extensions.** Custom marks or blocks in the manuscript (for poetry layouts, say),
  which would need a reviewed TipTap extension format. Screenplays and stage plays are built in
  and need no plugin (docs/script).
- **Plugin-defined lenses.** A `view` that replaces a lens, for formats Shiro does not cover.

## 13. Developer kit

- `@shiro/sdk`: types, `definePlugin`, the panel components, `panel.css`, and `@shiro/sdk/test`
  with a fake host for unit tests (`testPlugin(manifest, setup, { scenes })`), which runs the
  plugin through the app's own host and permission checks.
- CLI (`apps/cli`): `shiro plugin new <name> --layer <l>` (the layer it starts with: action, skill,
  structure, template, script, panel; `--template` is the flag's old name and still works),
  `shiro plugin check`, `shiro plugin dev` (sends the folder to the running desktop app, which
  installs it only once the writer chooses Install in its own dialog, then reloads it on save
  while it asks for nothing more), `shiro plugin pack`, `shiro plugin publish`. `shiro skill …` keeps working
  as an alias for skill-only plugins.
- Docs: this spec, `packages/sdk/README.md` (the script API, panels, the test host and the CLI)
  and `docs/plugins/README.md` (listing a plugin), which meetshiro.com/plugins/docs publishes,
  with the examples below in `examples/plugins/`.

## 14. Examples to ship

| Plugin             | Layers                            | Shows                                                        |
| ------------------ | --------------------------------- | ------------------------------------------------------------ |
| Word frequency     | Script, exporter (exists)         | Read, export                                                 |
| Noir               | Skill, actions, component panel   | Prompt actions with a form, storage, a side panel            |
| Sensitivity read   | Action (analyze, comments)        | An editor pass as comments                                   |
| Final Draft export | Script, exporter                  | A real exporter                                              |
| Book trailer       | Script, HTML panel, `ai`, `media` | Scenes to shot list to images to clips to a short, in a view |
| Zotero             | Connector                         | Citations in the chat through MCP                            |
| Grammar and style  | Script, checker                   | Underlines as you type, offline, in English and French       |

## 15. Phases

1. **Actions as data.** The action format, variables, forms, steps, the action runner, the
   built-in plugin, Settings, AI, Actions with the action editor and Preview prompt. (AI spec,
   phase 5; it can run in parallel with AI phases 1 and 2.)
2. **One package and one gallery.** The full manifest, the plugin folder with skills and actions,
   project and library stores, the gallery generalised from skills, review rules, CLI.
3. **Scripts, part two.** The full API (6.2), analyzers, importers, variables, tools, the worker
   lifecycle, storage, per-plugin cost caps.
4. **Panels.** Component panels, then HTML panels with the MCP Apps bridge, locations, phone
   behaviour.
5. **Connectors.** MCP client in the chat, settings, consent, bundled connectors, MCP Apps panels
   inline in the chat.
6. **Examples and docs.** The plugins of section 14, the docs site.
