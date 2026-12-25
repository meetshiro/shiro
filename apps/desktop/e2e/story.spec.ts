import { expect, test, type Page, type Route } from '@playwright/test'
import { boardView, showField } from './board'
import { pickOption } from './select'

// Story analysis, phase 3 (docs/analysis section 26): facts that change from a scene, Shiro's
// context as of the scene it writes in, "Filled by Shiro" fields on the Ratings chart, the
// Appearances heatmap, today's continuity dismissals in World › Checks, and fields defined for
// the whole series. A model server on this computer stands in for the local model.

const MODEL = 'gemma-4-26b-a4b'
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
}
const HARBOUR = 'Manuscript/03 Chapter 3/01 The Harbour.md'
const QUOTE = 'Mara reached the harbour as the storm broke.'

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

const textOf = (b: Body) =>
  b.messages
    .map((m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content)))
    .join('\n')

/** Each analyzer's part of a scene reading: the tension Shiro reads is 7. */
function reading(b: Body): string {
  const parts = Object.keys(b.response_format?.json_schema?.schema?.properties ?? {})
  // The tension analyzer reads on its own: its schema is the field itself.
  if (parts.length === 1 && parts[0] === 'tension')
    return JSON.stringify({ tension: [{ value: 7, quote: QUOTE }] })
  const out: Record<string, object> = {}
  for (const p of parts)
    out[p] =
      p === 'synopsis'
        ? { synopsis: [{ value: 'Mara reaches the harbour.', quote: QUOTE }] }
        : p.startsWith('rate')
          ? { tension: [{ value: 7, quote: QUOTE }] }
          : { pov: [], cast: [], mentioned: [], location: [], story_time: [] }
  return JSON.stringify(out)
}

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
    const structured = !!body.response_format?.json_schema
    return r.fulfill({
      status: 200,
      headers: { ...CORS, 'content-type': 'text/event-stream' },
      body: sse(
        structured
          ? reading(body)
          : 'She folded the letter smaller and kept walking toward the jetty in the cold.',
      ),
    })
  })
}

function seed(page: Page, ai = true) {
  return page.addInitScript((ai) => {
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
      if (ai)
        localStorage.setItem(
          'shiro.ai',
          JSON.stringify({
            setups: [
              {
                id: 'balanced',
                kind: 'balanced',
                chains: {},
                leads: {
                  write: { route: 'local', provider: 'ollama', modelId: 'gemma-4-26b-a4b' },
                  ask: { route: 'local', provider: 'ollama', modelId: 'gemma-4-26b-a4b' },
                },
              },
            ],
            mode: 'manual',
          }),
        )
      sessionStorage.setItem('seeded', '1')
    }
  }, ai)
}

/** Moves within the app, as a link would, so the in-memory projects stay as they are. */
const go = (page: Page, hash: string) =>
  page.evaluate((h) => {
    location.hash = h
  }, hash)

/** Another app changes a file of a project. */
const outside = (
  page: Page,
  path: string,
  change: string | ((old: string) => string),
  id = 'sample',
) =>
  page.evaluate(
    ([id, path, fn, whole]) =>
      (
        window as unknown as {
          __shiroOutside: (
            id: string,
            p: string,
            t: string | ((old: string) => string),
          ) => Promise<void>
        }
      ).__shiroOutside(
        id,
        path,
        whole ? fn : (new Function('old', `return (${fn})(old)`) as (o: string) => string),
      ),
    [
      id,
      path,
      typeof change === 'string' ? change : change.toString(),
      typeof change === 'string',
    ] as const,
  )

const text = (page: Page) => page.getByRole('textbox', { name: /^Text of/ })
const sent = (b: Body) => JSON.stringify(b.messages)
const writes = (calls: Body[]) => calls.filter((b) => sent(b).includes('The text before the caret'))
const entry = (page: Page, name: string) => page.getByRole('article', { name, exact: true })

async function writeIn(page: Page, calls: Body[], scene: string) {
  await go(page, `#/p/sample/write?scene=${scene}`)
  await text(page).click()
  await page.keyboard.press('ControlOrMeta+End')
  const before = writes(calls).length
  await page.keyboard.press('ControlOrMeta+j')
  await page.getByRole('dialog', { name: 'Write with Shiro' }).getByRole('textbox').press('Enter')
  await expect.poll(() => writes(calls).length).toBeGreaterThan(before)
  await page.keyboard.press('Escape')
  return sent(writes(calls).at(-1)!)
}

test('Mara’s allegiance changes from a scene in book 2; Write in an earlier scene gets the old one', async ({
  page,
}) => {
  await seed(page)
  const calls: Body[] = []
  await mockModel(page, calls)
  await page.goto('/#/p/sample/world?entry=SAMPLEW001')
  const mara = entry(page, 'Mara Vey')
  await mara.getByRole('button', { name: 'Options for Mara Vey' }).click()
  await page.getByRole('menuitem', { name: 'Add a field' }).click()
  const dialog = page.getByRole('dialog', { name: 'Add a field' })
  await dialog.getByRole('textbox').fill('Allegiance')
  await dialog.getByRole('button', { name: 'Save' }).click()
  const allegiance = mara.getByRole('textbox', { name: 'Allegiance' })
  await allegiance.fill('House Vey')
  await allegiance.blur()

  // Changes from a scene: from The Harbour on, she is the Crown's.
  const row = mara.locator('[data-field="allegiance"]')
  await row.hover()
  await row.getByRole('button', { name: 'Options for Allegiance' }).click()
  await page.getByRole('menuitem', { name: 'Changes from a scene…' }).click()
  await pickOption(row.getByRole('combobox', { name: 'From the scene' }), 'The Harbour')
  await row.getByRole('textbox', { name: 'New value of Allegiance' }).fill('The Crown')
  await row.getByRole('button', { name: 'Save the change' }).click()
  await expect(row).toContainText('from The Harbour')
  await expect(allegiance).toHaveValue('The Crown')

  // Through the book lists the change under its scene; nothing about time sits above the fields.
  // Saving reads the page at the change's scene; a line above the fields says so, with the way back.
  await expect(mara.getByTestId('entry-asof')).toContainText('The Harbour')
  await mara.getByRole('button', { name: 'Back to the end of the book' }).click()
  const timeline = mara.getByTestId('entry-timeline')
  await expect(mara.getByTestId('entry-asof')).toHaveCount(0)
  await expect(
    timeline.getByTestId('in-the-story').filter({ hasText: 'Allegiance' }),
  ).toContainText('The Crown')
  await expect(
    timeline.getByRole('button', { name: 'The Harbour', exact: true, pressed: false }),
  ).toBeVisible()

  // As of an earlier scene (the ruler), the page shows the old value, with a dot for the change
  // to come and a line above the fields with the way back.
  await timeline.getByRole('radio', { name: 'Ruler' }).click()
  await timeline.getByRole('slider', { name: 'As of' }).fill('0')
  await expect(allegiance).toHaveValue('House Vey')
  await expect(row.getByRole('button', { name: 'Allegiance changes later' })).toBeVisible()
  await expect(mara.getByTestId('entry-asof')).toBeVisible()
  // Picking the change's scene in the list reads the page there.
  await timeline.getByRole('radio', { name: 'List' }).click()
  await timeline.getByRole('button', { name: 'The Harbour', exact: true }).click()
  await expect(allegiance).toHaveValue('The Crown')
  await mara.getByRole('button', { name: 'Back to the end of the book' }).click()
  await expect(mara.getByTestId('entry-asof')).toHaveCount(0)

  // Write in an earlier scene of book 2 gets the old allegiance; after The Harbour, the new one.
  const early = await writeIn(page, calls, 'SAMPLE0101')
  expect(early).toContain('allegiance: House Vey')
  expect(early).not.toContain('The Crown')
  const late = await writeIn(page, calls, 'SAMPLE0302')
  expect(late).toContain('allegiance: The Crown')
})

test('a tension field filled by Shiro draws on the Ratings chart, as the scene holds it', async ({
  page,
}) => {
  test.setTimeout(120_000)
  await seed(page)
  const calls: Body[] = []
  await mockModel(page, calls)
  await page.goto('/#/p/sample/board')
  await page.locator('[data-filter="menu"]').click()
  await page.locator('[data-filter="fields"]').click()
  await page.getByTestId('field-filter').getByRole('button', { name: 'Edit fields' }).click()
  const dialog = page.getByTestId('edit-fields')
  await dialog.getByRole('button', { name: 'New field' }).click()
  await dialog.getByRole('textbox', { name: 'New field' }).fill('Tension')
  await pickOption(dialog.getByRole('combobox', { name: 'Type' }), 'rating')
  await dialog.getByRole('button', { name: 'Add field' }).click()
  const field = dialog.locator('[data-field-settings="tension"]')
  await field.getByRole('button', { name: 'Have Shiro fill Tension' }).click()
  await field
    .getByRole('textbox', { name: 'What should Shiro answer for Tension in each scene?' })
    .fill('How tense is the scene for its POV character?')
  await field.getByRole('button', { name: 'Fill it' }).click()
  await expect(field).toContainText('Filled by Shiro as each scene settles')
  await dialog.getByRole('button', { name: 'Done' }).click()

  // The Harbour changes in another app; once it settles, Shiro reads its tension.
  await outside(page, HARBOUR, (old) => old.replace(/\n$/, '\n\nThe gulls had gone inland.\n'))
  await expect
    .poll(
      () =>
        calls.filter((c) => textOf(c).includes('How tense is the scene for its POV character?'))
          .length,
      { timeout: 60_000 },
    )
    .toBeGreaterThan(0)

  await boardView(page, 'Charts')
  const chart = page.getByTestId('chart')
  await expect(chart).toHaveAttribute('data-view', 'ratings')
  // The value is in the scene's front matter, whoever filled it in: the Board draws it like any
  // other. Nothing is drawn hollow: what Shiro read and the writer has not kept stays off the Board.
  const point = chart.getByRole('button', { name: 'Tension 7, The Harbour' })
  await expect(point).toBeVisible()
  await page.getByRole('button', { name: 'Table' }).click()
  await expect(
    page.getByTestId('chart-table').getByRole('row', { name: /The Harbour/ }),
  ).toContainText('7')
})

test('a chart draws in the chart colours, in both themes', async ({ page }) => {
  await seed(page, false)
  await page.goto('/#/p/sample/board')
  await page.getByTestId('cards-menu').click()
  await page.getByTestId('add-story-fields').click()
  await page.keyboard.press('Escape')
  // Each change is written out: the function runs in the page, without this file's variables.
  await outside(page, 'Manuscript/01 Chapter 1/01 Salt Flats.md', (old) =>
    old.replace(/^type: scene\n/m, 'type: scene\ntension: 6\n'),
  )
  await outside(page, 'Manuscript/01 Chapter 1/02 The Ferry.md', (old) =>
    old.replace(/^type: scene\n/m, 'type: scene\ntension: 3\n'),
  )
  await outside(page, HARBOUR, (old) => old.replace(/^type: scene\n/m, 'type: scene\ntension: 8\n'))
  await boardView(page, 'Charts')
  const chart = page.getByTestId('chart')
  await expect(chart).toHaveAttribute('data-view', 'ratings')
  await expect(chart.getByRole('button', { name: 'Tension 8, The Harbour' })).toBeVisible()

  // The colours a chart draws with are tokens. Once they were named in the charts and defined
  // nowhere: the tension line had no stroke at all, and every bar and point was black.
  const token = (n: number) =>
    page.evaluate((n) => {
      const probe = document.body.appendChild(document.createElement('i'))
      probe.style.color = `var(--chart-${n})`
      const colour = getComputedStyle(probe).color
      probe.remove()
      return colour
    }, n)
  const painted = (selector: string, property: 'stroke' | 'fill' | 'backgroundColor') =>
    chart
      .locator(selector)
      .evaluateAll(
        (all, property) => [...new Set(all.map((el) => getComputedStyle(el)[property]))],
        property,
      )
  for (const theme of ['paper', 'ink']) {
    await page.evaluate((theme) => (document.documentElement.dataset.theme = theme), theme)
    const colours = [await token(1), await token(2), await token(3)]
    expect(new Set(colours).size).toBe(3)
    await pickOption(page.getByRole('combobox', { name: 'View' }), 'Ratings')
    expect(await painted('path.line', 'stroke')).toEqual([colours[0]])
    expect(await painted('circle.dot', 'fill')).toEqual([colours[0]])
    // One colour for each point of view, the same in the bars and in the legend beside them.
    await pickOption(page.getByRole('combobox', { name: 'View' }), 'POV share')
    await expect(chart).not.toHaveAttribute('data-view', 'ratings')
    const bars = await painted('rect.mark', 'fill')
    expect(bars.length).toBeGreaterThan(1)
    for (const bar of bars) expect(colours).toContain(bar)
  }
})

test('the Appearances heatmap outlines Oren’s absence', async ({ page }) => {
  await seed(page, false)
  await page.goto('/#/p/sample/board')
  // Oren is on stage in the first chapter and the last, and nowhere between.
  for (const path of [
    'Manuscript/01 Chapter 1/01 Salt Flats.md',
    'Manuscript/04 Chapter 4/01 The Wreck.md',
  ])
    await outside(page, path, (old) =>
      old.replace(/^type: scene\n/m, 'type: scene\ncast: ["[[Oren]]"]\n'),
    )
  await boardView(page, 'Charts')
  await pickOption(page.getByRole('combobox', { name: 'View' }), 'Appearances by chapter')
  await expect(page.getByTestId('chart')).toHaveAttribute('data-view', 'appearances')
  await expect(page.getByTestId('absence')).toHaveCount(1)
  await expect(page.getByTestId('absent')).toHaveText('Oren is absent for 2 chapters')
})

test('World › Checks: a dismissal from continuity.json still holds', async ({ page }) => {
  await seed(page, false)
  await page.goto('/#/p/sample/world?view=continuity')
  await expect(page.getByRole('heading', { name: 'Checks', level: 1 })).toBeVisible()
  const findings = page.getByTestId('continuity-finding')
  const clash = findings.filter({ hasText: 'in Open water and in Cabin at Day 2, night.' })
  await expect(clash).toHaveCount(1)
  const id = await clash.getAttribute('data-finding')
  // A project from before phase 3: the writer had dismissed it in the Continuity view.
  await outside(page, '.shiro/continuity.json', JSON.stringify({ dismissed: [id], found: [] }))
  await expect(clash).toHaveCount(0)
  await page.getByRole('button', { name: 'Dismissed (1)' }).click()
  await page.getByRole('button', { name: 'Restore' }).click()
  await expect(clash).toHaveCount(1)
  // Each check can be turned off, and its severity changed, in this project.
  const group = page.locator('[data-check="one-place"]')
  await pickOption(
    group.getByRole('combobox', { name: 'Severity of One place at a time' }),
    'Warning',
  )
  await expect(clash).toHaveClass(/warning/)
  const on = group.getByRole('checkbox', { name: 'Run One place at a time in this project' })
  await group.locator('label.on-off').click()
  await expect(on).not.toBeChecked()
  await expect(clash).toHaveCount(0)
})

test('a tension field made in book 1 of the series shows on book 2’s cards', async ({ page }) => {
  await seed(page, false)
  await page.goto('/#/p/drowned-bell/board')
  await page.locator('[data-filter="menu"]').click()
  await page.locator('[data-filter="fields"]').click()
  await page.getByTestId('field-filter').getByRole('button', { name: 'Edit fields' }).click()
  const dialog = page.getByTestId('edit-fields')
  await dialog.getByRole('button', { name: 'New field' }).click()
  await dialog.getByRole('textbox', { name: 'New field' }).fill('Tension')
  await pickOption(dialog.getByRole('combobox', { name: 'Type' }), 'rating')
  await dialog.getByRole('button', { name: 'Add field' }).click()
  await expect(dialog.locator('[data-field-settings="tension"]')).toContainText('This book only')
  await dialog.getByRole('button', { name: 'Done' }).click()

  await go(page, '#/p/sample/board')
  await page.getByRole('radio', { name: 'List' }).click()
  await expect(page.getByRole('columnheader', { name: 'Tension' })).toBeVisible()
  await page.getByRole('button', { name: 'Edit details' }).first().click()
  const details = page.getByTestId('scene-details')
  await showField(details, 'field:tension')
  await pickOption(details.getByRole('combobox', { name: 'Tension' }), '8')
  await page.getByRole('radio', { name: 'Cards' }).click()
  // A field keyed tension shows as the card's tension meter (docs/board).
  await expect(page.getByTestId('card-tension').first()).toHaveAttribute('aria-valuenow', '8')
})
