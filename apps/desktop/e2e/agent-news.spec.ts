import { expect, test, type Page } from '@playwright/test'

// What an outside agent made while the writer looked elsewhere: a notice in the corner, a dot in
// the outline, the agent in the header while it works, and a strip under the scene's title until
// the writer has looked.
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

function mcp(page: Page, token: string, name: string, args: Record<string, unknown>) {
  return page.evaluate(
    ({ token, body }) =>
      (
        window as unknown as {
          __shiroLocalApi: {
            request(t: string, r: unknown): Promise<{ status: number; body: string }>
          }
        }
      ).__shiroLocalApi.request(token, {
        kind: 'mcp',
        method: 'POST',
        path: '/mcp',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json, text/event-stream',
          'mcp-protocol-version': '2025-06-18',
        },
        body,
      }),
    {
      token,
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: { name, arguments: args },
      }),
    },
  )
}

async function connect(page: Page) {
  await page.goto('/#/settings/agents')
  await expect(page.getByRole('heading', { name: 'MCP' })).toBeVisible()
  const card = page.getByTestId('agent-connect-card')
  const toggle = card.getByRole('switch', { name: 'Let agents on this computer connect' })
  if ((await toggle.getAttribute('aria-checked')) !== 'true') await toggle.click()
  const make = page.getByTestId('agent-make-key')
  if (await make.isEnabled()) await make.click()
  const field = card.getByTestId('agent-field').first()
  await field.getByRole('button', { name: 'Show the key' }).click()
  return /shiro_[a-z0-9]{20,}/.exec((await field.textContent()) ?? '')![0]
}

test('a take an agent makes is said, dotted in the outline and shown under the title', async ({
  page,
}) => {
  const token = await connect(page)
  await page.goto('/#/p/sample/write?scene=SAMPLE0102')
  await expect(page.getByRole('textbox', { name: 'Scene title' })).toHaveValue('The Ferry')

  const made = await mcp(page, token, 'alternatives', {
    action: 'create',
    scene: 'SAMPLE0301',
    name: 'Raw',
    text: 'Dawn. Salt to the knees. Mara does not look back, not once.\n\nThe horn sounds twice.',
  })
  expect(made.status).toBe(200)

  // The moment: a card under the agent's face in the header (never in the chat), a dot on the
  // scene's row.
  const card = page.getByTestId('agent-made')
  await expect(card).toContainText('Claude made an alternative')
  await expect(card).toContainText('Of The Harbour: Raw. Not in the book.')
  await expect(page.getByRole('complementary', { name: 'Shiro' })).not.toContainText('Raw')
  await expect(page.getByTestId('presence-agent')).toHaveAttribute(
    'aria-label',
    /· making an alternative of /,
  )
  const row = page.getByRole('link', { name: /^The Harbour, Chapter 3/ })
  await expect(row.getByTestId('agent-news-dot')).toBeVisible()
  await expect(
    page.getByRole('link', { name: /^The Ferry, Chapter 1/ }).getByTestId('agent-news-dot'),
  ).toHaveCount(0)

  // In the scene: the strip, with the take's first line.
  await row.click()
  const strip = page.getByTestId('agent-news')
  await expect(strip).toContainText('made an alternative: Raw')
  await expect(strip).toContainText('“Dawn. Salt to the knees. Mara does not look back, not once.”')

  // Opening the scene took the card away; closing the strip makes it seen and the dot is gone.
  await expect(card).toHaveCount(0)
  await strip.getByTestId('agent-news-close').click()
  await expect(strip).toHaveCount(0)
  await expect(row.getByTestId('agent-news-dot')).toHaveCount(0)
})

test('a scene an agent changed while the writer was elsewhere is dotted until looked at', async ({
  page,
}) => {
  const token = await connect(page)
  // On the Board, the writer does not see the text change.
  await page.goto('/#/p/sample/board')
  await expect(page.getByText('Night Crossing').first()).toBeVisible()
  const edit = await mcp(page, token, 'edit', {
    action: 'replace',
    scene: 'SAMPLE0301',
    old: 'as the storm broke',
    new: 'as the first storm broke',
  })
  expect(edit.status).toBe(200)
  await page.goto('/#/p/sample/write?scene=SAMPLE0102')
  await expect(page.getByRole('textbox', { name: 'Scene title' })).toHaveValue('The Ferry')
  const row = page.getByRole('link', { name: /^The Harbour, Chapter 3/ })
  await expect(row.getByTestId('agent-news-dot')).toBeVisible()
  await row.click()
  const strip = page.getByTestId('agent-news')
  await expect(strip).toContainText('changed this scene: +1 words')
  await expect(strip.getByTestId('agent-news-beside')).toHaveCount(0)
  // Moving on to another scene after it showed makes it seen.
  await page.waitForTimeout(1700)
  await page.getByRole('link', { name: /^The Ferry, Chapter 1/ }).click()
  await expect(row.getByTestId('agent-news-dot')).toHaveCount(0)
})

// Details an agent changes (beats, a description, a status) are seen wherever the writer is: on
// the scene's card on the Board, by the drawer's button in Write while the drawer is closed, and
// in the drawer with what each held before (thread "Show what an agent changed in a scene's
// details").
test('details an agent changes show on the Board, by the drawer’s button and in the drawer', async ({
  page,
}) => {
  test.setTimeout(90_000)
  const dir = test.info().outputPath('details')
  const token = await connect(page)
  const set = (fields: Record<string, unknown>) =>
    mcp(page, token, 'structure', { action: 'set', scene: 'SAMPLE0102', fields })

  // A first plan, which the writer reads: it is the "before" of what comes next.
  await page.goto('/#/p/sample/write?scene=SAMPLE0102')
  await expect(page.getByRole('textbox', { name: 'Scene title' })).toHaveValue('The Ferry')
  expect(
    (
      await set({
        beats: ['Mara boards the ferry', 'Rousse will not look at her', 'A storm on the horizon'],
        status: 'First draft',
      })
    ).status,
  ).toBe(200)
  const strip = page.getByTestId('agent-news')
  await expect(strip).toContainText('changed its details')
  await strip.getByTestId('agent-news-close').click()
  await expect(strip).toHaveCount(0)

  // Claude plans again while the writer writes, the drawer closed: a beat reworded, one taken
  // out, one added, the status moved on.
  expect(
    (
      await set({
        beats: [
          'Mara boards the ferry',
          'Rousse will not look at her, not even once',
          'The engine fails mid-channel',
        ],
        status: 'Revised',
      })
    ).status,
  ).toBe(200)

  // The header says details, not writing.
  await expect(page.getByTestId('presence-agent')).toHaveAttribute(
    'aria-label',
    /· changing details of The Ferry/,
  )
  // By the drawer's button: who and what, without opening anything.
  const tab = page.getByTestId('drawer-news')
  await expect(tab).toBeVisible()
  await expect(tab).toHaveAttribute('aria-label', /Claude changed its details: .*Beats/)
  await expect(tab).toContainText('Beats')
  await page.waitForTimeout(400)
  await page.screenshot({ path: `${dir}-1-tab.png` })

  // It opens the drawer where the change is. Beats: added, reworded and removed told apart.
  await tab.click()
  await expect(tab).toHaveCount(0)
  await page.getByTestId('scene-page-toggle').click()
  await expect(tab).toBeVisible()
  await tab.click()
  const details = page.locator('[data-detail="status"]')
  await expect(details.getByTestId('agent-was')).toContainText('First draft')
  await expect(details.getByTestId('agent-field-mark')).toBeVisible()
  await page.waitForTimeout(600)
  await page.screenshot({ path: `${dir}-2-status.png` })
  // Seen: the status has shown in the drawer a few seconds. Its mark, its wash and what it held
  // before go on their own, with nothing pressed and no other scene opened. The beats, in Notes
  // and not shown yet, stay news.
  await expect(details.getByTestId('agent-was')).toHaveCount(0, { timeout: 8000 })
  await expect(details.getByTestId('agent-field-mark')).toHaveCount(0)
  await expect(page.locator('.slot.by-agent')).toHaveCount(0)

  // The plan is in Notes, whose row says so.
  const notes = page.locator('[data-part="notes"]')
  await expect(notes).toContainText('Claude: Beats')
  await notes.click()
  const beats = page.getByTestId('beats-card')
  await expect(beats.getByTestId('beats-agent-summary')).toHaveText(
    'Claude: 1 new, 1 changed, 1 removed',
  )
  await expect(beats.locator('.beat[data-change="changed"]')).toHaveCount(1)
  await expect(beats.getByTestId('beat-was')).toContainText('Rousse will not look at her')
  await expect(beats.locator('.beat[data-change="added"]')).toHaveCount(1)
  await expect(beats.getByTestId('beat-gone')).toContainText('A storm on the horizon')
  await page.waitForTimeout(900)
  await page.screenshot({ path: `${dir}-3-beats.png` })
  // The beats in turn, once they have shown a little longer (there is more to read): the marks on
  // them go, and with nothing left to say the tab by the drawer's button does not come back.
  await expect(beats.getByTestId('beats-agent-summary')).toHaveCount(0, { timeout: 14_000 })
  await expect(beats.locator('.beat[data-change]')).toHaveCount(0)
  await expect(beats.getByTestId('beat-gone')).toHaveCount(0)
  await page.getByTestId('scene-page-toggle').click()
  await expect(page.getByTestId('drawer-news')).toHaveCount(0)
  await expect(page.getByTestId('agent-news')).toHaveCount(0)

  // On the Board, the writer has seen The Ferry's news: its card is as before. A scene
  // Claude changes now is washed in its colour and says who changed what.
  await page.goto('/#/p/sample/board')
  await expect(page.getByText('Night Crossing').first()).toBeVisible()
  await expect(page.locator('.card.agent-new')).toHaveCount(0)
  expect(
    (
      await mcp(page, token, 'structure', {
        action: 'set',
        scene: 'SAMPLE0301',
        fields: {
          synopsis: 'Mara lands as the storm breaks, and nobody meets her.',
          status: 'Revised',
        },
      })
    ).status,
  ).toBe(200)
  const card = page.locator('.card.agent-new')
  await expect(card).toHaveCount(1)
  await expect(card).toContainText('The Harbour')
  await expect(card.getByTestId('card-agent-news')).toContainText('Status')
  await expect(card.locator('.synopsis.arrived')).toContainText('nobody meets her')
  await card.scrollIntoViewIfNeeded()
  await page.waitForTimeout(400)
  await page.screenshot({ path: `${dir}-4-board.png` })

  // In the List, the cells it changed are washed and say what they held; its face is by the
  // title. A second scene it changes joins them, and the line above counts both.
  expect(
    (
      await mcp(page, token, 'structure', {
        action: 'set',
        scene: 'SAMPLE0201',
        fields: { status: 'Final' },
      })
    ).status,
  ).toBe(200)
  await page.getByRole('radio', { name: 'List' }).click()
  const harbour = page.locator('tr[data-scene="SAMPLE0301"]')
  await expect(harbour.getByTestId('list-agent-news')).toBeVisible()
  await expect(harbour.locator('td.by-agent[data-col="status"]')).toHaveAttribute(
    'title',
    'Claude changed this · Was First draft',
  )
  await expect(harbour.locator('td.by-agent[data-col="synopsis"]')).toBeVisible()
  await expect(page.locator('td.by-agent')).toHaveCount(3)
  const line = page.getByTestId('board-agent-news')
  await expect(line).toContainText('Claude changed 2 scenes')
  await page.waitForTimeout(300)
  await page.screenshot({ path: `${dir}-4b-list.png` })
  await page.getByRole('radio', { name: 'Cards' }).click()
  await expect(page.locator('.card.agent-new')).toHaveCount(2)

  // Picking the card opens its drawer, with what the status was before.
  await card.filter({ hasText: 'The Harbour' }).click()
  await page.getByRole('button', { name: 'Back to The Harbour' }).click()
  await expect(page.locator('[data-detail="status"]').getByTestId('agent-was')).toContainText(
    'First draft',
  )
  await page.waitForTimeout(500)
  await page.screenshot({ path: `${dir}-5-board-drawer.png` })

  // Moving on after the drawer showed them makes them seen: the card is as before.
  await page.waitForTimeout(1200)
  await page.getByTestId('scene-page-toggle').click()
  await expect(page.locator('.card.agent-new')).toHaveCount(1)

  // The rest at once: "Mark as seen" above the Board.
  await line.getByTestId('board-agent-seen').click()
  await expect(page.locator('.card.agent-new')).toHaveCount(0)
  await expect(line).toHaveCount(0)
})

// What an agent changes in a World page is dotted on its row and shown on the page, each field in
// the agent's colour with what it held before, until the writer has seen it (the World half of
// "Update the World and the outline with what changed in this scene").
test('a World page an agent changed is dotted, and its fields say what they held', async ({
  page,
}) => {
  const token = await connect(page)
  await page.goto('/#/p/sample/world?entry=SAMPLEW003')
  await expect(page.getByTestId('entry-name')).toHaveValue('Rousse')

  const r = await mcp(page, token, 'entries', {
    action: 'update',
    name: 'Joss Tamberlane',
    fields: { age: 32, appearance: 'Broad, unhurried, a new scar over one eye.' },
    notes: 'Gave the letter back at last.',
    notes_mode: 'replace',
  })
  expect(r.status).toBe(200)

  const row = page.locator('.nav-row[data-entry="SAMPLEW002"]')
  await expect(row.getByTestId('entry-news-dot')).toBeVisible()
  await expect(
    page.locator('.nav-row[data-entry="SAMPLEW003"]').getByTestId('entry-news-dot'),
  ).toHaveCount(0)

  await row.click()
  await expect(page.getByTestId('entry-name')).toHaveValue('Joss Tamberlane')
  const news = page.getByTestId('entry-agent-news')
  await expect(news).toContainText(/Claude changed Age, Appearance,? and Text/)
  const age = page.locator('.row[data-field="age"]')
  await expect(age).toHaveClass(/by-agent/)
  await expect(age.getByTestId('entry-agent-was')).toContainText('Was 31')
  await expect(age.getByTestId('agent-field-mark')).toBeVisible()
  await expect(page.getByTestId('entry-agent-notes')).toContainText('Claude changed the text')

  // Closing it makes the page seen: the line, the washes and the row's dot go.
  await news.getByTestId('entry-agent-news-close').click()
  await expect(news).toHaveCount(0)
  await expect(age).not.toHaveClass(/by-agent/)
  await expect(row.getByTestId('entry-news-dot')).toHaveCount(0)
})

// An agent's alternative is read beside and compared with the strip still there, and put in the
// book from the pane itself.
test('Read beside and Compare keep the strip, and Use in book is in the pane', async ({ page }) => {
  const token = await connect(page)
  await page.goto('/#/p/sample/write?scene=SAMPLE0102')
  await expect(page.getByRole('textbox', { name: 'Scene title' })).toHaveValue('The Ferry')
  const made = await mcp(page, token, 'alternatives', {
    action: 'create',
    scene: 'SAMPLE0102',
    name: 'Colder',
    text: 'The ferry left. Nobody waved.',
  })
  expect(made.status).toBe(200)

  const strip = page.getByTestId('agent-news')
  await expect(strip).toContainText('made an alternative: Colder')
  // The strip says it: no card over the header for the scene open.
  await expect(page.getByTestId('agent-made')).toHaveCount(0)
  await strip.getByTestId('agent-news-beside').click()
  const pane = page.getByTestId('beside-pane')
  await expect(pane).toContainText('Nobody waved.')
  await expect(strip).toBeVisible()
  await strip.getByTestId('agent-news-compare').click()
  await expect(pane.getByTestId('beside-compare')).toHaveAttribute('aria-pressed', 'true')
  await expect(strip).toBeVisible()

  await pane.getByTestId('beside-use').click()
  await expect(pane).toHaveCount(0)
  await expect(strip).toHaveCount(0)
  await expect(page.locator('.ProseMirror').first()).toContainText('Nobody waved.')
})
