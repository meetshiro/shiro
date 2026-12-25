import { expect, test, type Page } from '@playwright/test'

// An outside agent working in the book shows up like a co-author (thread "Show Claude's live
// edits in Shiro", picks 1A 2B 3B 4B 5A 6A 7A 8A 9B): its face in the header and on the outline
// row, its caret writing the edit in a sentence at a time, its words washed in its colour until
// read and hoverable after (what they replaced, Undo), and the list of what it changed under its
// face, with Go and Undo, as under a co-author's.

function seed(page: Page, locale: string, theme: string) {
  return page.addInitScript(
    ([locale, theme]) => {
      if (sessionStorage.getItem('seeded')) return
      localStorage.clear()
      localStorage.setItem(
        'shiro.ui',
        JSON.stringify({ locale, theme, editor: { view: 'scene', viewChosen: true } }),
      )
      // The reminder offer, made once some words are in, would stand over the page.
      localStorage.setItem('shiro.reminders', JSON.stringify({ state: { offered: true } }))
      sessionStorage.setItem('seeded', '1')
    },
    [locale, theme],
  )
}

async function connectClaude(page: Page) {
  await page.goto('/#/settings/agents')
  const card = page.getByTestId('agent-connect-card')
  const toggle = card.getByRole('switch').first()
  await expect(toggle).toBeVisible()
  if ((await toggle.getAttribute('aria-checked')) !== 'true') await toggle.click()
  const make = page.getByTestId('agent-make-key')
  if (await make.isEnabled()) await make.click()
  const field = card.getByTestId('agent-field').first()
  await field.getByRole('button').first().click()
  return /shiro_[a-z0-9]{20,}/.exec((await field.textContent()) ?? '')![0]
}

function mcp(page: Page, token: string, body: object) {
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
        body: JSON.stringify(body),
      }),
    { token, body },
  )
}

const text = (page: Page) => page.locator('.scene-editor .ProseMirror').first()

for (const [locale, theme] of [
  ['en', 'paper'],
  ['fr', 'ink'],
] as const) {
  test(`${locale} ${theme}: Claude writes in the scene like a co-author`, async ({ page }) => {
    test.setTimeout(90_000)
    await page.route(/127\.0\.0\.1:(8737|11434|1234)\//, (r) => r.abort())
    await seed(page, locale, theme)
    const token = await connectClaude(page)
    await mcp(page, token, { jsonrpc: '2.0', id: 0, method: 'tools/list', params: {} })
    await page.goto('/#/p/sample/write?scene=SAMPLE0101')
    const first = text(page).locator('p').first()
    await expect(first).not.toBeEmpty()
    const para = ((await first.textContent()) ?? '').trim()
    const anchor = para.slice(0, Math.max(12, para.indexOf('.') + 1)).trim()
    const added =
      locale === 'fr'
        ? 'Personne ne leva les yeux. Le sel, lui, l’avait déjà vue venir.'
        : 'Nobody looked up. The salt had already seen her coming.'
    const dir = `test-results/agent-live/${locale}-${theme}`
    const call = mcp(page, token, {
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: {
        name: 'edit',
        arguments: {
          action: 'insert',
          scene: 'SAMPLE0101',
          anchor,
          position: 'after',
          text: added,
        },
      },
    })
    // On its way: Claude's caret and name, its face in the header and on the outline row.
    const live = page.locator('.sw-live[data-agent="claude"]')
    await expect(live.locator('.sw-name')).toHaveText('Claude')
    await expect(page.getByTestId('presence-agent')).toBeVisible()
    await page.waitForTimeout(500)
    await page.screenshot({ path: `${dir}-1-writing.png` })
    expect((await call).status).toBe(200)
    await expect(text(page)).toContainText(added)
    // Landed: washed in Claude's colour a few seconds, then hoverable, with nothing pressed.
    await expect(page.locator('.sw-text.sw-by[data-agent="claude"]').first()).toBeVisible()
    await page.screenshot({ path: `${dir}-2-landed.png` })
    await expect(page.locator('.sw-text.sw-read').first()).toBeAttached({ timeout: 6000 })
    await page.waitForTimeout(2200)
    await page.locator('.sw-text').first().hover()
    const card = page.getByTestId('shiro-change-card')
    await expect(card).toContainText('Claude')
    await expect(card.getByTestId('shiro-change-undo')).toBeVisible()
    await page.waitForTimeout(400)
    await page.screenshot({ path: `${dir}-3-hover.png` })
    // Under its face: what it changed, with Go and Undo.
    await page.mouse.move(10, 400)
    await page.getByTestId('presence-agent').first().hover()
    const list = page.getByTestId('presence-agent-card')
    await expect(list.getByTestId('collab-change').first()).toBeVisible()
    await page.waitForTimeout(400)
    await page.screenshot({ path: `${dir}-4-list.png` })
    await list.getByTestId('collab-change-undo').first().click()
    await expect(text(page)).not.toContainText(added)
  })
}

// A whole scene written by Claude (findings B2-1, B2-2): it types in tinted, then lands as one
// mark a paragraph, so hovering a sentence says "Claude added this" for its paragraph and Undo
// takes back that paragraph alone. The marks are still there after another scene and back, and
// while the writer types.
test('en paper: a whole scene Claude wrote is hovered and undone a paragraph at a time', async ({
  page,
}) => {
  test.setTimeout(120_000)
  await page.route(/127\.0\.0\.1:(8737|11434|1234)\//, (r) => r.abort())
  await seed(page, 'en', 'paper')
  const token = await connectClaude(page)
  await mcp(page, token, { jsonrpc: '2.0', id: 0, method: 'tools/list', params: {} })
  await page.goto('/#/p/sample/write?scene=SAMPLE0303')
  await expect(text(page)).toBeVisible()
  const paras = [
    'They left the inn before the lamps were out. Joss carried the lantern low.',
    'The flats ran grey to the edge of the dark. Mara counted her steps.',
    'Behind them the tide turned. Nobody said it aloud, and nobody looked back.',
    'At the far post she stopped. The sand was still warm from the day.',
  ]
  const call = mcp(page, token, {
    jsonrpc: '2.0',
    id: 1,
    method: 'tools/call',
    params: {
      name: 'edit',
      arguments: { action: 'full', scene: 'SAMPLE0303', text: paras.join('\n\n') },
    },
  })
  // Typed in under Claude's caret, tinted as it comes: never popped in whole.
  const live = page.locator('.sw-live.sw-page[data-agent="claude"]')
  await expect(live.locator('.sw-name')).toHaveText('Claude')
  await expect(live.locator('.sw-run').first()).toBeVisible()
  const typed = ((await live.textContent()) ?? '').length
  expect(typed).toBeLessThan(paras.join(' ').length)
  expect((await call).status).toBe(200)
  for (const p of paras) await expect(text(page)).toContainText(p)
  // One mark a paragraph.
  const marks = page.locator('.sw-text.sw-by[data-agent="claude"]')
  const ids = async () =>
    new Set(await marks.evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.change)))
      .size
  await expect.poll(ids).toBe(4)
  await expect(page.locator('.sw-text.sw-read').first()).toBeAttached({ timeout: 6000 })
  await page.waitForTimeout(2000)
  // Hover a sentence of the third paragraph: its card, with Undo, for that paragraph.
  await text(page).getByText('Nobody said it aloud').hover()
  const card = page.getByTestId('shiro-change-card')
  await expect(card).toContainText('Claude added this')
  await page.screenshot({ path: 'test-results/agent-live/scene-1-hover.png' })
  await card.getByTestId('shiro-change-undo').click()
  await expect(text(page)).not.toContainText(paras[2]!)
  for (const p of [paras[0]!, paras[1]!, paras[3]!]) await expect(text(page)).toContainText(p)
  await expect.poll(ids).toBe(3)
  // Another scene, then back: the marks are where they were, hoverable.
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await expect(text(page).locator('p').first()).not.toBeEmpty()
  await expect(marks).toHaveCount(0)
  await page.goto('/#/p/sample/write?scene=SAMPLE0303')
  await expect(text(page)).toContainText(paras[3]!)
  await expect.poll(ids).toBe(3)
  // The writer types a paragraph of their own after Claude's: Claude's marks stay.
  await text(page).getByText('The sand was still warm from the day.').click()
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+ArrowDown' : 'Control+End')
  // The editor reads the caret a frame after it moved (10 to 30 ms), sooner than anyone types.
  await page.waitForTimeout(200)
  await page.keyboard.press('Enter')
  await page.keyboard.type('It was cold.')
  await expect(text(page)).toContainText('It was cold.')
  await page.waitForTimeout(300)
  await expect.poll(ids).toBe(3)
  await page.waitForTimeout(1500)
  await text(page).getByText('Mara counted her steps').hover()
  await expect(card).toContainText('Claude added this')
  await page.screenshot({ path: 'test-results/agent-live/scene-2-back.png' })
})
