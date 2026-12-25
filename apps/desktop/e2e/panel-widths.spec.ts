import { expect, test, type Locator, type Page } from '@playwright/test'

// Every side panel shares one grip (ResizeGrip): the details drawer, Write's outline in both views,
// and World's outline. Each width is kept on this device, and a double-click puts it back.

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('seeded')) {
      localStorage.clear()
      localStorage.setItem(
        'shiro.ui',
        JSON.stringify({
          locale: 'en',
          theme: 'paper',
          shiroOpen: false,
          scenePage: true,
          editor: { view: 'scene', viewChosen: true },
        }),
      )
      sessionStorage.setItem('seeded', '1')
    }
  })
  await page.route(/127\.0\.0\.1:(8737|11434|1234)\//, (r) => r.abort())
})

async function drag(page: Page, grip: Locator, dx: number) {
  const box = (await grip.boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2 + dx, box.y + box.height / 2, { steps: 6 })
  await page.mouse.up()
}

test('the details drawer is as wide as the writer drags it, and stays so', async ({ page }) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  const grip = page.getByRole('separator', { name: 'Width of the details panel' })
  await expect(grip).toHaveAttribute('aria-valuenow', '320')
  // The grip is on the drawer's left edge: dragging left widens it.
  await drag(page, grip, -80)
  await expect(grip).toHaveAttribute('aria-valuenow', '400')
  await grip.focus()
  await page.keyboard.press('ArrowLeft')
  await expect(grip).toHaveAttribute('aria-valuenow', '424')
  await page.reload()
  const again = page.getByRole('separator', { name: 'Width of the details panel' })
  await expect(again).toHaveAttribute('aria-valuenow', '424')
  await again.dblclick()
  await expect(again).toHaveAttribute('aria-valuenow', '320')
})

test('the Write outline keeps a width for each of its views', async ({ page }) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  const grip = page.getByTestId('outline-grip')
  await expect(grip).toHaveAttribute('aria-valuenow', '170')
  await drag(page, grip, 60)
  await expect(grip).toHaveAttribute('aria-valuenow', '230')

  await page.getByRole('navigation', { name: 'Outline' }).hover()
  await page.getByRole('button', { name: 'Show as a tree' }).click()
  await expect(page.getByTestId('outline-tree')).toBeVisible()
  await expect(grip).toHaveAttribute('aria-valuenow', '216')
  await grip.focus()
  await page.keyboard.press('ArrowRight')
  await expect(grip).toHaveAttribute('aria-valuenow', '240')
  // The column eases to its new width.
  await expect
    .poll(async () => (await page.getByTestId('outline-tree').boundingBox())!.width)
    .toBeGreaterThan(200)

  await page.reload()
  await expect(page.getByTestId('outline-grip')).toHaveAttribute('aria-valuenow', '240')
})

test('the World outline is as wide as the writer drags it', async ({ page }) => {
  await page.goto('/#/p/sample/world')
  const grip = page.getByRole('separator', { name: 'Width of the outline' })
  await expect(grip).toHaveAttribute('aria-valuenow', '216')
  await drag(page, grip, 64)
  await expect(grip).toHaveAttribute('aria-valuenow', '280')
  await page.reload()
  await expect(page.getByRole('separator', { name: 'Width of the outline' })).toHaveAttribute(
    'aria-valuenow',
    '280',
  )
})
