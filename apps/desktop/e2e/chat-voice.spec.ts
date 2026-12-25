import { expect, test, type Page, type Route } from '@playwright/test'
import { cloudDictation, FAKE_MICROPHONE, type Dictations } from './cloudDictation'

// Speaking to Shiro in the chat: a press on the microphone dictates into the message box, holding
// it records a voice message, and Shiro reads its reply to a spoken message aloud, marking the
// words as it goes. A typed message is answered in silence, with Listen under the reply. In the
// browser the words come from Shiro Cloud (a stand-in socket here); the microphone, the voice
// and the shell's transcriber are stand-ins too.

const MODEL = 'gemma-4-26b-a4b'
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
}

// A microphone that plays a tone (Chromium's fake device).
test.use(FAKE_MICROPHONE)

type Body = { messages: { role: string; content: unknown }[] }

function sse(text: string): string {
  const chunk = (delta: object, finish: string | null = null) =>
    `data: ${JSON.stringify({ id: 'x', object: 'chat.completion.chunk', created: 0, model: MODEL, choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`
  const parts = text.match(/[\s\S]{1,24}/g) ?? []
  return `${parts.map((p) => chunk({ content: p })).join('')}${chunk({}, 'stop')}data: [DONE]\n\n`
}

async function mockModel(page: Page, answer: string) {
  const calls: Body[] = []
  await page.route(/127\.0\.0\.1:(8737|1234)\//, (r) => r.abort())
  await page.route('http://127.0.0.1:11434/v1/**', async (r: Route) => {
    const req = r.request()
    if (req.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: CORS })
    if (req.url().endsWith('/models'))
      return r.fulfill({ headers: CORS, json: { object: 'list', data: [{ id: MODEL }] } })
    const body = req.postDataJSON() as Body
    const event = { ...CORS, 'content-type': 'text/event-stream' }
    if (
      /might ask their writing assistant next|You name conversations|pick up their book/.test(
        JSON.stringify(body),
      )
    )
      return r.fulfill({ status: 200, headers: event, body: sse('') })
    calls.push(body)
    return r.fulfill({
      status: 200,
      headers: event,
      body: sse(JSON.stringify({ answer, action: 'none', instruction: '' })),
    })
  })
  return calls
}

type Fake = {
  __spoken: string[]
  __speechDone(): void
  __asked: { seconds: number; prompt: string }[]
}

/** The app with a model, a voice that says what it is given, and (unless `recogniser` is false)
 *  signed in to Shiro Cloud, which writes out what the writer says. */
async function seed(
  page: Page,
  o: { recogniser?: boolean; transcriber?: boolean; transcript?: string } = {},
): Promise<Dictations> {
  await page.addInitScript(
    ([model, transcriber, transcript]) => {
      if (!sessionStorage.getItem('seeded')) {
        localStorage.clear()
        localStorage.setItem(
          'shiro.ui',
          JSON.stringify({
            locale: 'en',
            theme: 'paper',
            editor: { view: 'scene', viewChosen: true },
            dictation: { model: 'ggml-base.bin' },
          }),
        )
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
            mode: 'auto',
          }),
        )
        sessionStorage.setItem('seeded', '1')
      }
      const w = window as unknown as Record<string, unknown>

      // A voice on this device: it keeps what it is asked to say, names each word as it starts,
      // and holds a sentence until the test lets it end.
      type U = {
        text: string
        onboundary: ((e: object) => void) | null
        onend: (() => void) | null
      }
      const spoken: string[] = []
      let saying: U | null = null
      w.__spoken = spoken
      w.__speechDone = () => {
        const u = saying
        saying = null
        u?.onend?.()
      }
      w.SpeechSynthesisUtterance = class {
        onboundary = null
        onend = null
        onerror = null
        constructor(public text: string) {}
      }
      const voice = {
        voiceURI: 'test',
        name: 'Test voice',
        lang: 'en-US',
        localService: true,
        default: true,
      }
      Object.defineProperty(window, 'speechSynthesis', {
        configurable: true,
        value: {
          getVoices: () => [voice],
          addEventListener() {},
          removeEventListener() {},
          speak(u: U) {
            spoken.push(u.text)
            saying = u
            const second = u.text.indexOf(' ') + 1
            setTimeout(() => {
              if (saying !== u) return
              u.onboundary?.({
                name: 'word',
                charIndex: second,
                charLength: u.text.slice(second).split(/\s/)[0]!.length,
              })
            }, 20)
          },
          cancel() {
            const u = saying
            saying = null
            u?.onend?.()
          },
        },
      })

      if (transcriber) {
        const asked: { seconds: number; prompt: string }[] = []
        w.__asked = asked
        w.__shiroTranscribe = async (o: { prompt: string; pcm: Int16Array }) => {
          asked.push({ seconds: o.pcm.length / 16000, prompt: o.prompt })
          return transcript
        }
      }
    },
    [MODEL, o.transcriber ?? false, o.transcript ?? 'Who is Rouss?'] as const,
  )
  // Signed out, the browser has no recogniser: no microphone unless the shell writes out.
  if (o.recogniser === false)
    return { hellos: [], bytes: () => 0, hear: () => false, refuseNext() {} }
  return cloudDictation(page)
}

const panel = (page: Page) => page.getByRole('complementary', { name: 'Shiro' })
const box = (page: Page) => panel(page).getByRole('textbox', { name: /^Ask Shiro/ })
const mic = (page: Page) => panel(page).getByTestId('shiro-mic')
const hear = (d: Dictations, words: string, final = true) =>
  expect.poll(() => d.hear(words, final)).toBe(true)
const spoken = (page: Page) => page.evaluate(() => (window as unknown as Fake).__spoken)
const marked = (page: Page, name: string) =>
  page.evaluate((name) => {
    const h = (CSS as unknown as { highlights: Map<string, Set<Range>> }).highlights.get(name)
    return h ? [...h].map((r) => r.toString()).join('|') : null
  }, name)

test('a press on the microphone dictates into the box, and the reply is read aloud', async ({
  page,
}) => {
  const d = await seed(page)
  const calls = await mockModel(page, 'Rousse runs the ferry. He has known **Marta** for years.')
  await page.goto('/#/p/sample/write')
  await expect(mic(page)).toHaveAccessibleName('Dictate')
  await mic(page).click()
  await expect(mic(page)).toHaveAccessibleName('Stop dictating')
  await expect(mic(page)).toHaveAttribute('aria-pressed', 'true')

  // Through Shiro Cloud, in the interface's language, primed with the World's names.
  await expect.poll(() => d.hellos.length).toBe(1)
  expect(d.hellos[0]!.lang).toBe('en')
  expect(d.hellos[0]!.terms).toContain('Rousse')

  // What is still being heard shows in the box and settles there; a near miss of a name is put
  // right, and the writer can correct the rest before sending.
  await hear(d, 'who is', false)
  await expect(box(page)).toHaveValue('who is')
  await hear(d, 'Who is Rouss?')
  await expect(box(page)).toHaveValue('Who is Rousse?')
  await box(page).press('Enter')
  await expect(mic(page)).toHaveAccessibleName('Dictate')
  await expect(panel(page).locator('.conversation .user .bubble')).toHaveText('Who is Rousse?')
  // The model is told it was spoken, and that its reply will be heard.
  await expect.poll(() => calls.length).toBe(1)
  expect(JSON.stringify(calls[0]!.messages)).toContain('Your reply will be read aloud')

  // Read one sentence at a time, without the Markdown marks, the sentence and its word marked.
  await expect(panel(page)).toContainText('He has known Marta for years.')
  await expect.poll(() => spoken(page)).toEqual(['Rousse runs the ferry.'])
  await expect.poll(() => marked(page, 'shiro-read-sentence')).toBe('Rousse runs the ferry.')
  await expect.poll(() => marked(page, 'shiro-read-word')).toBe('runs')
  await page.evaluate(() => (window as unknown as Fake).__speechDone())
  await expect
    .poll(() => spoken(page))
    .toEqual(['Rousse runs the ferry.', 'He has known Marta for years.'])
  await expect.poll(() => marked(page, 'shiro-read-word')).toBe('has')
  // Typing in the box stops the reading: the writer has the floor.
  await box(page).pressSequentially('And')
  await expect.poll(() => marked(page, 'shiro-read-sentence')).toBeNull()
})

test('a typed message is answered in silence, and Listen reads the reply', async ({ page }) => {
  await seed(page)
  const calls = await mockModel(page, 'Rousse runs the ferry. He has known Marta for years.')
  await page.goto('/#/p/sample/write')
  await box(page).fill('Who is Rousse?')
  await box(page).press('Enter')
  await expect(panel(page)).toContainText('He has known Marta for years.')
  expect(JSON.stringify(calls[0]!.messages)).not.toContain('read aloud')
  expect(await spoken(page)).toEqual([])

  const listen = panel(page).getByTestId('listen-turn')
  await panel(page).locator('.reply').hover()
  await expect(listen).toHaveAccessibleName('Listen')
  await listen.click()
  await expect.poll(() => spoken(page)).toEqual(['Rousse runs the ferry.'])
  await expect(listen).toHaveAccessibleName('Stop reading')
  await listen.click()
  await expect(listen).toHaveAccessibleName('Listen')
  await expect.poll(() => marked(page, 'shiro-read-sentence')).toBeNull()
  // Nothing more is said once stopped.
  await page.waitForTimeout(300)
  expect(await spoken(page)).toEqual(['Rousse runs the ferry.'])
})

test('holding the microphone records a voice message, sent with its words on release', async ({
  page,
}) => {
  await seed(page, { recogniser: false, transcriber: true })
  const calls = await mockModel(page, 'Rousse runs the ferry.')
  await page.goto('/#/p/sample/write')
  const at = (await mic(page).boundingBox())!
  await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2)
  await page.mouse.down()
  const strip = panel(page).getByTestId('voice-recording')
  await expect(strip).toContainText('Recording 0:01', { timeout: 6000 })
  await expect(strip).toContainText('Release to send')
  // Slid away from the button, letting go would drop it; back on it, it is sent.
  await page.mouse.move(at.x - 200, at.y - 200)
  await expect(strip).toContainText('Release to cancel')
  await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2)
  await expect(strip).toContainText('Release to send')
  await page.mouse.up()
  await expect(strip).toHaveCount(0)

  // Written out on this device with the World's names, then sent as a spoken message: the
  // recording's shape and length, then the words, with the name spelled as the World spells it.
  const turn = panel(page).locator('.conversation .user').first()
  await expect(turn.locator('.bubble')).toHaveText('Who is Rousse?')
  await expect(turn.getByTestId('voice-note')).toHaveAccessibleName(/^Voice message, 0:0[1-4]$/)
  const asked = await page.evaluate(() => (window as unknown as Fake).__asked)
  expect(asked).toHaveLength(1)
  expect(asked[0]!.seconds).toBeGreaterThan(1)
  expect(asked[0]!.prompt).toContain('Rousse')
  await expect.poll(() => calls.length).toBe(1)
  expect(JSON.stringify(calls[0]!.messages)).toContain('Your reply will be read aloud')
  await expect.poll(() => spoken(page)).toEqual(['Rousse runs the ferry.'])

  // The recording plays here, the device it was made on, and is in no file of the project.
  await expect(turn.getByTestId('voice-play')).toBeEnabled()
  const kept = await page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        const r = indexedDB.open('shiro-voice')
        r.onsuccess = () => {
          const n = r.result.transaction('notes').objectStore('notes').count()
          n.onsuccess = () => resolve(n.result)
        }
      }),
  )
  expect(kept).toBe(1)
})

test('a held press let go away from the button sends nothing', async ({ page }) => {
  await seed(page, { recogniser: false, transcriber: true })
  const calls = await mockModel(page, 'Never asked.')
  await page.goto('/#/p/sample/write')
  const at = (await mic(page).boundingBox())!
  await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2)
  await page.mouse.down()
  await expect(panel(page).getByTestId('voice-recording')).toBeVisible({ timeout: 6000 })
  await page.mouse.move(at.x - 200, at.y - 200)
  await page.mouse.up()
  await expect(panel(page).getByTestId('voice-recording')).toHaveCount(0)
  await expect(panel(page).getByTestId('voice-note')).toHaveCount(0)
  await page.waitForTimeout(300)
  expect(calls).toHaveLength(0)
})

test('when Shiro Cloud will not listen, the microphone says why', async ({ page }) => {
  const d = await seed(page)
  await mockModel(page, 'Rousse runs the ferry.')
  await page.goto('/#/p/sample/write')
  d.refuseNext('credits')
  await mic(page).click()
  await expect(panel(page).getByTestId('voice-problem')).toContainText(
    'Dictation in the web app uses AI credits, and none are left this month.',
  )
  await expect(mic(page)).toHaveAccessibleName('Dictate')
})

test('where the device cannot listen, no microphone is offered', async ({ page }) => {
  await seed(page, { recogniser: false })
  await mockModel(page, 'Rousse runs the ferry.')
  await page.goto('/#/p/sample/write')
  await expect(box(page)).toBeVisible()
  await expect(mic(page)).toHaveCount(0)
})

test('hands-free: a pause sends, Shiro reads its reply, then the microphone opens again', async ({
  page,
}) => {
  const d = await seed(page)
  const calls = await mockModel(page, 'Rousse runs the ferry.')
  await page.goto('/#/p/sample/write')
  await mic(page).click()
  const row = panel(page).getByTestId('voice-listening')
  await expect(row).toContainText('Listening')
  const handsFree = panel(page).getByRole('switch', { name: 'Hands-free' })
  await expect(handsFree).toHaveAttribute('aria-checked', 'false')
  await handsFree.click()
  await expect(handsFree).toHaveAttribute('aria-checked', 'true')

  // Nothing is pressed: the pause after the words sends them.
  await hear(d, 'Who is Rousse?')
  await expect(box(page)).toHaveValue('Who is Rousse?')
  await expect(panel(page).locator('.conversation .user .bubble')).toHaveText('Who is Rousse?', {
    timeout: 6000,
  })
  await expect.poll(() => calls.length).toBe(1)
  // Shiro's turn: the microphone is closed while it writes and reads, so it never hears itself.
  await expect.poll(() => spoken(page)).toEqual(['Rousse runs the ferry.'])
  await expect(row).toContainText('Shiro’s turn')
  await expect(mic(page)).toHaveAttribute('aria-pressed', 'false')
  expect(d.hellos).toHaveLength(1)

  // The reply is read: the microphone opens again for the writer's next words.
  await page.evaluate(() => (window as unknown as Fake).__speechDone())
  await expect(mic(page)).toHaveAttribute('aria-pressed', 'true')
  await expect(row).toContainText('Listening')
  await expect.poll(() => d.hellos.length).toBe(2)

  // A press on the microphone ends it, hands-free with it.
  await mic(page).click()
  await expect(row).toHaveCount(0)
  await hear(d, 'never heard').catch(() => {})
  await page.waitForTimeout(2200)
  expect(calls).toHaveLength(1)
})

test('a long voice message can be kept as a note', async ({ page }) => {
  const thought = Array.from(
    { length: 14 },
    (_, i) => `Thought ${i + 1} about the ferry and the storm.`,
  ).join(' ')
  await seed(page, { recogniser: false, transcriber: true, transcript: thought })
  await mockModel(page, 'That is a lot to work with.')
  await page.goto('/#/p/sample/write')
  const at = (await mic(page).boundingBox())!
  await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2)
  await page.mouse.down()
  await expect(panel(page).getByTestId('voice-recording')).toContainText('Recording 0:01', {
    timeout: 6000,
  })
  await page.mouse.up()
  const ramble = panel(page).getByTestId('voice-ramble')
  await expect(ramble).toBeVisible()
  // Sorting it into the book takes Shiro's tools: not offered with a model that has none.
  await expect(ramble.getByRole('button', { name: 'Sort it into the book' })).toHaveCount(0)
  await ramble.getByRole('button', { name: 'Keep as a note' }).click()
  await expect(ramble).toContainText('Kept in your notes')
  await expect(ramble.getByRole('button', { name: 'Keep as a note' })).toHaveCount(0)
})
