import { expect, test, type Page } from '@playwright/test'

// Following an outside agent across the book (thread "Follow agents across the book", picks 1A
// 2A 3B 4A 5A without Undo 6A 7B): its pill names the page it reads, a Notebook page included,
// with that page's mark on the sidebar row; a click pins a card with where it is, where it went
// lately, Go and Follow; details it changed wash in its colour with its face by the name, whose
// card says what was there before; the line under the title opens the drawer on them.

function seed(page: Page, locale: string, theme: string) {
  return page.addInitScript(
    ([locale, theme]) => {
      if (sessionStorage.getItem('seeded')) return
      localStorage.clear()
      localStorage.setItem(
        'shiro.ui',
        JSON.stringify({ locale, theme, editor: { view: 'scene', viewChosen: true } }),
      )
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

let id = 0
function call(page: Page, token: string, name: string, args: object) {
  const body = { jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } }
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

for (const [locale, theme] of [
  ['en', 'paper'],
  ['fr', 'ink'],
] as const) {
  test(`${locale} ${theme}: follow Claude across the book`, async ({ page }) => {
    test.setTimeout(120_000)
    await page.route(/127\.0\.0\.1:(8737|11434|1234)\//, (r) => r.abort())
    await seed(page, locale, theme)
    const token = await connectClaude(page)
    const dir = `test-results/agent-follow/${locale}-${theme}`

    // A Notebook page to read: the first in the sidebar.
    await page.goto('/#/p/sample/world')
    const row = page.locator('a.nav-row[data-entry]').first()
    await expect(row).toBeVisible()
    const entry = ((await row.textContent()) ?? '').trim()

    await page.goto('/#/p/sample/write?scene=SAMPLE0101')
    await expect(page.locator('.scene-editor .ProseMirror').first()).not.toBeEmpty()
    expect((await call(page, token, 'read', { what: 'scene', id: 'SAMPLE0102' })).status).toBe(200)
    expect((await call(page, token, 'read', { what: 'entry', id: entry })).status).toBe(200)

    // 2A: the pill names the page.
    const pill = page.getByTestId('presence-agent').first()
    await expect(pill).toContainText(entry)
    await page.waitForTimeout(300)
    await page.screenshot({ path: `${dir}-1-pill.png` })

    // 1A: a click pins the card: where it is, where it went, Go and Follow.
    await pill.click()
    const card = page.getByTestId('presence-agent-card')
    await expect(card.getByTestId('presence-agent-go')).toBeVisible()
    await expect(card.getByTestId('presence-agent-follow')).toBeVisible()
    await page.mouse.move(700, 600)
    await page.waitForTimeout(500)
    await expect(card).toBeVisible()
    await page.screenshot({ path: `${dir}-2-card.png` })

    // Go: the Notebook page opens, Claude's face on its row (3B).
    await card.getByTestId('presence-agent-go').click()
    await expect(page.locator(`a.nav-row[data-entry] [data-testid="outline-agent"]`)).toBeVisible()
    await page.waitForTimeout(300)
    await page.screenshot({ path: `${dir}-3-notebook.png` })

    // 5A + 6A: Claude changes a scene's beats and description; the line under the title says so.
    await page.goto('/#/p/sample/write?scene=SAMPLE0102')
    await expect(page.locator('.scene-editor .ProseMirror').first()).not.toBeEmpty()
    const beats =
      locale === 'fr'
        ? ['Elle trouve la lettre ouverte', 'Le vent change de côté', 'Elle part avant l’aube']
        : ['She finds the letter opened', 'The wind turns', 'She leaves before dawn']
    const res = await call(page, token, 'structure', {
      action: 'set',
      scene: 'SAMPLE0101',
      fields: {
        beats,
        synopsis:
          locale === 'fr'
            ? 'Mara comprend que quelqu’un a lu la lettre.'
            : 'Mara learns someone has read the letter.',
      },
    })
    expect(res.status).toBe(200)
    await page.goto('/#/p/sample/write?scene=SAMPLE0101')
    const strip = page.getByTestId('agent-news')
    await expect(strip.getByTestId('agent-news-show')).toBeVisible()
    await page.screenshot({ path: `${dir}-4-strip.png` })

    // Show: the drawer opens on the beats, each new one washed, Claude's face by the title.
    await strip.getByTestId('agent-news-show').click()
    const beatsCard = page.getByTestId('beats-card')
    await expect(beatsCard.getByTestId('agent-field-mark')).toBeVisible()
    await expect(beatsCard.locator('.beat.arrived')).toHaveCount(3)
    await page.waitForTimeout(900)
    await beatsCard.getByTestId('agent-field-mark').hover()
    const fieldCard = page.getByTestId('agent-field-card')
    await expect(fieldCard).toContainText('Claude')
    await page.waitForTimeout(300)
    await page.screenshot({ path: `${dir}-5-beats.png` })
  })
}

// Follow holds through an agent's quiet stretches (the model thinks, or writes a long edit, for
// minutes between two calls) and turns a chapter's pages with it. It let go after a minute without
// a call, and the window stayed on the last page while the agent went on through the book.
test('following Claude holds while it is quiet, and turns a chapter’s pages', async ({ page }) => {
  test.setTimeout(120_000)
  await page.route(/127\.0\.0\.1:(8737|11434|1234)\//, (r) => r.abort())
  await seed(page, 'en', 'paper')
  await page.clock.install()
  const token = await connectClaude(page)
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await expect(page.locator('.scene-editor .ProseMirror').first()).not.toBeEmpty()

  expect((await call(page, token, 'read', { what: 'scene', id: 'SAMPLE0102' })).status).toBe(200)
  await page.getByTestId('presence-agent').first().click()
  await page.getByTestId('presence-agent-follow').click()
  await expect(page).toHaveURL(/scene=SAMPLE0102/)
  const following = page.getByTestId('follow-pill')
  await expect(following).toBeVisible()

  // A chapter read a page at a time: its first scene, then the scene the next page starts at.
  await call(page, token, 'read', { what: 'chapter', id: '2' })
  await expect(page).toHaveURL(/scene=SAMPLE0201/)
  await call(page, token, 'read', { what: 'chapter', id: '2', from: 3 })
  await expect(page).toHaveURL(/scene=SAMPLE0203/)

  // Four minutes without a call (an agent quiet after reading is still working for three): it
  // has left the header, and is still followed.
  await page.clock.fastForward(240_000)
  await expect(page.getByTestId('presence-agent')).toHaveCount(0)
  await expect(following).toBeVisible()
  await call(page, token, 'read', { what: 'scene', id: 'SAMPLE0301' })
  await expect(page).toHaveURL(/scene=SAMPLE0301/)
  await page.screenshot({ path: 'test-results/agent-follow/quiet.png' })

  // The writer's own move ends it, as for a co-author followed.
  await page.locator('.scene-editor .ProseMirror').first().click()
  await expect(following).toHaveCount(0)
  await call(page, token, 'read', { what: 'scene', id: 'SAMPLE0101' })
  await page.clock.runFor(1000)
  await expect(page).toHaveURL(/scene=SAMPLE0301/)

  // A long silence lets go on its own.
  await page.getByTestId('presence-agent').first().click()
  await page.getByTestId('presence-agent-follow').click()
  await expect(following).toBeVisible()
  await page.clock.fastForward(240_000)
  await expect(page.getByTestId('presence-agent')).toHaveCount(0)
  await expect(following).toBeVisible()
  await page.clock.fastForward(16 * 60_000)
  await expect(following).toHaveCount(0)
})
