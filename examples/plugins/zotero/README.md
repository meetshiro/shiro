# Zotero

An example connector plugin. It brings a definition of the Zotero MCP server (a local command,
`uvx zotero-mcp`, so desktop only) and a skill that tells the chat how to cite from it.

After installing it, open Settings › AI › Connectors, add Zotero from "From your plugins", and turn
it on in the project. The chat then sees the server's tools with `zotero_` in front of their
names. Tools that only read run freely; anything else asks you first.

Permissions: `connectors`.
