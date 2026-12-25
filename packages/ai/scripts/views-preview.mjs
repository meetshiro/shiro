// Renders Shiro's view (MCP Apps) as Claude would, in Chromium, with the MCP Apps SDK's own host
// (AppBridge) and the sample book, and saves screenshots: for checking a change to the view, and
// for the screenshots a Connectors Directory listing asks of an MCP App.
//   node packages/ai/scripts/views-preview.mjs [out-dir]     (default: views-preview/)
// It needs Playwright's Chromium (`@playwright/test` in apps/desktop, or `playwright`).
import { mkdir } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { build } from 'esbuild'
import { createJiti } from 'jiti'

const here = new URL('..', import.meta.url)
const at = (p) => new URL(p, here).pathname
const out = process.argv[2] ?? 'views-preview'
const jiti = createJiti(import.meta.url)
const ai = await jiti.import(at('src/index.ts'))
const core = await jiti.import('@shiro/core')
const { sampleVault } = await jiti.import(at('../ui/src/backend/sample.ts'))
const { Client } = await import('@modelcontextprotocol/client')
const { InMemoryTransport } = await import('@modelcontextprotocol/server')

function playwright() {
  const req = createRequire(import.meta.url)
  for (const p of [
    'playwright',
    '@playwright/test',
    at('../../apps/desktop/node_modules/@playwright/test'),
  ])
    try {
      return req(p)
    } catch {
      // Not here: try the next.
    }
  throw new Error(
    'Playwright is not installed: run it from a checkout with apps/desktop installed.',
  )
}

// ---------------------------------------------------------------- the book and the server

const fs = new core.MemoryFs(sampleVault())
const vault = await core.Vault.open(fs)
await vault.saveProject({ goals: { target: 90000, deadline: '2027-09-30', daily: 900 } })
const book = {
  vault,
  world: (await fs.exists('World')) ? await core.World.open(fs, 'World') : null,
  book: 2,
  series: { name: 'The Tide Keepers', total: 3 },
  cast: [],
}
const host = {
  client: 'Claude',
  clientId: 'claude',
  mode: 'manual',
  surface: 'cloud',
  book: async () => book,
}
host.review = {
  apply: async (id, op) =>
    (await ai.applyProposal(book, id, op, {
      run: (tool, input) => ai.runShiroTool(host, tool, input),
    })) ?? { applied: 0, stale: 0, refused: [] },
  reject: (id, op) => ai.rejectProposal(book, id, op),
}

async function connect() {
  const server = ai.createShiroMcp(host)
  const [a, b] = InMemoryTransport.createLinkedPair()
  await server.connect(a)
  const c = new Client({ name: 'preview', version: '1' })
  await c.connect(b)
  return c
}
const client = await connect()

// What Claude suggests when the writer asks "Suggest, don't change. Where is this scene slow?":
// two cuts as one suggestion, each applied or rejected on its own, and a comment on its own.
const scene = vault.scenes().find((s) => vault.bodyOf(s.id).includes('He held the coat'))
async function suggest() {
  if (!scene) return
  await client.callTool({
    name: 'suggest',
    arguments: {
      changes: [
        {
          action: 'replace',
          scene: scene.id,
          old: 'She looked everywhere for the ferry but it was not there anymore, and the water was grey and empty.',
          new: 'The ferry was gone. The water was grey and empty.',
          note: 'The search is told twice: the empty water already says it.',
        },
        {
          action: 'replace',
          scene: scene.id,
          old: 'as if he had known all along that she would come back to this exact spot.',
          new: 'as if he had known she would come back.',
          note: 'Shorter, so the door and Joss land together.',
        },
      ],
    },
  })
  await client.callTool({
    name: 'suggest',
    arguments: {
      tool: 'comments',
      input: {
        action: 'add',
        scene: scene.id,
        quote: 'He held the coat out to her instead',
        text: 'The scene turns on this gesture: worth a beat of silence before she takes the coat.',
      },
    },
  })
}
/** Takes back what waits, so the next shot starts from the same two suggestions. */
async function fresh() {
  for (const p of await ai.listProposals(book)) await ai.rejectProposal(book, p.change.id)
  await fs.remove(ai.SETTLED_FILE).catch(() => undefined)
  await suggest()
}
await suggest()
const html = (await client.readResource({ uri: ai.VIEW_URI ?? 'ui://shiro/book' })).contents[0].text

// ---------------------------------------------------------------- the host page

const hostJs = (
  await build({
    stdin: {
      contents: `
import { AppBridge, PostMessageTransport } from '@modelcontextprotocol/ext-apps/app-bridge'
window.startHost = async ({ html, tool, args, result, context }) => {
  const frame = document.getElementById('view')
  frame.srcdoc = html
  await new Promise((r) => (frame.onload = r))
  const bridge = new AppBridge(null, { name: 'Claude', version: 'preview' }, {
    openLinks: {}, serverTools: {}, logging: {}, message: {}, updateModelContext: {},
  }, { hostContext: context })
  window.bridge = bridge
  window.events = []
  bridge.oncalltool = (p) => window.shiroCall(p.name, p.arguments ?? {})
  bridge.onsizechange = ({ height }) => { if (height && !document.body.classList.contains('full')) frame.style.height = height + 'px' }
  bridge.onupdatemodelcontext = async (p) => { window.events.push({ context: p }); return {} }
  bridge.onmessage = async (p) => { window.events.push({ message: p }); return {} }
  bridge.onrequestdisplaymode = async ({ mode }) => {
    document.body.classList.toggle('full', mode === 'fullscreen')
    frame.style.height = mode === 'fullscreen' ? '100%' : frame.style.height
    bridge.sendHostContextChange({ displayMode: mode, containerDimensions: { width: frame.clientWidth, height: frame.clientHeight } })
    return { mode }
  }
  await bridge.connect(new PostMessageTransport(frame.contentWindow, frame.contentWindow))
  await new Promise((r) => (bridge.oninitialized = r))
  await bridge.sendToolInput({ arguments: args })
  await bridge.sendToolResult(result)
}`,
      resolveDir: at('.'),
      loader: 'js',
    },
    bundle: true,
    format: 'iife',
    write: false,
    logLevel: 'silent',
  })
).outputFiles[0].text

// Claude's style variables (claude.com/docs, design guidelines), light and dark.
const tokens = (dark) => ({
  '--color-background-primary': dark ? '#30302E' : '#FFFFFF',
  '--color-background-secondary': dark ? '#262624' : '#F5F4ED',
  '--color-background-tertiary': dark ? '#141413' : '#FAF9F5',
  '--color-text-primary': dark ? '#FAF9F5' : '#141413',
  '--color-text-secondary': dark ? '#C2C0B6' : '#3D3D3A',
  '--color-text-tertiary': dark ? '#9C9A92' : '#73726C',
  '--color-border-primary': dark ? 'rgb(222 220 209 / 40%)' : 'rgb(31 30 29 / 40%)',
  '--color-border-secondary': dark ? 'rgb(222 220 209 / 30%)' : 'rgb(31 30 29 / 30%)',
  '--color-border-tertiary': dark ? 'rgb(222 220 209 / 15%)' : 'rgb(31 30 29 / 15%)',
  '--color-background-success': dark ? '#1B4614' : '#E9F1DC',
  '--color-text-success': dark ? '#7AB948' : '#265B19',
  '--color-background-danger': dark ? '#602A28' : '#F7ECEC',
  '--color-text-danger': dark ? '#EE8884' : '#7F2C28',
  '--font-sans': 'ui-sans-serif, system-ui, sans-serif',
  '--border-radius-md': '8px',
})

const page = (dark) => `<!doctype html><html><head><meta charset="utf-8"><style>
  html { color-scheme: ${dark ? 'dark' : 'light'}; }
  html, body { margin: 0; height: 100%; background: ${dark ? '#262624' : '#FAF9F5'}; }
  .chat { max-width: 760px; margin: 0 auto; padding: 32px 24px; }
  iframe { display: block; width: 100%; height: 160px; border: 0.5px solid ${dark ? 'rgb(222 220 209 / 15%)' : 'rgb(31 30 29 / 15%)'}; border-radius: 12px; background: transparent; }
  body.full .chat { max-width: none; height: 100%; padding: 0; }
  body.full iframe { height: 100%; border: 0; border-radius: 0; }
</style></head><body><div class="chat"><iframe id="view" sandbox="allow-scripts allow-same-origin"></iframe></div>
<script>${hostJs}</script></body></html>`

// ---------------------------------------------------------------- shots

const { chromium } = playwright()
const browser = await chromium.launch()
await mkdir(out, { recursive: true })
const saved = []

async function shot(name, { tool, args = {}, dark = false, full = false, locale = 'en-US', then }) {
  const p = await browser.newPage({
    viewport: { width: 1100, height: full ? 820 : 900 },
    deviceScaleFactor: 2,
  })
  p.on(
    'console',
    (m) =>
      m.type() === 'error' &&
      console.error(
        `[${name}] ${m.text()} @ ${m.location().url.slice(0, 40)}:${m.location().lineNumber}`,
      ),
  )
  p.on('pageerror', (e) => console.error(`[${name}] ${e.stack}`))
  await p.exposeFunction('shiroCall', async (n, a) => client.callTool({ name: n, arguments: a }))
  await p.setContent(page(dark))
  const result = await client.callTool({ name: tool, arguments: args })
  await p.evaluate((o) => window.startHost(o), {
    html,
    tool,
    args,
    result,
    context: {
      theme: dark ? 'dark' : 'light',
      displayMode: full ? 'fullscreen' : 'inline',
      availableDisplayModes: ['inline', 'fullscreen'],
      locale,
      platform: 'web',
      styles: { variables: tokens(dark) },
      toolInfo: { tool: { name: tool, inputSchema: { type: 'object' } } },
    },
  })
  if (full)
    await p.evaluate(() => {
      document.body.classList.add('full')
      document.getElementById('view').style.height = ''
    })
  const frame = p.frameLocator('#view')
  await frame.locator('section').first().waitFor()
  if (then) await then(p, frame)
  await p.waitForTimeout(300)
  const file = `${out}/${name}.png`
  await (full ? p : p.locator('iframe')).screenshot({ path: file })
  saved.push(file)
  const events = await p.evaluate(() => window.events)
  await p.close()
  return events
}

await shot('overview-light', { tool: 'overview' })
await shot('overview-dark', { tool: 'overview', dark: true })
await shot('overview-full', {
  tool: 'overview',
  full: true,
  then: async (_p, f) => f.locator('.scene-head').nth(4).click(),
})
await shot('overview-fr', { tool: 'overview', locale: 'fr-FR' })
await shot('reading-light', { tool: 'reading', args: { scene: scene?.id } })
await shot('reading-dark', { tool: 'reading', args: { scene: scene?.id }, dark: true, full: true })
await shot('reading-from-outline', {
  tool: 'overview',
  full: true,
  then: async (_p, f) => {
    await f.locator('.scene-head').nth(4).click()
    await f.getByRole('button', { name: 'Read this scene' }).click()
    await f.locator('.reader').waitFor()
  },
})
await shot('reading-fr', {
  tool: 'reading',
  args: { scene: scene?.id },
  locale: 'fr-FR',
  full: true,
})
await shot('review-light', { tool: 'review' })
await fresh()
await shot('review-dark', { tool: 'review', dark: true })
await fresh()
await shot('review-fr', { tool: 'review', locale: 'fr-FR' })
await fresh()
await shot('review-fr-dark', { tool: 'review', locale: 'fr-FR', dark: true })
await fresh()
await shot('review-full', { tool: 'review', full: true })
await fresh()
// The writer applies one cut and rejects the other, in the view.
const events = await shot('review-decided', {
  tool: 'review',
  then: async (_p, f) => {
    await f.getByRole('button', { name: 'Apply' }).first().click()
    await f.locator('.status').waitFor()
    await f.locator('.change').nth(1).getByRole('button', { name: 'Reject' }).click()
    await f.getByText('Rejected.').waitFor()
  },
})
await fresh()
// The writer applies the comment in Shiro: the view follows within a few seconds.
const inShiro = await shot('review-in-shiro', {
  tool: 'review',
  dark: true,
  then: async (_p, f) => {
    const p = (await ai.listProposals(book)).find((x) => x.change.ops[0]?.kind === 'comment')
    await host.review.apply(p.change.id)
    await f.locator('.status').waitFor({ timeout: 10_000 })
  },
})
await fresh()
await shot('review-applied-all', {
  tool: 'review',
  then: async (_p, f) => {
    await f.getByRole('button', { name: 'Apply all' }).click()
    await f.getByText('Nothing else waits for you.').waitFor()
  },
})
await browser.close()
console.log(saved.join('\n'))
const told = (ev) => JSON.stringify(ev.map((e) => e.context?.content?.[0]?.text).filter(Boolean))
console.log('Told Claude (decided in the view):', told(events))
console.log('Told Claude (decided in Shiro):', told(inShiro))
process.exit(0)
