import { expect, test, type Page } from '@playwright/test'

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

const sheet = (page: Page) => page.getByTestId('inbox-sheet')
const items = (page: Page) => sheet(page).getByTestId('inbox-item')

test('a thought is kept in the Inbox, counted on the rail and filed as a scene', async ({
  page,
}) => {
  await page.goto('/#/p/sample/write')
  const button = page.getByTestId('inbox-button')
  await expect(button).toHaveAttribute('aria-label', 'Inbox')
  await button.click()
  await expect(sheet(page)).toBeVisible()
  await expect(sheet(page)).toContainText('Nothing waiting')

  const field = page.getByTestId('inbox-field')
  await field.fill('The keeper’s daughter never learnt to swim.')
  await field.press('Enter')
  await expect(items(page)).toHaveCount(1)
  await expect(items(page).first()).toContainText('The keeper’s daughter never learnt to swim.')
  await expect(field).toHaveText('')
  await expect(button).toHaveAttribute('aria-label', 'Inbox, 1 waiting')

  await items(page).first().getByTestId('inbox-move').click()
  // The submenu opens to the left of the sheet; its items are chosen with the keyboard.
  await page.getByTestId('inbox-to-scene').hover({ position: { x: 4, y: 8 } })
  const chapter = page.getByRole('menuitem', { name: 'Chapter 1', exact: true })
  await chapter.press('Enter')
  await expect(sheet(page)).toContainText(
    'Filed as the scene “The keeper’s daughter never learnt to”',
  )
  await expect(items(page)).toHaveCount(0)
  await expect(button).toHaveAttribute('aria-label', 'Inbox')
})

test('a link is filed as a World entry, and a discarded item leaves the list', async ({ page }) => {
  await page.goto('/#/p/sample/write')
  await page.getByTestId('inbox-button').click()
  const field = page.getByTestId('inbox-field')
  await field.fill('https://example.org/lighthouses')
  await field.press('Enter')
  await field.fill('Not needed after all')
  await field.press('Enter')
  await expect(items(page)).toHaveCount(2)

  await items(page).filter({ hasText: 'Not needed' }).getByTestId('inbox-more').click()
  await page.getByTestId('inbox-discard').click()
  await expect(items(page)).toHaveCount(1)
  await expect(sheet(page)).toContainText('It is in the project’s trash.')

  await items(page).first().getByTestId('inbox-move').click()
  await page.getByTestId('inbox-to-entry').hover({ position: { x: 4, y: 8 } })
  const place = page.getByRole('menuitem', { name: 'Place', exact: true })
  await place.press('Enter')
  await expect(sheet(page)).toContainText('Filed as “example.org/lighthouses”.')
  await expect(items(page)).toHaveCount(0)
})

test('Cmd+K opens the Inbox', async ({ page }) => {
  await page.goto('/#/p/sample/write')
  await page.getByTestId('project-search').click()
  await page.keyboard.type('>Open the Inbox')
  await page.keyboard.press('Enter')
  await expect(sheet(page)).toBeVisible()
})

test('the Inbox opens beside its rail button, and a click elsewhere closes it and keeps the draft', async ({
  page,
}) => {
  await page.goto('/#/p/sample/write')
  const button = page.getByTestId('inbox-button')
  await button.click()
  const card = sheet(page)
  await expect(card).toBeVisible()
  const b = (await button.boundingBox())!
  const c = (await card.boundingBox())!
  // Right of the rail, its bottom level with the button.
  expect(c.x).toBeGreaterThan(b.x + b.width)
  expect(c.x - (b.x + b.width)).toBeLessThan(24)
  expect(Math.abs(c.y + c.height - (b.y + b.height))).toBeLessThan(2)

  await page.getByTestId('inbox-field').fill('Half a thought')
  await page.mouse.click(c.x + c.width + 200, 200)
  await expect(card).toHaveCount(0)
  await button.click()
  await expect(page.getByTestId('inbox-field')).toHaveText('Half a thought')
  // The button closes it again.
  await button.click()
  await expect(card).toHaveCount(0)
})

test('an email shows its subject, where it came from and who sent it, and is filed under its subject', async ({
  page,
}) => {
  await page.goto('/#/p/sample/write')
  await expect(page.getByTestId('inbox-button')).toBeVisible()
  // As Shiro Cloud writes it when a message reaches the writer's address.
  await page.evaluate(
    ([path, text]) =>
      (
        window as unknown as {
          __shiroOutside: (id: string, p: string, t: string) => Promise<void>
        }
      ).__shiroOutside('sample', path, text),
    [
      'Inbox/2026-11-04 0712 Tide tables for March.md',
      [
        '---',
        'id: MAIL1',
        'type: capture',
        `at: ${new Date().toISOString()}`,
        'source: email',
        'kind: text',
        'title: Tide tables for March',
        'from: Ines Roy <ines@example.com>',
        '---',
        '',
        'High water at 06:12.',
        '',
        'Low water at noon.',
        '',
      ].join('\n'),
    ] as const,
  )
  const button = page.getByTestId('inbox-button')
  await expect(button).toHaveAttribute('aria-label', 'Inbox, 1 waiting', { timeout: 20000 })
  await button.click()
  const item = items(page).first()
  await expect(item).toContainText('Tide tables for March')
  await expect(item).toContainText('High water at 06:12.')
  await expect(item).toContainText('Email')
  await expect(item.getByTestId('inbox-from')).toHaveText('Ines Roy')

  await item.getByTestId('inbox-move').click()
  await page.getByTestId('inbox-to-scene').hover({ position: { x: 4, y: 8 } })
  await page.getByRole('menuitem', { name: 'Chapter 1', exact: true }).press('Enter')
  await expect(sheet(page)).toContainText('Filed as the scene “Tide tables for March”')
  await expect(items(page)).toHaveCount(0)
})
