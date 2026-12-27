// The desktop app itself, driven through tauri-driver (W3C WebDriver): a connector that runs a
// local command (Shiro's own MCP server, from the built CLI) is added in Settings, AI, Connectors
// and lists its tools; the loopback address a connector's sign-in comes back to hands its code to
// the webview; a plugin HTML panel served from the panel scheme runs its script; a second window
// opens at its route, and the local API sends each request to one window only; the writing desk's
// capture window (docs/desk) shows when asked, keeps its draft, and never answers the local API,
// even once the first window is closed. Run with ./run.sh after building the app and the CLI (see
// README.md).
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const W = 'http://127.0.0.1:4444'
const call = async (method, path, body) => {
  const r = await fetch(`${W}${path}`, {
    method,
    headers: { 'content-type': 'application/json' },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })
  const j = await r.json()
  if (j.value?.error) throw new Error(`${path}: ${j.value.error} ${j.value.message}`)
  return j.value
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const dir = mkdtempSync(join(tmpdir(), 'shiro-tauri-'))
const project = join(dir, 'Salt')
mkdirSync(join(project, 'Manuscript'), { recursive: true })
writeFileSync(join(project, 'Manuscript', '01 Harbour.md'), 'The tide went out.\n')

const s = await call('POST', '/session', {
  capabilities: {
    alwaysMatch: {
      browserName: 'wry',
      'tauri:options': { application: process.argv[2] },
    },
  },
})
const id = s.sessionId
const S = (p) => `/session/${id}${p}`
const exec = (script, args = []) => call('POST', S('/execute/sync'), { script, args })
const find = async (css) => {
  for (let i = 0; i < 100; i++) {
    try {
      const e = await call('POST', S('/element'), { using: 'css selector', value: css })
      return Object.values(e)[0]
    } catch {
      await sleep(100)
    }
  }
  throw new Error(`No ${css}`)
}
/**
 * Clicks an element once it can take the click: a page still sliding in covers it, or moves it, for
 * a moment on a slow machine. What covers it to the end is named.
 */
const click = async (css) => {
  const el = await find(css)
  for (let i = 0; ; i++) {
    try {
      return await call('POST', S(`/element/${el}/click`), {})
    } catch (e) {
      if (!/click intercepted/.test(String(e))) throw e
      if (i < 100) {
        await sleep(100)
        continue
      }
      const over = await exec(
        `const r = document.querySelector(arguments[0]).getBoundingClientRect()
        return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.outerHTML.slice(0, 300) ?? null`,
        [css],
      )
      throw new Error(`${css} stays covered by ${over}`, { cause: e })
    }
  }
}
const text = async (el) => call('GET', S(`/element/${el}/text`))
/** The label of the window the session is on: `main`, `window-N`, `capture`. */
const label = () =>
  exec('return window.__TAURI_INTERNALS__?.metadata?.currentWindow?.label ?? null')
/** Moves the session to the window with this label (or matching it); its handle. */
const toWindow = async (want) => {
  for (let i = 0; i < 100; i++) {
    for (const handle of await call('GET', S('/window/handles'))) {
      await call('POST', S('/window'), { handle })
      const l = await label().catch(() => null)
      if (l && (want instanceof RegExp ? want.test(l) : l === want)) return handle
    }
    await sleep(100)
  }
  throw new Error(`No window ${want}`)
}
/** Calls a command of the shell from the window the session is on. */
const invoke = (cmd, args = {}) =>
  call('POST', S('/execute/async'), {
    script: `const done = arguments[arguments.length - 1]
      window.__TAURI_INTERNALS__.invoke(arguments[0], arguments[1]).then(done, (e) => done('error ' + e))`,
    args: [cmd, args],
  })
try {
  // The desk's capture window is made beside the first one: the checks start in the app's.
  await toWindow('main')
  console.log('in Tauri:', await exec('return "__TAURI_INTERNALS__" in window'))
  // Wait for the app to mount, then go to Settings, AI, Connectors.
  for (let i = 0; i < 100 && !(await exec('return !!document.querySelector("#app > *")')); i++)
    await sleep(100)
  await sleep(500)
  // A clean list: connectors from an earlier run stay in the app's storage.
  await exec('localStorage.removeItem("shiro.connectors"); location.reload()')
  await sleep(1000)
  for (let i = 0; i < 100 && !(await exec('return !!document.querySelector("#app > *")')); i++)
    await sleep(100)
  await exec('location.hash = "#/settings/connectors"')
  await sleep(1500)
  // The form for a connector of one's own opens from its row.
  await click('[data-testid=connector-custom]')
  await click('input[type=radio][value=local]')
  const name = await find('[data-testid=connector-name]')
  await call('POST', S(`/element/${name}/value`), { text: 'Shiro CLI' })
  const cmd = await find('input[placeholder^="npx"]')
  await call('POST', S(`/element/${cmd}/value`), {
    text: `node ${process.argv[3]} mcp ${project}`,
  })
  await click('[data-testid=connector-add]')
  let row = ''
  for (let i = 0; i < 300 && !/tools?\b/.test(row); i++) {
    await sleep(100)
    row = await text(await find('[data-testid=connector]'))
  }
  console.log('connector row:', JSON.stringify(row))
  if (!/\d+ tools/.test(row)) throw new Error('The local connector listed no tools')

  // The loopback sign-in: the Rust listener, and its event delivered to the webview.
  const port = await call('POST', S('/execute/async'), {
    script: `const done = arguments[arguments.length - 1]
      const T = window.__TAURI_INTERNALS__
      const handler = T.transformCallback((e) => { window.__oauth = e.payload })
      T.invoke('plugin:event|listen', { event: 'oauth-callback', target: { kind: 'Any' }, handler })
        .then(() => T.invoke('oauth_listen')).then(done, (e) => done('error ' + e))`,
    args: [],
  })
  console.log('loopback port:', port)
  const page = await (await fetch(`http://127.0.0.1:${port}/callback?code=abc&state=xyz`)).text()
  console.log('browser page says:', page.includes('Signed in'))
  let got = null
  for (let i = 0; i < 50 && !got; i++) {
    await sleep(100)
    got = await exec('return window.__oauth ?? null')
  }
  console.log('webview got:', JSON.stringify(got))
  if (got?.query?.code !== 'abc' || got?.query?.state !== 'xyz')
    throw new Error('The sign-in redirect did not reach the webview')

  // An HTML panel: served from the panel scheme with its own policy, its inline script runs
  // and talks to the app, where a srcdoc page would inherit the app's policy and stay dead.
  await exec(`window.__panel = null
    addEventListener('message', (e) => { window.__panel = e.data })`)
  const url = await call('POST', S('/execute/async'), {
    script: `const done = arguments[arguments.length - 1]
      window.__TAURI_INTERNALS__.invoke('panel_page', {
        html: '<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="default-src \\'none\\'; script-src \\'unsafe-inline\\'"></head><body><script>parent.postMessage({ jsonrpc: "2.0", method: "ui/notifications/initialized" }, "*")<\\/script></body></html>',
      }).then((t) => {
        const f = document.createElement('iframe')
        f.setAttribute('sandbox', 'allow-scripts')
        f.src = 'shiro-panel://localhost/' + t
        document.body.append(f)
        done(f.src)
      }, (e) => done('error ' + e))`,
    args: [],
  })
  console.log('panel url:', url)
  let panel = null
  for (let i = 0; i < 50 && !panel; i++) {
    await sleep(100)
    panel = await exec('return window.__panel')
  }
  console.log('panel said:', JSON.stringify(panel))
  if (panel?.method !== 'ui/notifications/initialized')
    throw new Error('The HTML panel did not run')

  // A second window: it opens at its route, and a request to the local API reaches one window
  // only, so an agent's write is not carried out twice.
  const main = await call('GET', S('/window'))
  const token = 'native'.repeat(8)
  const apiPort = await call('POST', S('/execute/async'), {
    script: `const done = arguments[arguments.length - 1]
      const T = window.__TAURI_INTERNALS__
      T.invoke('local_api_set', { enabled: true, port: 47619 })
        .then(() => T.invoke('local_api_add_client', { id: 'native-e2e', name: 'Native check', token: arguments[0], now: new Date().toISOString() }))
        .then((s) => T.invoke('window_open', { route: '/settings/agents' }).then(() => done(s.port)), (e) => done('error ' + e))`,
    args: [token],
  })
  console.log('local API port:', apiPort)
  /** Counts the local API requests this window is sent; resolves to the window's label. */
  const counting = () =>
    call('POST', S('/execute/async'), {
      script: `const done = arguments[arguments.length - 1]
        const T = window.__TAURI_INTERNALS__
        window.__api = 0
        const label = T.metadata.currentWindow.label
        // Asked again in the same window, it only starts the count again.
        if (window.__apiCounting) return done(label)
        window.__apiCounting = true
        const handler = T.transformCallback(() => { window.__api++ })
        T.invoke('plugin:event|listen', { event: 'local-api-request', target: { kind: 'WebviewWindow', label }, handler })
          .then(() => done(label), (e) => done('error ' + e))`,
      args: [],
    })
  const other = await toWindow(/^window-/)
  for (let i = 0; i < 100 && !(await exec('return !!document.querySelector("#app > *")')); i++)
    await sleep(100)
  const second = await counting()
  const route = await exec('return location.hash')
  console.log('second window:', second, route)
  if (!/^window-/.test(second) || route !== '#/settings/agents')
    throw new Error('The second window did not open at its route')
  await call('POST', S('/window'), { handle: main })
  await counting()
  // The app answers or not; only who was asked matters here.
  await fetch(`http://127.0.0.1:${apiPort}/api/v1/projects`, {
    headers: { authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(3000),
  }).catch(() => null)
  const inMain = await exec('return window.__api')
  await call('POST', S('/window'), { handle: other })
  const inSecond = await exec('return window.__api')
  console.log('local API requests, first window:', inMain, 'second:', inSecond)
  if (inMain !== 1 || inSecond !== 0)
    throw new Error('The local API request did not go to one window')

  // The writing desk's capture window: shown when asked (a test cannot press a system shortcut),
  // at its route, bare, with the keys.
  await call('POST', S('/window'), { handle: main })
  await invoke('desk_capture_show')
  const capture = await toWindow('capture')
  for (
    let i = 0;
    i < 100 && !(await exec('return !!document.querySelector("[data-testid=capture]")'));
    i++
  )
    await sleep(100)
  const shown = await exec(
    'return { route: location.hash, bare: !document.querySelector(".inbox-button"), field: !!document.querySelector("[data-testid=inbox-field]") }',
  )
  await call('POST', S('/window'), { handle: main })
  const visible = await invoke('plugin:window|is_visible', { label: 'capture' })
  console.log('capture window:', JSON.stringify(shown), 'visible:', visible)
  if (shown.route !== '#/capture' || !shown.bare || !shown.field || visible !== true)
    throw new Error('The capture window did not show')

  // A draft typed there is still there after the window was hidden and shown again.
  await call('POST', S('/window'), { handle: capture })
  // A draft from an earlier run is still there, as it should be: this one starts from nothing.
  await call('POST', S(`/element/${await find('[data-testid=inbox-field]')}/clear`), {})
  await call('POST', S(`/element/${await find('[data-testid=inbox-field]')}/value`), {
    text: 'Half a thought',
  })
  await invoke('desk_capture_hide')
  await call('POST', S('/window'), { handle: main })
  let hidden = true
  for (let i = 0; i < 50 && hidden !== false; i++) {
    await sleep(100)
    hidden = await invoke('plugin:window|is_visible', { label: 'capture' })
  }
  await invoke('desk_capture_show')
  await call('POST', S('/window'), { handle: capture })
  await sleep(500)
  // The field is an editor, not a textarea: its words are its text.
  const draft = await exec(
    'return document.querySelector("[data-testid=inbox-field]").textContent.trim()',
  )
  console.log('capture window hidden:', hidden === false, 'draft kept:', JSON.stringify(draft))
  if (hidden !== false || draft !== 'Half a thought')
    throw new Error('The capture window did not hide, or lost its draft')
  await exec('localStorage.removeItem("shiro.desk.draft")')

  // It holds no book, so it never answers the local API: not beside the first window...
  const asCapture = await counting()
  await call('POST', S('/window'), { handle: main })
  await counting()
  const ask = () =>
    fetch(`http://127.0.0.1:${apiPort}/api/v1/projects`, {
      headers: { authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(3000),
    }).catch(() => null)
  await ask()
  const mainAgain = await exec('return window.__api')
  await call('POST', S('/window'), { handle: capture })
  const captureFirst = await exec('return window.__api')
  // ...and not once the first window is closed, though `capture` sorts before `window-1`.
  // Closed as its own close button would: the page saves, then the window goes.
  await call('POST', S('/window'), { handle: other })
  await invoke('plugin:window|close', { label: 'main' })
  for (let i = 0; i < 50 && (await call('GET', S('/window/handles'))).includes(main); i++)
    await sleep(100)
  if ((await call('GET', S('/window/handles'))).includes(main))
    throw new Error('The first window did not close')
  await counting()
  await ask()
  const inOther = await exec('return window.__api')
  await call('POST', S('/window'), { handle: capture })
  const captureThen = await exec('return window.__api')
  console.log(
    `local API with the capture window (${asCapture}) open, first window:`,
    mainAgain,
    'capture:',
    captureFirst,
    '| first window closed, second:',
    inOther,
    'capture:',
    captureThen,
  )
  if (
    asCapture !== 'capture' ||
    mainAgain !== 1 ||
    captureFirst !== 0 ||
    inOther !== 1 ||
    captureThen !== 0
  )
    throw new Error('The local API request went to the capture window, or to none')

  await call('POST', S('/window'), { handle: other })
  await invoke('desk_capture_hide')
  await call('POST', S('/execute/async'), {
    script: `const done = arguments[arguments.length - 1]
      const T = window.__TAURI_INTERNALS__
      T.invoke('local_api_update_client', { id: 'native-e2e', remove: true })
        .then(() => T.invoke('local_api_set', { enabled: false })).then(done, done)`,
    args: [],
  })
  console.log('ok')
} finally {
  await call('DELETE', S(''))
}
