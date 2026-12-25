import { expect, test, type Page, type Route } from '@playwright/test'
import { openPart, scenePlan } from './drawer'

// A scene's beats (docs/structures): planned beside the scene, in a card at the top of the drawer's
// Notes panel, never in the text. The writer's beats stay in front matter; which of them the text
// already carries is Shiro's reading (the beat-places analyzer), shown as a tick that leads to the
// passage. A model server on this computer stands in for the local model.

const UI = {
  en: {
    title: 'Beats',
    first: 'What happens first?',
    beat: (n: number) => `Beat ${n}`,
    count: '1 of 3 written',
    written: 'Written',
    goTo: 'Go to beat 1 in the text',
    options: 'Beat options',
    structure: 'Scene structure',
  },
  fr: {
    title: 'Temps forts',
    first: 'Que se passe-t-il d’abord ?',
    beat: (n: number) => `Temps fort ${n}`,
    count: 'Écrits : 1 sur 3',
    written: 'Écrit',
    goTo: 'Aller au temps fort 1 dans le texte',
    options: 'Options des temps forts',
    structure: 'Structure de scène',
  },
} as const

const MODEL = 'gemma-4-26b-a4b'
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
}
const OPENING = 'The flats ran white to the edge of the world'

type Body = {
  messages: { role: string; content: unknown }[]
  response_format?: { json_schema?: { name?: string; schema?: { properties?: object } } }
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

/** The model finds the first beat at the scene's opening; the others are not written yet. */
async function mockModel(page: Page, calls: Body[]) {
  await page.route(/127\.0\.0\.1:(8737|1234)\//, (r) => r.abort())
  await page.route('http://127.0.0.1:11434/v1/**', async (r: Route) => {
    const req = r.request()
    if (req.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: CORS })
    if (req.url().endsWith('/models'))
      return r.fulfill({ headers: CORS, json: { object: 'list', data: [{ id: MODEL }] } })
    const body = req.postDataJSON() as Body
    // The panel's suggested questions and the conversation's title are their own small calls.
    if (
      /might ask their writing assistant next|You name conversations|pick up their book/.test(
        JSON.stringify(body),
      )
    )
      return r.fulfill({
        status: 200,
        headers: { ...CORS, 'content-type': 'text/event-stream' },
        body: sse(''),
      })
    calls.push(body)
    const parts = Object.keys(body.response_format?.json_schema?.schema?.properties ?? {})
    const out: Record<string, object> = {}
    for (const p of parts)
      out[p] =
        p === 'beat-places'
          ? { beat: [{ value: 1, quote: OPENING }] }
          : { pov: [], cast: [], mentioned: [], location: [], story_time: [], synopsis: [] }
    return r.fulfill({
      status: 200,
      headers: { ...CORS, 'content-type': 'text/event-stream' },
      body: sse(JSON.stringify(out)),
    })
  })
}

const LOCAL_AI = {
  setups: [
    {
      id: 'balanced',
      kind: 'balanced',
      chains: {},
      leads: {
        write: { route: 'local', provider: 'ollama', modelId: MODEL },
        ask: { route: 'local', provider: 'ollama', modelId: MODEL },
      },
    },
  ],
  mode: 'manual',
}

function seed(page: Page, locale: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja', ai: boolean) {
  return page.addInitScript(
    ([l, a]) => {
      if (!sessionStorage.getItem('seeded')) {
        localStorage.clear()
        localStorage.setItem(
          'shiro.ui',
          JSON.stringify({
            locale: l,
            theme: 'paper',
            editor: { view: 'scene', viewChosen: true },
          }),
        )
        if (a) localStorage.setItem('shiro.ai', JSON.stringify(a))
        sessionStorage.setItem('seeded', '1')
      }
    },
    [locale, ai ? LOCAL_AI : null] as const,
  )
}

async function openBeats(page: Page) {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await page.getByTestId('scene-page-toggle').click()
  await openPart(page, 'notes')
  // The drawer's Notes: the scene's plan lives there only, never above its text.
  return page.getByTestId('notes-panel').getByTestId('beats-card')
}

const alt = (key: string) => `Alt+${key}`

for (const locale of ['en', 'fr'] as const) {
  const L = UI[locale]

  test(`beats are typed as an outline beside the scene, never in its text (${locale})`, async ({
    page,
  }) => {
    await seed(page, locale, false)
    const card = await openBeats(page)
    await expect(card.getByRole('heading', { name: L.title })).toBeVisible()
    const beats = card.getByTestId('beat-text')
    await expect(beats).toHaveCount(1)
    await expect(beats.first()).toHaveAttribute('placeholder', L.first)

    // Enter starts the next beat; the caret follows.
    await beats.first().click()
    await page.keyboard.type('Mara crosses the flats')
    await page.keyboard.press('Enter')
    await page.keyboard.type('Joss is waiting')
    await page.keyboard.press('Enter')
    await page.keyboard.type('Rousse waves')
    await expect(beats).toHaveCount(3)
    await expect(beats.nth(2)).toBeFocused()
    await expect(card.getByRole('textbox', { name: L.beat(3) })).toHaveValue('Rousse waves')

    // Alt with an arrow moves a beat; the caret goes with it.
    await page.keyboard.press(alt('ArrowUp'))
    await expect(beats.nth(1)).toHaveValue('Rousse waves')
    await expect(beats.nth(1)).toBeFocused()
    await expect(beats.nth(2)).toHaveValue('Joss is waiting')

    // Backspace on an empty beat removes it.
    await beats.nth(2).click()
    await page.keyboard.press('End')
    await page.keyboard.press('Enter')
    await expect(beats).toHaveCount(4)
    await page.keyboard.press('Backspace')
    await expect(beats).toHaveCount(3)
    await expect(beats.nth(2)).toBeFocused()

    // Nothing of it reaches the text, and the details no longer hold beats.
    await page.keyboard.press('Escape')
    await expect(page.getByRole('textbox', { name: /^Text of|^Texte de/ })).not.toContainText(
      'Joss is waiting',
    )
    await expect(page.getByTestId('scene-slots')).toHaveCount(0)

    // Kept in the scene: there when it is opened again, in its plan in Notes, never above the text.
    await page.goto('/#/p/sample/board')
    await page.goto('/#/p/sample/write?scene=SAMPLE0101')
    const plan = await scenePlan(page)
    await expect(page.getByTestId('scene-plan')).toHaveCount(0)
    await expect(plan.getByTestId('beat-text')).toHaveCount(3)
    await expect(plan.getByTestId('beat-text').nth(1)).toHaveValue('Rousse waves')

    // Its title folds the beats to one line, and they stay folded from scene to scene.
    const fold = plan.getByTestId('beats-card').getByTestId('part-fold')
    await fold.click()
    await expect(fold).toHaveAttribute('aria-expanded', 'false')
    await expect(plan.getByTestId('beat-text')).toHaveCount(0)
    await fold.click()
    await expect(plan.getByTestId('beat-text')).toHaveCount(3)

    // A scene structure names the beats' places.
    await plan.getByRole('button', { name: L.options }).click()
    await page.getByRole('menuitem', { name: L.structure }).click()
    await expect(page.getByRole('menuitemradio').first()).toBeVisible()
  })

  test(`Shiro ticks the beats the text already carries, and leads to them (${locale})`, async ({
    page,
  }) => {
    test.setTimeout(120_000)
    await seed(page, locale, true)
    const calls: Body[] = []
    await mockModel(page, calls)
    const card = await openBeats(page)
    await card.getByTestId('beat-text').first().click()
    await page.keyboard.type('Mara crosses the flats')
    await page.keyboard.press('Enter')
    await page.keyboard.type('Rousse waves')
    await page.keyboard.press('Enter')
    await page.keyboard.type('The ferry leaves')
    await page.keyboard.press('Escape')

    // Once the scene settles, Shiro reads where its beats are, given as a numbered list.
    await expect
      .poll(
        () =>
          calls.filter((c) =>
            JSON.stringify(c.messages).includes('1. Mara crosses the flats\\n2. Rousse waves'),
          ).length,
        { timeout: 90_000 },
      )
      .toBeGreaterThan(0)
    await expect(card.getByTestId('beats-count')).toHaveText(L.count)
    const first = card.getByTestId('beat-row').first()
    await expect(first.getByRole('img', { name: L.written, exact: true })).toBeVisible()
    await expect(card.getByTestId('beat-go')).toHaveCount(1)

    // The tick leads to the passage: the editor selects its opening words.
    await first.hover()
    await card.getByRole('button', { name: L.goTo }).click()
    await expect
      .poll(() => page.evaluate(() => String(document.getSelection() ?? '')))
      .toContain(OPENING)
  })
}
