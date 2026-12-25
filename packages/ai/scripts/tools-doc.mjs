// Writes the agent tool reference (docs/agents/tools.md) from the MCP server's own tool list, so
// the docs pages and directory listings never drift from the schemas:
//   pnpm --filter @shiro/ai tools-doc
//   pnpm --filter @shiro/ai tools-doc --check  fails when the file is out of date
import { readFile, writeFile } from 'node:fs/promises'
import { createJiti } from 'jiti'

const jiti = createJiti(import.meta.url)
const ai = await jiti.import('../src/index.ts')

const none = async () => {
  throw new Error('No project')
}
const stub = new Proxy({}, { get: () => none })
// What each surface gives (docs/agents/mcp.md): the tools each one offers follow from it.
const base = { client: 'Docs', book: none }
const cli = {
  ...base,
  fetch: none,
  typstPdf: none,
  fonts: stub,
  series: none,
  saveExport: none,
  captureSource: 'cli',
}
const desktop = {
  ...cli,
  projects: none,
  open: none,
  searchProjects: none,
  create: none,
  lifecycle: stub,
  skills: none,
  saveSkill: none,
  deleteSkill: none,
  plugins: stub,
  seriesAdmin: stub,
  writeProse: none,
  searchMeaning: none,
  pluginVariables: none,
  guards: none,
  focus: none,
  // Signed in to Shiro Cloud:
  betaReads: none,
  personalInbox: none,
  feedback: none,
  kindle: none,
  account: none,
}
const cloud = {
  ...base,
  projects: none,
  open: none,
  searchProjects: none,
  create: none,
  lifecycle: stub,
  saveExport: none,
  links: stub,
  skills: none,
  saveSkill: none,
  deleteSkill: none,
  betaReads: none,
  personalInbox: none,
  members: stub,
  penNames: stub,
  rhythm: stub,
  readers: stub,
  kindle: none,
  account: none,
  feedback: none,
  versions: stub,
  fetch: none,
  // For Claude, which keeps the view's buttons from its model (docs/agents/mcp.md section 8.1).
  review: stub,
}
const surfaces = { 'the CLI': cli, 'the desktop app': desktop, 'Shiro Cloud': cloud }
const offered = Object.fromEntries(
  Object.entries(surfaces).map(([name, h]) => [name, new Set(ai.toolNames(h))]),
)
const list = async (host) => {
  const answer = await ai.mcpHttp(host)({
    method: 'POST',
    path: '/mcp',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      'mcp-protocol-version': '2025-06-18',
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }),
  })
  const text = answer.body.startsWith('event:')
    ? answer.body
        .split('\n')
        .find((l) => l.startsWith('data:'))
        .slice(5)
    : answer.body
  return JSON.parse(text).result.tools
}
const host = { ...desktop, ...cloud }
// Called only by Shiro's view, on the writer's click: the client keeps them from its model.
const viewOnly = (t) => {
  const v = t._meta?.ui?.visibility
  return Array.isArray(v) && !v.includes('model')
}
const all = await list(host)
const tools = all.filter((t) => !viewOnly(t))
const forView = all.filter(viewOnly)
// An agent that only suggests is offered no tool that changes the book: what it keeps beside the
// reads, with the actions it keeps where it keeps some of a tool's.
const kept = (await list({ ...host, suggests: true }))
  .filter((t) => !t.annotations?.readOnlyHint && t.name !== 'suggest' && !viewOnly(t))
  .map((t) => {
    const all = tools.find((x) => x.name === t.name)?.inputSchema?.properties?.action?.enum
    const mine = t.inputSchema?.properties?.action?.enum
    return mine && all && mine.length < all.length
      ? `\`${t.name}\` (${mine.join(', ')})`
      : `\`${t.name}\``
  })
const words = (xs) => xs.join(', ').replace(/, ([^,]*)$/, ' and $1')

const params = (schema) =>
  Object.entries(schema?.properties ?? {})
    .filter(([name]) => name !== 'confirmed')
    .map(([name, p]) => {
      const type = p.enum ? p.enum.map((v) => `\`${v}\``).join(', ') : (p.type ?? 'value')
      const req = schema.required?.includes(name) ? '' : ' (optional)'
      return `- \`${name}\`${req}: ${type}${p.description ? `. ${p.description}` : ''}`
    })
    .join('\n')

const where = (name) => {
  const on = Object.keys(surfaces).filter((s) => offered[s].has(name))
  return on.length === 3 ? 'every surface' : words(on)
}

const entry = (t, level, mark) =>
  `${level} ${t.name}${mark}\n\n${t.description}\n\nOn ${where(t.name)}.\n\n${params(t.inputSchema) || 'No parameters.'}\n`

const out = `# Shiro's tools for agents

Generated from the MCP server by \`pnpm --filter @shiro/ai tools-doc\`; do not edit by hand.

Tools answer on the remote MCP server (cloud projects), the desktop app's local server and HTTP
API, and \`shiro mcp ./MyNovel\` (the command-line tool, built from this repository: see
[the README](../../README.md#command-line-tool)); each tool says where. An agent's changes land at
once, as the writer's would: nothing waits for approval in Shiro, and every change is one entry
in the project's history, where the writer restores an earlier version. The agent decides, change
by change, whether to make it or to suggest it with \`suggest\`: a suggestion waits as a proposal
the writer applies or rejects in Shiro, and \`proposals\` says what they did. To add new prose, the
agent writes it and inserts it with \`edit\`. The full spec is [mcp.md](mcp.md).

An agent the writer set to suggest only, or one whose writer may only suggest on a shared book, is
offered no tool that changes the book. Beside the tools that only read, it has
${words(kept)}, and it makes every change with \`suggest\`.

${tools.map((t) => entry(t, '##', t.annotations?.readOnlyHint ? ' (read only)' : '')).join('\n')}
## Called only by Shiro’s view

A client that shows Shiro’s view, such as Claude, is also offered these tools, marked
\`_meta.ui.visibility\` \`["app"]\`: the client hands them to the view, never the model. The view
calls them when the writer clicks Apply or Reject, with a ticket it alone is given; a call without
it is refused.

${forView.map((t) => entry(t, '###', ' (view only)')).join('\n')}`
const file = new URL('../../../docs/agents/tools.md', import.meta.url)
if (process.argv.includes('--check')) {
  if ((await readFile(file, 'utf8')) !== out) {
    console.error('docs/agents/tools.md is out of date: run pnpm --filter @shiro/ai tools-doc')
    process.exit(1)
  }
} else {
  await writeFile(file, out)
  console.log(`${all.length} tools written to docs/agents/tools.md`)
}
