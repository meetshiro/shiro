import { expect, test, type Page } from '@playwright/test'
import { PHONE, seedTouch } from './touch'

// What waits for the writer, one card at a time on a phone: a swipe (or its button) keeps or turns
// down, and the last choice can be undone until the next one.
test.use(PHONE)

interface Win {
  __shiroFs(id: string): Promise<{
    list(dir: string): Promise<{ name: string; kind: string }[]>
    read(path: string): Promise<string>
  }>
  __shiroOutside(id: string, path: string, text: string | ((old: string) => string)): Promise<void>
}

/** The scene's file, found by its id. */
const pathOf = (page: Page, id: string) =>
  page.evaluate(async (id) => {
    const fs = await (window as unknown as Win).__shiroFs('sample')
    const look = async (dir: string): Promise<string | null> => {
      for (const f of await fs.list(dir)) {
        const p = `${dir}/${f.name}`
        if (f.kind === 'dir') {
          const found = await look(p)
          if (found) return found
        } else if (f.name.endsWith('.md') && (await fs.read(p)).includes(id)) return p
      }
      return null
    }
    return look('Manuscript')
  }, id)
const fileOf = (page: Page, path: string) =>
  page.evaluate(async (p) => (await (window as unknown as Win).__shiroFs('sample')).read(p), path)

async function seed(page: Page) {
  await seedTouch(page)
  // From Home: the book's comments are read as it opens.
  await page.goto('/#/')
  await expect(page.getByRole('button', { name: 'Continue writing' })).toBeVisible()
  const path = (await pathOf(page, 'SAMPLE0101'))!
  await page.evaluate(async (p) => {
    const w = window as unknown as Win
    await w.__shiroOutside(
      'sample',
      p,
      (old) =>
        `${old.trimEnd()}\n\nThe tide was {~~low~>out~~}, and the gulls {++all ++}knew it.\n`,
    )
    await w.__shiroOutside(
      'sample',
      '.shiro/comments.json',
      JSON.stringify([
        {
          id: 'c1',
          doc: 'SAMPLE0101',
          quote: 'The flats ran white',
          text: 'I love this opening.',
          author: 'Noor',
          source: 'writer',
          at: '2026-12-30T10:00:00.000Z',
        },
      ]),
    )
  }, path)
  await page.evaluate(() => (location.hash = '#/p/sample/write?book=1'))
  return path
}

const card = (page: Page) => page.getByTestId('waiting-card')
async function swipe(page: Page, by: number) {
  const box = (await card(page).boundingBox())!
  const y = box.y + box.height / 2
  await page.mouse.move(box.x + box.width / 2, y)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2 + by / 2, y, { steps: 4 })
  await page.mouse.move(box.x + box.width / 2 + by, y, { steps: 4 })
  await page.mouse.up()
}

test('suggestions and comments are swiped through from the book page', async ({ page }) => {
  const path = await seed(page)
  const row = page.getByTestId('phone-book-review')
  await expect(row).toBeVisible()
  const before = Number(await row.locator('.aside').textContent())
  expect(before).toBeGreaterThanOrEqual(3)
  await row.click()

  // The first suggestion, in its sentence.
  await expect(card(page).locator('del')).toHaveText('low')
  await expect(card(page).locator('ins')).toHaveText('out')
  await page.screenshot({ path: '/tmp/shots/review-1.png' })

  // A short pull comes back.
  await swipe(page, 20)
  await expect(card(page).locator('del')).toHaveText('low')

  // Kept, then undone, then kept: the text changes once the next choice is made.
  await swipe(page, 160)
  await expect(card(page).locator('ins')).toHaveText('all ')
  await page.getByTestId('waiting-undo').click()
  await expect(card(page).locator('del')).toHaveText('low')
  expect(await fileOf(page, path)).toContain('{~~low~>out~~}')
  await page.getByTestId('waiting-right-act').click()
  await expect(card(page).locator('ins')).toHaveText('all ')
  await swipe(page, -160)
  await expect.poll(() => fileOf(page, path)).toContain('The tide was out, and')

  // The comment, last: resolved, and made as the review closes.
  const comment = page.locator('[data-testid="waiting-card"][data-kind="comment"]')
  await expect(comment).toContainText('I love this opening.')
  await page.screenshot({ path: '/tmp/shots/review-2.png' })
  await page.getByTestId('waiting-right-act').click()
  await page.getByRole('button', { name: 'Close' }).first().click()
  await expect(page.getByTestId('waiting-review')).toBeHidden()
  await expect.poll(() => fileOf(page, path)).toContain('and the gulls knew it.')
  await expect
    .poll(() => fileOf(page, '.shiro/comments.json'))
    .toMatch(/"id": "c1"[\s\S]*"resolved": true/)
})

test('a reply is written on the card, and Open goes to the passage', async ({ page }) => {
  await seed(page)
  await page.getByTestId('phone-book-review').click()
  await card(page).getByRole('button', { name: 'Open in the text' }).click()
  await expect(page).toHaveURL(/scene=SAMPLE0101/)
  await expect(page.getByTestId('waiting-review')).toBeHidden()

  await page.evaluate(() => (location.hash = '#/p/sample/write?scene=SAMPLE0101&review=1'))
  await page.getByTestId('waiting-right-act').click()
  await expect(card(page).locator('ins')).toHaveText('all ')
  await page.getByTestId('waiting-right-act').click()
  await expect(card(page)).toContainText('I love this opening.')
  await card(page).getByRole('button', { name: 'Reply' }).click()
  await page.getByRole('textbox', { name: 'Reply to Noor' }).fill('Thank you, Noor')
  await page.getByRole('button', { name: 'Send' }).click()
  await expect.poll(() => fileOf(page, '.shiro/comments.json')).toContain('Thank you, Noor')
})

test('Listen on the book page reads in Write', async ({ page }) => {
  await seedTouch(page)
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await expect(page.getByRole('textbox', { name: /^Text of/ })).toBeVisible()
  await page.evaluate(() => (location.hash = '#/p/sample/write?book=1'))
  await page.getByTestId('phone-book-listen').click()
  await page.getByRole('button', { name: 'Read chapter aloud' }).click()
  // No voice here (a browser without any): Write says so, where a phone reads.
  await expect(page.getByText(/No English voice on this device/)).toBeVisible()
})
