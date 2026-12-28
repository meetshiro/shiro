# Shiro CLI

The `shiro` command for [Shiro](https://meetshiro.com), the book-writing app for novels and non-fiction. It works on a Shiro project folder (plain Markdown on your disk): compile and export the book, count and check it, and serve it to an AI agent over MCP.

The code is in [meetshiro/shiro-desktop](https://github.com/meetshiro/shiro-desktop/tree/main/apps/cli), beside the app it shares it with. Questions and bugs: [meetshiro/shiro-cli](https://github.com/meetshiro/shiro-cli/issues).

Node 22 or later.

```sh
npm install -g @meetshiro/cli
shiro help
```

Or run it once without installing:

```sh
npx @meetshiro/cli help
```

## Your book in any agent, on your own disk

`shiro mcp <project>` serves a local project to an agent over MCP (stdio). The agent reads the outline, every scene, your characters and places, your style sheet and notes, and works on the book as you would. Every change is one entry in the project's History, named for the agent, and each scene it changes keeps a version from before and after. Nothing leaves your computer unless the agent you use sends it somewhere.

Claude Code:

```sh
claude mcp add shiro -- npx -y @meetshiro/cli mcp "/path/to/My Book"
```

Cursor, Claude Desktop and other clients (`mcpServers` in their config file):

```json
{
  "mcpServers": {
    "shiro": {
      "command": "npx",
      "args": ["-y", "@meetshiro/cli", "mcp", "/path/to/My Book"]
    }
  }
}
```

Options:

- `--client <name>`: the agent's name in History (default: Agent)
- `--suggest`: the agent only suggests; each change waits as a proposal you apply or reject in Shiro
- `--out <folder>`: where compiled files go

Books in Shiro Cloud connect through the hosted server instead, with no install: `https://api.meetshiro.com/mcp` (OAuth). Setup for each client is at [meetshiro.com/agents](https://meetshiro.com/agents/).

## Other commands

- `compile`: the book as EPUB, Word, print PDF, Markdown, HTML or text
- `export`: the project's data
- `stats`, `validate`: counts and checks
- `backup`, `restore`: zip a project, and unpack a backup as a new project
- `skill`, `plugin`, `template`: make, check and share skills, plugins and templates
- `inbox`, `capture`: keep thoughts and links for later
- `verify`: check a signed process report

`shiro help` lists every command and option.

## Licence

AGPL-3.0-only. See [LICENSE](./LICENSE).

The package also carries other people's work under their own licences: the bundled JavaScript
libraries (`dist/cli.js.LEGAL.txt`), the Typst engine under the Apache License 2.0
(`dist/assets/typst_ts_web_compiler.LICENSE.txt`) and the fonts under the SIL Open Font License
(`OFL.txt` in each family's folder in `dist/assets/fonts`).
