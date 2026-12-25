import type { Page, WebSocketRoute } from '@playwright/test'

// Dictation in the browser goes through Shiro Cloud (public core sync/dictation.ts): the app is
// signed in, its sound goes to `/dictation` on the sync host, and the words come back. Here the
// account is answered in the test and the socket is a stand-in that says what the writer said.

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
}

const ACCOUNT = {
  id: 'u1',
  email: 'ines@example.com',
  name: 'Ines Marlowe',
  newsletter: 'off',
  locale: 'en',
  plan: 'free',
  freeAi: true,
  storage: { used: 0, limit: 1e9 },
  createdAt: '2026-10-28T00:00:00Z',
}

export interface Dictations {
  /** Each dictation's `hello`: its language and the names it was primed with. */
  hellos: { lang: string; terms: string[] }[]
  /** Bytes of sound the open dictation sent. */
  bytes(): number
  /** Says words to the open dictation; false while none is open. */
  hear(text: string, final: boolean): boolean
  /** Refuses the next dictation for this reason. */
  refuseNext(reason: string): void
}

/** A microphone that plays a tone (Chromium's fake device), for `test.use`. */
export const FAKE_MICROPHONE = {
  launchOptions: {
    args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'],
  },
  permissions: ['microphone'],
}

/** Signs the app in (before `goto`) and stands in for Shiro Cloud's dictation socket. */
export async function cloudDictation(page: Page): Promise<Dictations> {
  await page.addInitScript(() => sessionStorage.setItem('shiro.secret.shiro.session', 'tok'))
  await page.route('https://api.meetshiro.com/**', async (route) => {
    const r = route.request()
    if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
    const path = new URL(r.url()).pathname
    const json = (v: unknown, status = 200) => route.fulfill({ status, headers: CORS, json: v })
    if (path === '/v1/me') return json(ACCOUNT)
    if (path === '/v1/projects' || path === '/v1/devices' || path === '/v1/plugins') return json([])
    return json({ error: { code: 'not_found', message: 'Not here' } }, 404)
  })
  // Book sync is not part of these tests: its sockets wait and are never answered.
  await page.routeWebSocket(/sync\.meetshiro\.com\/(?!dictation)/, () => {})
  const d = {
    hellos: [] as { lang: string; terms: string[] }[],
    open: null as WebSocketRoute | null,
    sent: 0,
    refuse: '',
  }
  await page.routeWebSocket(/\/dictation$/, (ws) => {
    ws.onMessage((m) => {
      if (typeof m !== 'string') {
        if (d.open === ws) d.sent += m.length
        return
      }
      const msg = JSON.parse(m) as { t: string; lang?: string; terms?: string[] }
      if (msg.t === 'hello') {
        if (d.refuse) {
          ws.send(JSON.stringify({ t: 'refused', reason: d.refuse }))
          d.refuse = ''
          return void ws.close()
        }
        d.hellos.push({ lang: msg.lang!, terms: msg.terms ?? [] })
        d.open = ws
        d.sent = 0
        ws.send(JSON.stringify({ t: 'ready' }))
      } else if (msg.t === 'stop') {
        if (d.open === ws) d.open = null
        ws.send(JSON.stringify({ t: 'done', seconds: 1, credits: 10 }))
        void ws.close()
      }
    })
    ws.onClose(() => {
      if (d.open === ws) d.open = null
    })
  })
  return {
    hellos: d.hellos,
    bytes: () => d.sent,
    hear(text, final) {
      if (!d.open) return false
      d.open.send(JSON.stringify({ t: 'words', text, final }))
      return true
    },
    refuseNext(reason) {
      d.refuse = reason
    },
  }
}
