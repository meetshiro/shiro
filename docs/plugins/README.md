# Plugins

The plugin system is described in [spec.md](spec.md). This page is for people listing a plugin.

## Listing a plugin

Plugins are listed in the gallery on Shiro Cloud, beside skills. It is shown in Extras
(Tools, or Shiro AI for skills and actions) and at meetshiro.com/plugins.

1. Make the plugin: `shiro plugin new my-plugin --layer action`, where `--layer` is the layer it
   starts with: `action`, `skill`, `structure`, `template`, `script` or `panel`.
2. Check it as the gallery will: `shiro plugin check my-plugin`. It lists every problem and says
   whether the plugin would be listed at once, sent to a person first, or refused.
3. Try it in the desktop app: install the folder from Settings, Plugins, or run
   `shiro plugin dev my-plugin` with a token from Settings, Agents, local server. The app shows
   the plugin and what it asks for, and installs it only when you choose Install there. It then
   reloads it on every save, until you quit Shiro, without asking again unless it asks for more.
4. Submit it: Settings, Plugins, Submit to the gallery, or `shiro plugin publish my-plugin` with
   `SHIRO_TOKEN` set.

## What the gallery checks

- The manifest, and every file it names (5 MB for the whole folder).
- Every action's front matter, variables and filters, and every skill with the skill checks.
- Scripts and HTML panels: no `eval`, no dynamic `import`, no network or storage of their own,
  no remote scripts, no obfuscated or encoded code.

Plugins of skills and actions, and scripts that only read, suggest, comment, use AI or media,
keep their own data and draw component panels, go live after the checks, as Community, labelled
"Runs code" when they have a script. Plugins with HTML panels, the `network` permission or
connectors are listed once a person on the Shiro team has read their code, and carry the
Reviewed badge. The Shiro team's own plugins are Official.

## Examples

Every example in `examples/plugins` passes `shiro plugin check` and is published as an Official
plugin from this repository:

| Plugin             | Folder             | Layers                            |
| ------------------ | ------------------ | --------------------------------- |
| Word frequency     | `word-frequency`   | Script, command and exporter      |
| Noir               | `noir`             | Skill, actions, component panel   |
| Sensitivity read   | `sensitivity-read` | One Analyze action, as comments   |
| Final Draft export | `final-draft`      | Script, exporter (an example)     |
| Book trailer       | `book-trailer`     | Script, HTML view, `ai`, `media`  |
| Zotero             | `zotero`           | Connector and a skill             |
| Grammar and style  | `grammar`          | Script, checker; ships with Shiro |

The SDK's [README](../../packages/sdk/README.md) covers the script API, panels and the test
host.
