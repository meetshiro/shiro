import { expect, test, type Page } from '@playwright/test'
import { openPart } from './drawer'
import { wholeProject } from './whole-project'

// The manuscript report: Read the book shows what it will read and cost first, reads the book
// chapter by chapter on the writer's model, writes the letter, and turns what it found into tasks
// on the Worklist. A model server on this computer stands in for the writer's local model.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('seeded')) {
      localStorage.clear()
      localStorage.setItem(
        'shiro.ui',
        JSON.stringify({
          locale: 'en',
          theme: 'paper',
          editor: { view: 'scene', viewChosen: true },
        }),
      )
      sessionStorage.setItem('seeded', '1')
    }
  })
})

const model = 'gemma-4-26b-a4b'

async function localModel(page: Page) {
  const cors = {
    'access-control-allow-origin': '*',
    'access-control-allow-headers': '*',
    'access-control-allow-methods': 'GET, POST, OPTIONS',
  }
  const chunk = (delta: object, finish: string | null = null) =>
    `data: ${JSON.stringify({
      id: 'x',
      object: 'chat.completion.chunk',
      created: 0,
      model,
      choices: [{ index: 0, delta, finish_reason: finish }],
    })}\n\n`
  const reading = JSON.stringify({
    summary: 'Mara looks for the missing boat.',
    scenes: [{ n: 1, tension: 5, turn: 'she finds the cut page' }],
    setups: [],
    payoffs: [],
    questions: ['Who cut the page?'],
    doubts: [],
    characters: [{ name: 'Mara', beat: 'Starts to doubt Teodor.' }],
    engagement: 6,
    stop: null,
    comments: [],
    readers: [
      { id: 'emotional', engagement: 7, goOn: 'yes', stop: null, signals: ['loved'], comments: [] },
    ],
  })
  const letter = JSON.stringify({
    premise: 'A harbour pilot looks for her brother, and the book sells it from the first page.',
    structure: 'The turns land where they should.',
    pacing: 'The middle chapters slow down.',
    arcs: 'Mara changes; Teodor does not yet.',
    setups: 'Most promises are kept.',
    holes: 'None found.',
    stops: 'Readers keep going.',
    priorities: [{ text: 'Give the middle chapters a stake.', scenes: [1] }],
    unpaid: [],
    plotHoles: [],
    structureNotes: [],
  })
  const asked: string[] = []
  await page.route(/127\.0\.0\.1:(8737|1234)\//, (r) => r.abort())
  await page.route('http://127.0.0.1:11434/v1/**', (r) => {
    const req = r.request()
    if (req.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: cors })
    if (req.url().endsWith('/models'))
      return r.fulfill({ headers: cors, json: { object: 'list', data: [{ id: model }] } })
    const body = req.postData() ?? ''
    const kind = /reading one chapter of a manuscript/.test(body)
      ? 'chapter'
      : /writing the editorial letter/.test(body)
        ? 'letter'
        : /help a writer revise, one scene at a time/.test(body)
          ? 'pass'
          : 'other'
    asked.push(kind)
    // The first chapter's readers stop on its first sentence, quoted from the text sent.
    const sent = JSON.stringify(JSON.parse(body))
    const first = /### Scene 1: [^\\]*\\n\\n([^.\\"]+\.)/.exec(sent)?.[1]
    const chapter =
      kind === 'chapter' && first && asked.filter((k) => k === 'chapter').length === 1
        ? JSON.stringify({
            ...JSON.parse(reading),
            stop: { quote: first, why: 'Nothing is at stake yet.' },
          })
        : reading
    const pass = JSON.stringify({
      checks: [{ n: 1, verdict: 'not-yet', quote: '', why: 'No goal is stated.' }],
    })
    const text =
      kind === 'chapter' ? chapter : kind === 'letter' ? letter : kind === 'pass' ? pass : ''
    return r.fulfill({
      status: 200,
      headers: { ...cors, 'content-type': 'text/event-stream' },
      body: `${text ? chunk({ content: text }) : ''}${chunk({}, 'stop')}data: [DONE]\n\n`,
    })
  })
  await page.addInitScript((model) => {
    if (localStorage.getItem('shiro.ai')) return
    const lead = { route: 'local', provider: 'ollama', modelId: model }
    localStorage.setItem(
      'shiro.ai',
      JSON.stringify({
        setups: [
          { id: 'balanced', kind: 'balanced', chains: {}, leads: { write: lead, ask: lead } },
        ],
        mode: 'manual',
      }),
    )
  }, model)
  return asked
}

test('reads the book, writes the letter, and makes tasks of what it found', async ({ page }) => {
  const asked = await localModel(page)
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await page.getByTestId('scene-page-toggle').click()
  await wholeProject(page)
  await openPart(page, 'pass')
  await page.getByTestId('report-card').getByTestId('report-read').click()

  // Before anything runs: what it reads, who reads along, and what it costs (nothing, on this
  // computer).
  const dialog = page.getByTestId('report-start')
  await expect(dialog.getByTestId('report-estimate')).toContainText('On this computer')
  await expect(dialog.getByTestId('report-estimate')).toContainText(/Reading \d+ chapters/)
  await dialog.getByTestId('report-reader-emotional').click()
  await expect(dialog.getByTestId('report-reader-emotional')).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  expect(asked).toEqual([])
  await dialog.getByTestId('report-go').click()

  const sheet = page.getByTestId('report-sheet')
  await expect(sheet.getByTestId('report-tab-letter')).toBeVisible({ timeout: 20_000 })
  await expect(sheet).toContainText('A harbour pilot looks for her brother')
  await expect(sheet).toContainText('Give the middle chapters a stake.')
  expect(asked.filter((k) => k === 'letter')).toHaveLength(1)
  const chapters = asked.filter((k) => k === 'chapter').length
  expect(chapters).toBeGreaterThan(1)

  await sheet.getByTestId('report-tab-pacing').click()
  await expect(sheet.locator('tbody tr')).toHaveCount(chapters)
  await sheet.getByTestId('report-tab-readers').click()
  await expect(sheet).toContainText('goes on')

  await sheet.getByTestId('report-tab-tasks').click()
  await sheet.getByTestId('report-add-tasks').click()
  await expect(sheet.getByTestId('report-tasks')).toContainText('Added 1 task.')
  // Made once: the priority is gone from the list.
  await expect(sheet.getByTestId('report-tasks')).toContainText('Every finding is a task already.')
  await page.keyboard.press('Escape')
  await page.getByTestId('worklist-tab').click()
  await expect(page.getByTestId('pass-panel')).toContainText('Give the middle chapters a stake.')
  await expect(page.getByTestId('pass-panel')).toContainText('Manuscript report')

  // A second run reads nothing again: every chapter keeps its reading.
  await page.getByTestId('pass-panel').getByRole('tab', { name: 'Pass' }).click()
  await page.getByTestId('report-card').getByTestId('report-read').click()
  await expect(page.getByTestId('report-start').getByTestId('report-reused')).toContainText(
    'have not changed since the last report',
  )
})

test('plans the passes the report calls for, and Shiro answers a pass’s checks', async ({
  page,
}) => {
  await localModel(page)
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await page.getByTestId('scene-page-toggle').click()
  await wholeProject(page)
  await openPart(page, 'pass')
  await page.getByTestId('report-card').getByTestId('report-read').click()
  await page.getByTestId('report-start').getByTestId('report-go').click()
  const sheet = page.getByTestId('report-sheet')
  await expect(sheet.getByTestId('report-tab-letter')).toBeVisible({ timeout: 20_000 })

  // Readers stop in the first chapter: the scene pass is the one to run, on that scene only.
  await sheet.getByTestId('report-tab-findings').click()
  await expect(sheet.getByTestId('report-finding-stop')).toContainText('Nothing is at stake yet.')
  await sheet.getByTestId('report-tab-passes').click()
  const plan = sheet.getByTestId('report-plan')
  await expect(plan.getByTestId('report-plan-scene')).toContainText('1 scene')
  await plan.getByTestId('report-plan-add-scene').click()
  await expect(plan).toContainText('Added, with its tasks.')
  await plan.getByTestId('report-plan-start-scene').click()

  // The pass runs on that scene; Shiro answers its checks when asked, and ticks nothing.
  await expect(page.getByTestId('pass-underway')).toContainText('0 of 1 scenes done')
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  const ask = page.getByTestId('scene-pass').getByTestId('pass-ask-shiro')
  await expect(ask).toBeVisible()
  await ask.click()
  await expect(page.getByTestId('scene-pass').getByTestId('verdict-0')).toHaveText('Not yet')
  await expect(page.getByTestId('scene-pass')).toContainText('No goal is stated.')
  await expect(page.getByTestId('scene-pass').getByRole('checkbox').first()).not.toBeChecked()
})
