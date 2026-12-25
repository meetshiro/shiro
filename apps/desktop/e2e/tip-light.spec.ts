import { expect, test, type Page } from '@playwright/test'

// A tip lights the part of the app it is about (docs/onboarding, Tips): nothing when it arrives,
// the lens tour's wash while the pointer rests on its card, and Show me when the part lives in
// another place, which goes there and lights it a few seconds. A tip's button does what it says.

const TIPS = ['lenses', 'cards', 'snapshot', 'find', 'focus', 'mentions', 'sprint', 'trash']
const MORE = ['askSelection', 'aiHistory', 'palette', 'files', 'start', 'today', 'templates']

/** A writer past the first run and the tours, with every book tip seen but `only`. */
async function seed(page: Page, only: string) {
  await page.addInitScript(
    ([seen]) => {
      if (sessionStorage.getItem('seeded')) return
      localStorage.clear()
      localStorage.setItem('shiro.ui', JSON.stringify({ locale: 'en', theme: 'paper' }))
      localStorage.setItem('shiro.firstRun', 'show')
      localStorage.setItem(
        'shiro.onboarding',
        JSON.stringify({
          answers: { level: 'some', ai: true, writes: ['fiction'], at: new Date().toISOString() },
          toured: ['home', 'board', 'write', 'world', 'research', 'publish'],
          tipsSeen: seen,
          tipAt: { launch: Date.now() },
          checklistHidden: true,
        }),
      )
      sessionStorage.setItem('seeded', '1')
    },
    [[...TIPS, ...MORE, 'inbox'].filter((x) => x !== only)],
  )
  await page.goto('/')
  await page.getByText('Continue writing').first().click()
  await expect(page.getByTestId('tip-card')).toBeVisible({ timeout: 15_000 })
}

test('resting the pointer on a tip lights the part it names, and leaving puts it out', async ({
  page,
}) => {
  await seed(page, 'inbox')
  const card = page.getByTestId('tip-card')
  await expect(card).toContainText('Catch a thought before it has a place')
  // Nothing lights up on its own, and the part is on screen, so no Show me.
  await expect(page.getByTestId('tip-light')).toHaveCount(0)
  await expect(card.getByTestId('tip-show-me')).toHaveCount(0)
  await card.hover()
  await expect(page.getByTestId('tip-light')).toBeVisible()
  // The light is clear over the Inbox button.
  const inbox = (await page.getByTestId('inbox-button').boundingBox())!
  const cx = await page
    .getByTestId('tip-light')
    .evaluate((el) => parseFloat(getComputedStyle(el).getPropertyValue('--cx')))
  expect(Math.abs(cx - (inbox.x + inbox.width / 2))).toBeLessThan(2)
  await page.mouse.move(600, 300)
  await expect(page.getByTestId('tip-light')).toHaveCount(0)
})

test('Show me goes where the part is and lights it a moment', async ({ page }) => {
  await seed(page, 'trash')
  const card = page.getByTestId('tip-card')
  await expect(card).toContainText('Cut freely')
  // In Write the trash is out of sight: hovering lights nothing, Show me is offered.
  await card.hover()
  await expect(page.getByTestId('tip-light')).toHaveCount(0)
  await card.getByTestId('tip-show-me').click()
  await expect(page).toHaveURL(/\/publish\?section=trash/)
  await page.mouse.move(600, 300)
  await expect(page.getByTestId('tip-light')).toBeVisible()
  // There now, so no more Show me; the light runs out on its own.
  await expect(card.getByTestId('tip-show-me')).toHaveCount(0)
  await expect(page.getByTestId('tip-light')).toHaveCount(0, { timeout: 5_000 })
})

test('the snapshot tip’s button takes a snapshot of the scene in Write', async ({ page }) => {
  await seed(page, 'snapshot')
  const card = page.getByTestId('tip-card')
  await expect(card).toContainText('Take a snapshot before a big change')
  await card.getByTestId('notice-action').click()
  // The same naming dialog as ⌘K's, for the scene in Write.
  await page
    .getByRole('dialog', { name: 'Take a snapshot' })
    .getByRole('button', { name: 'Take a snapshot' })
    .click()
  await expect(page.getByRole('status').filter({ hasText: 'Snapshot taken' })).toBeVisible()
  await expect(card).toHaveCount(0)
})
