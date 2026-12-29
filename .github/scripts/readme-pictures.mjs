// Remakes the README's pictures (.github/readme): the real app on its sample book, framed on the
// painted pond of meetshiro.com, with a line above it. Needs ffmpeg for the moving one.
//
//   pnpm --filter @shiro/desktop exec vite build
//   pnpm --filter @shiro/desktop exec vite preview --port 1431
//   node .github/scripts/readme-pictures.mjs [http://localhost:1431] [name ...]
//
// The first picture shows Shiro changing a sentence. A stand-in for a local model plays that part,
// on Ollama's port, so Ollama must be closed meanwhile.
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../../', import.meta.url))
const { chromium } = createRequire(join(root, 'apps/desktop/package.json'))('@playwright/test')

const args = process.argv.slice(2)
const base = args[0]?.startsWith('http') ? args.shift() : 'http://localhost:1431'
const wanted = (name) => !args.length || args.includes(name)
const out = join(root, '.github/readme/')
const tmp = mkdtempSync(join(tmpdir(), 'shiro-readme-'))
mkdirSync(out, { recursive: true })

const data = (type, bytes) => `data:${type};base64,${Buffer.from(bytes).toString('base64')}`
const font = (file) =>
  data('font/woff2', readFileSync(join(root, 'packages/ui/node_modules/@fontsource', file)))
/** The site's own paintings of the pond, by the light they are in, and the side the heron and the
 * sun are on: kept whole on that side, the bird stands behind the window, not half out of it. */
const SIDE = { dawn: 'left', day: 'left', dusk: 'right', night: 'right' }
const painting = async (light) => {
  const file = light === 'day' ? 'hero-reeds' : `clear-${light}`
  const res = await fetch(`https://meetshiro.com/${file}.webp`)
  if (!res.ok) throw new Error(`${file}.webp: ${res.status}`)
  return data('image/webp', await res.arrayBuffer())
}
const webp = (png, file, quality = 86) =>
  execFileSync('ffmpeg', [
    ...['-v', 'error', '-y', '-i', png, '-c:v', 'libwebp', '-quality', String(quality)],
    join(out, file),
  ])

const FACES = `
  @font-face { font-family: Garamond; font-weight: 500; src: url(${font('eb-garamond/files/eb-garamond-latin-500-normal.woff2')}) }
  @font-face { font-family: Figtree; font-weight: 500; src: url(${font('figtree/files/figtree-latin-500-normal.woff2')}) }`

/** A picture: the painting, a line, and the app's window under it. */
const frame = ({ art, side, night, line, under = '', shot, width, height, top, win }) => `
<style>${FACES}
  * { margin: 0; box-sizing: border-box }
  body { width: ${width}px; height: ${height}px; overflow: hidden; position: relative;
    background: url(${art}) ${side} / cover; color: ${night ? '#f4f1ea' : '#1b1d1c'}; text-align: center }
  h1 { font: 500 88px/1.05 Garamond; letter-spacing: -0.015em; padding-top: ${under ? 62 : 74}px }
  p { font: 500 32px/1.3 Figtree; margin-top: 14px; opacity: 0.78 }
  .win { position: absolute; left: 50%; top: ${top}px; width: ${win}px; transform: translateX(-50%);
    padding: 12px; border-radius: 34px; background: rgb(255 255 255 / ${night ? 0.14 : 0.42});
    box-shadow: 0 40px 90px rgb(30 34 40 / ${night ? 0.5 : 0.22}) }
  .win img { display: block; width: 100%; border-radius: 23px }
</style>
<h1>${line}</h1>${under && `<p>${under}</p>`}
<div class="win"><img id="shot" src="${shot}"></div>`

// The stand-in model: one edit, written slowly enough to be seen, then a word about it.
const MODEL = 'gemma-4-31b'
const EDIT = {
  action: 'replace',
  scene: 'The Harbour',
  old: 'She looked everywhere for the ferry but it was not there anymore, and the water was grey and empty.',
  new: 'No ferry. Only the grey water, closing over the place where it had been.',
}
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const chunk = (delta, finish = null) =>
  `data: ${JSON.stringify({ id: 'x', object: 'chat.completion.chunk', created: 0, model: MODEL, choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`
const model = createServer(async (req, res) => {
  if (req.method === 'OPTIONS') return res.writeHead(204, CORS).end()
  if (req.url?.endsWith('/models')) {
    res.writeHead(200, { ...CORS, 'content-type': 'application/json' })
    return res.end(JSON.stringify({ object: 'list', data: [{ id: MODEL }] }))
  }
  let raw = ''
  for await (const d of req) raw += d
  const body = JSON.parse(raw)
  res.writeHead(200, { ...CORS, 'content-type': 'text/event-stream' })
  const asked = body.tools?.length
  if (!asked || body.messages.at(-1)?.role === 'tool') {
    const say = asked ? 'Done. The search is cut, and the empty water says it instead.' : ''
    for (const part of say.match(/[\s\S]{1,8}/g) ?? []) {
      res.write(chunk({ content: part }))
      await sleep(60)
    }
    return res.end(`${chunk({}, 'stop')}data: [DONE]\n\n`)
  }
  const call = (f) => chunk({ tool_calls: [{ index: 0, ...f }] })
  res.write(call({ id: 'call_0', type: 'function', function: { name: 'edit', arguments: '' } }))
  for (const part of JSON.stringify(EDIT).match(/[\s\S]{1,5}/g)) {
    res.write(call({ function: { arguments: part } }))
    await sleep(70)
  }
  return res.end(`${chunk({}, 'tool_calls')}data: [DONE]\n\n`)
})

// The chat's model menu, for a writer with an OpenRouter key who also runs Ollama. The names are
// what the two services call these models; nothing leaves this computer to list them.
const HOSTED = [
  ['anthropic/claude-fable-5.2', 'Anthropic: Claude Fable 5.2'],
  ['anthropic/claude-opus-5.5', 'Anthropic: Claude Opus 5.5'],
  ['anthropic/claude-sonnet-5.5', 'Anthropic: Claude Sonnet 5.5'],
  ['openai/gpt-6.3-astra', 'OpenAI: GPT-6.3 Astra'],
  ['openai/gpt-6.2-sol', 'OpenAI: GPT-6.2 Sol'],
  ['google/gemini-4-neon', 'Google: Gemini 4 Neon'],
  ['x-ai/grok-4.7', 'xAI: Grok 4.7'],
  ['moonshotai/kimi-k3.1-pro', 'MoonshotAI: Kimi K3.1 Pro'],
  ['mistralai/mistral-large', 'Mistral: Mistral Large'],
]
const ON_DISK = ['gemma-4-31b', 'gemma-4-26b-a4b', 'qwen-3.6-35b-a3b']
async function withModels(context) {
  await context.addInitScript(
    ([hosted]) => {
      sessionStorage.setItem('shiro.secret.openrouter', 'sk-or-example')
      const lead = { route: 'key', provider: 'openrouter', modelId: hosted[2] }
      const setup = { id: 'mine', kind: 'best', name: 'My models', chains: {} }
      localStorage.setItem(
        'shiro.ai',
        JSON.stringify({
          setups: [{ ...setup, leads: { write: lead, ask: lead } }],
          known: ['local', 'light', 'balanced', 'best'],
          lastSetup: 'mine',
          providers: { openrouter: { models: hosted } },
          mode: 'auto',
        }),
      )
    },
    [HOSTED.map(([id]) => id)],
  )
  const list = (data) => (r) => r.fulfill({ headers: CORS, json: { object: 'list', data } })
  await context.route(/127\.0\.0\.1:(8737|1234)\//, (r) => r.abort())
  await context.route('http://127.0.0.1:11434/v1/models', list(ON_DISK.map((id) => ({ id }))))
  await context.route('https://openrouter.ai/**', list(HOSTED.map(([id, name]) => ({ id, name }))))
}

const browser = await chromium.launch()
/** The app, open on a page of the sample book. */
async function open(
  route,
  { theme = 'paper', width = 1360, height = 850, ai = false, models = false } = {},
) {
  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: 1.5,
    colorScheme: theme === 'ink' ? 'dark' : 'light',
  })
  await context.addInitScript(
    ([theme, ai, modelId]) => {
      localStorage.setItem(
        'shiro.ui',
        JSON.stringify({ locale: 'en', theme, editor: { view: 'scene', viewChosen: true } }),
      )
      if (!ai) return
      const lead = { route: 'local', provider: 'ollama', modelId }
      const setup = {
        id: 'balanced',
        kind: 'balanced',
        chains: {},
        leads: { write: lead, ask: lead },
      }
      localStorage.setItem('shiro.ai', JSON.stringify({ setups: [setup], mode: 'auto' }))
    },
    [theme, ai, MODEL],
  )
  if (models) await withModels(context)
  const page = await context.newPage()
  page.setDefaultTimeout(15_000)
  await page.goto(base + route)
  await page.waitForTimeout(2000)
  if (!ai && !models) {
    // The empty Shiro panel only takes room from what the picture is about.
    const hide = page.getByRole('button', { name: /^Hide Shiro/ }).first()
    if (await hide.isVisible()) await hide.click()
    await page.mouse.move(2, 2)
    await page.waitForTimeout(500)
  }
  return page
}
async function compose(options) {
  const { width, height } = options
  const page = await browser.newPage({ viewport: { width, height } })
  await page.setContent(frame(options))
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(200)
  return page
}

const CARD = { width: 1600, height: 1000, top: 218, win: 1400 }
const cards = {
  board: {
    line: 'See the whole book at once',
    light: 'dusk',
    route: '/#/p/sample/board',
  },
  world: {
    line: 'It remembers her eyes are grey',
    light: 'day',
    route: '/#/p/sample/world?entry=SAMPLEW001',
    // Past the cast, down to the facts.
    act: async (page) => {
      await page.mouse.move(800, 500)
      await page.mouse.wheel(0, 152)
      await page.mouse.move(2, 2)
      await page.waitForTimeout(400)
    },
  },
  models: {
    line: 'Every model you like, in one chat',
    light: 'dawn',
    route: '/#/p/sample/write?scene=SAMPLE0301',
    // Tall enough for the chat box the menu opens from.
    size: { height: 1130 },
    view: { width: 1120, height: 700, models: true },
    act: async (page) => {
      await page.getByTestId('model-mode').first().click()
      await page.waitForTimeout(800)
    },
  },
  focus: {
    line: 'Somewhere quiet to write it',
    light: 'night',
    route: '/#/p/sample/write?scene=SAMPLE0301',
    act: async (page) => {
      await page.getByRole('button', { name: 'Focus mode' }).first().click()
      // Off the buttons, until the hint about Esc has gone.
      await page.mouse.move(1100, 700)
      await page.waitForTimeout(6000)
    },
  },
  publish: {
    line: 'Then a file the store will take',
    light: 'dawn',
    route: '/#/p/sample/publish',
    act: async (page) => {
      await page.getByText('Export', { exact: true }).first().click()
      await page.waitForTimeout(2500)
    },
  },
}

async function card(name, { line, light, route, view, size, act }) {
  const page = await open(route, view)
  await act?.(page)
  const shot = data('image/png', await page.screenshot())
  await page.context().close()
  const art = await painting(light)
  const composed = await compose({
    ...CARD,
    ...size,
    ...{ line, art, shot },
    side: SIDE[light],
    night: light === 'night',
  })
  await composed.screenshot({ path: join(tmp, `${name}.png`) })
  await composed.close()
  webp(join(tmp, `${name}.png`), `${name}.webp`)
}

/** Shiro changing a sentence as it is watched: the README's first picture, by day and by night. */
async function write(name, theme, light) {
  const page = await open('/#/p/sample/write?scene=SAMPLE0301', { theme, ai: true })
  const box = page
    .getByRole('complementary', { name: 'Shiro' })
    .getByRole('textbox', { name: /^Ask Shiro/ })
  await box.fill('Tighten the moment she sees the ferry is gone.')
  await box.press('Enter')
  // From the question on: the panel's own picture fades out first, and would leave its ghost behind.
  await sleep(1300)
  const shots = [await page.screenshot()]
  const from = Date.now()
  const at = [0]
  while (Date.now() - from < 12_000) {
    shots.push(await page.screenshot())
    at.push(Date.now() - from)
    await sleep(60)
  }
  await page.context().close()
  const size = { width: 1600, height: 1180, top: 226, win: 1420 }
  const composed = await compose({
    ...size,
    line: 'The best place to write your book',
    under: 'From first idea to finished manuscript, all in one app.',
    art: await painting(light),
    side: SIDE[light],
    night: light === 'night',
    shot: data('image/png', shots[0]),
  })
  const list = []
  for (const [i, shot] of shots.entries()) {
    await composed.evaluate(
      async (src) => {
        const img = document.getElementById('shot')
        img.src = src
        await img.decode()
      },
      data('image/png', shot),
    )
    const file = join(tmp, `${name}-${i}.png`)
    await composed.screenshot({ path: file })
    const hold = i === 0 ? 1200 : i === shots.length - 1 ? 4000 : at[i + 1] - at[i]
    list.push(`file '${file}'`, `duration ${(hold / 1000).toFixed(3)}`)
  }
  await composed.close()
  list.push(list.at(-2))
  const script = join(tmp, `${name}.txt`)
  writeFileSync(script, list.join('\n'))
  if (theme === 'paper') {
    // The card GitHub shows when the repository is shared (set by hand in its settings).
    const social = await compose({
      ...{ width: 1280, height: 640, top: 232, win: 1080 },
      line: 'The best place to write your book',
      under: 'Free for Mac, Windows and Linux. Open source.',
      art: await painting(light),
      side: SIDE[light],
      shot: data('image/png', shots.at(-1)),
    })
    await social.screenshot({ path: join(out, 'social.jpg'), type: 'jpeg', quality: 88 })
    await social.close()
  }
  // It plays twice, then stays on the finished page: nothing moves for ever beside the text.
  execFileSync('ffmpeg', [
    ...['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', script],
    ...['-fps_mode', 'vfr', '-c:v', 'libwebp_anim', '-quality', '72', '-loop', '2'],
    join(out, `${name}.webp`),
  ])
}

/** The buttons, drawn twice their size, for a light page and a dark one. */
async function buttons() {
  const make = async (name, text, solid, dark) => {
    const [ink, paper] = dark ? ['#f4f1ea', '#1b1d1c'] : ['#1b1d1c', '#ffffff']
    const page = await browser.newPage({ deviceScaleFactor: 2 })
    await page.setContent(`<style>${FACES}
      * { margin: 0 }
      span { display: inline-block; font: 500 17px/1 Figtree; padding: 16px 26px; border-radius: 14px;
        ${solid ? `background: ${ink}; color: ${paper}; border: 1.5px solid ${ink}` : `color: ${ink}; border: 1.5px solid ${ink}`} }
      </style><span>${text}</span>`)
    await page.evaluate(() => document.fonts.ready)
    const path = join(out, `${name}${dark ? '-dark' : ''}.png`)
    await page.locator('span').screenshot({ path, omitBackground: true })
    await page.close()
  }
  for (const dark of [false, true]) {
    await make('button-download', 'Download Shiro, free', true, dark)
    await make('button-browser', 'Write in your browser', false, dark)
  }
}

/** The lockup, in ink for a light page and in paper for a dark one. */
function lockup() {
  const svg = readFileSync(join(root, 'packages/ui/src/assets/brand/shiro-lockup.svg'), 'utf8')
  for (const [file, colour] of [
    ['logo.svg', '#1b1d1c'],
    ['logo-dark.svg', '#f4f1ea'],
  ])
    writeFileSync(join(out, file), svg.replaceAll('currentColor', colour))
}

const names = Object.keys(cards).filter(wanted)
for (let i = 0; i < names.length; i += 2)
  await Promise.all(names.slice(i, i + 2).map((name) => card(name, cards[name])))
if (wanted('buttons')) await buttons()
if (wanted('logo')) lockup()
if (wanted('write')) {
  await new Promise((r) => model.listen(11434, '127.0.0.1', r))
  await Promise.all([write('write', 'paper', 'day'), write('write-dark', 'ink', 'night')])
  model.close()
}
await browser.close()
