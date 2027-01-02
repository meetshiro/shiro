import type { Page, Route } from '@playwright/test'

// A phone or a tablet for the specs: a keyboard that covers the foot of the screen without
// resizing the page, as iOS's does, and a model server on this computer (an Ollama stand-in).

export const PHONE = { viewport: { width: 393, height: 852 }, hasTouch: true, isMobile: true }
export const TABLET = { viewport: { width: 834, height: 1194 }, hasTouch: true, isMobile: true }
export const KB = 336
const MODEL = 'gemma-4-26b-a4b'
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
}

function sse(text: string): string {
  const chunk = (delta: object, finish: string | null = null) =>
    `data: ${JSON.stringify({
      id: 'x',
      object: 'chat.completion.chunk',
      created: 0,
      model: MODEL,
      choices: [{ index: 0, delta, finish_reason: finish }],
    })}\n\n`
  const parts = text.match(/[\s\S]{1,24}/g) ?? ['']
  return `${parts.map((p) => chunk({ content: p })).join('')}${chunk({}, 'stop')}data: [DONE]\n\n`
}

export async function seedTouch(
  page: Page,
  o: {
    locale?: 'en' | 'fr' | 'de'
    theme?: 'paper' | 'ink'
    /** What the model answers; `hold` keeps the answer back until it resolves. */
    reply?: () => string
    hold?: () => Promise<void>
    ui?: object
  } = {},
) {
  await page.addInitScript(
    ([ui, model]) => {
      if (!sessionStorage.getItem('seeded')) {
        localStorage.clear()
        localStorage.setItem('shiro.ui', JSON.stringify(ui))
        if (model)
          localStorage.setItem(
            'shiro.ai',
            JSON.stringify({
              setups: [
                {
                  id: 'balanced',
                  kind: 'balanced',
                  chains: {},
                  leads: {
                    write: { route: 'local', provider: 'ollama', modelId: model },
                    ask: { route: 'local', provider: 'ollama', modelId: model },
                  },
                },
              ],
              mode: 'manual',
            }),
          )
        sessionStorage.setItem('seeded', '1')
      }
      const target = new EventTarget()
      const w = window as unknown as { kb: number; setKb: (h: number) => void }
      w.kb = 0
      Object.defineProperty(window, 'visualViewport', {
        get: () => ({
          get height() {
            return innerHeight - w.kb
          },
          width: innerWidth,
          offsetTop: 0,
          offsetLeft: 0,
          scale: 1,
          addEventListener: target.addEventListener.bind(target),
          removeEventListener: target.removeEventListener.bind(target),
        }),
      })
      w.setKb = (h) => {
        w.kb = h
        target.dispatchEvent(new Event('resize'))
      }
    },
    [
      {
        locale: o.locale ?? 'en',
        theme: o.theme ?? 'paper',
        editor: { view: 'scene', viewChosen: true },
        ...o.ui,
      },
      o.reply ? MODEL : '',
    ] as const,
  )
  await page.route(/127\.0\.0\.1:(8737|1234)\//, (r) => r.abort())
  await page.route('http://127.0.0.1:11434/**', async (r: Route) => {
    if (!o.reply) return r.abort()
    const req = r.request()
    if (req.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: CORS })
    if (req.url().endsWith('/models'))
      return r.fulfill({ headers: CORS, json: { object: 'list', data: [{ id: MODEL }] } })
    const own = !/The text before the caret|[Rr]ewrite/.test(JSON.stringify(req.postDataJSON()))
    if (!own) await o.hold?.()
    await r
      .fulfill({
        status: 200,
        headers: { ...CORS, 'content-type': 'text/event-stream' },
        body: sse(own ? '' : o.reply()),
      })
      // Stopped while it was held back: nobody is waiting for it.
      .catch(() => {})
  })
}

export const keyboard = (page: Page, h = KB) =>
  page.evaluate((h) => (window as unknown as { setKb: (h: number) => void }).setKb(h), h)

export const text = (page: Page) => page.locator('.scene-editor .ProseMirror').first()

/** The caret at the end of the sample's first scene, the keyboard up. */
export async function writeAtEnd(page: Page, kb = KB) {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await text(page).click()
  await keyboard(page, kb)
  await page.keyboard.press('ControlOrMeta+End')
  // The editor reads the caret's move a moment later; a key pressed before that is put back.
  await page.waitForTimeout(300)
}
