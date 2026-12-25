// Rule 0 (docs/templates/README.md, “Rules”): with the AI off and no network.
import { expect, test } from './no-ai'
import { reach } from './setupScreens'

// The template fixes (docs/templates/README.md, “Starting a book”) that a writer sees on New
// project.

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('seeded')) {
      localStorage.clear()
      localStorage.setItem('shiro.ui', JSON.stringify({ locale: 'en', theme: 'paper' }))
      sessionStorage.setItem('seeded', '1')
    }
  })
})

test('a template with beat cards names them on the title page and offers them on the sheet', async ({
  page,
}) => {
  await page.goto('/#/')
  await page.getByTestId('new-project-card').click()
  const titlePage = page.getByTestId('new-project-page')
  await titlePage.getByLabel('Title').fill('Sugar Rush')
  await titlePage.getByRole('radio', { name: /From a template/ }).click()
  await titlePage.getByTestId('create-go').click()
  await titlePage.getByRole('radio', { name: /^Fiction/ }).click()
  // The books land before one is taken.
  await expect(titlePage.locator('.rack')).toHaveClass(/landed/)
  await titlePage.locator('[data-cover="romance"]').click()
  // The outline the book starts with is the template's beat cards, and says so.
  await expect(titlePage.locator('[data-tile="outline"]')).toContainText('Beat cards')
  await titlePage.getByTestId('create-customize').click()
  const dialog = page.getByTestId('new-project')
  const depth = dialog.getByTestId('template-start')
  await expect(depth.locator('[data-start="beats"]')).toHaveText('Beat cards')
  await expect(depth.locator('[data-start="beats"]')).toHaveAttribute('aria-checked', 'true')
  await expect(depth).toContainText('Every scene is a beat card’s')
  // The other depths are still there, and Beat cards can be chosen again.
  await depth.locator('[data-start="chapters"]').click()
  await expect(depth.locator('[data-start="beats"]')).toHaveAttribute('aria-checked', 'false')
  await depth.locator('[data-start="beats"]').click()
  await expect(depth.locator('[data-start="beats"]')).toHaveAttribute('aria-checked', 'true')
})

test('a template without beat cards does not offer them', async ({ page }) => {
  await page.goto('/#/')
  await page.getByTestId('new-project-card').click()
  const titlePage = page.getByTestId('new-project-page')
  await titlePage.getByLabel('Title').fill('Hollow Hill')
  await titlePage.getByRole('radio', { name: /From a template/ }).click()
  await titlePage.getByTestId('create-go').click()
  await titlePage.getByRole('radio', { name: /^Fiction/ }).click()
  await expect(titlePage.locator('.rack')).toHaveClass(/landed/)
  // Historical fiction starts on chapters for its length: Fantasy has beat cards of its own now.
  await titlePage.locator('[data-cover="historical"]').click()
  await expect(titlePage.locator('[data-tile="outline"]')).not.toContainText('Beat cards')
  await titlePage.getByTestId('create-customize').click()
  const depth = page.getByTestId('new-project').getByTestId('template-start')
  await expect(depth.locator('[data-start]')).toHaveCount(3)
  await expect(depth.locator('[data-start="beats"]')).toHaveCount(0)
})

test('Romance’s curve draws its heat line from the outline, on the heat step, as before', async ({
  page,
}) => {
  await page.goto('/#/')
  await page.getByTestId('new-project-card').click()
  const titlePage = page.getByTestId('new-project-page')
  await titlePage.getByLabel('Title').fill('Sugar Rush')
  await titlePage.getByRole('radio', { name: /From a template/ }).click()
  await titlePage.getByTestId('create-go').click()
  await titlePage.getByRole('radio', { name: /^Fiction/ }).click()
  await expect(titlePage.locator('.rack')).toHaveClass(/landed/)
  await titlePage.locator('[data-cover="romance"]').click()
  await titlePage.getByTestId('create-go').click()
  const setup = titlePage.getByTestId('setup-screen')
  // The curve is on the step of the question its line reads, and on no other.
  await expect(setup.getByTestId('setup-curve')).toHaveCount(0)
  await setup.getByTestId('setup-step-heat').click()
  const curve = setup.getByTestId('setup-curve')
  await reach(titlePage, curve)
  await expect(curve).toContainText('Heat')
  // Closed door: the heat rises at the first kiss alone; open door, again at the first night.
  // The lines are the ones the curve drew when it held the heat question and the two cards itself.
  const heat = curve.locator('path.heat')
  await expect(heat).toHaveAttribute('d', 'M0.0,164.6 L390.0,161.8 L410.0,144.5 L1000.0,136.0')
  // The heat is picked on its own screen, the step's first; the curve, further on, draws it.
  await setup.getByTestId('setup-step-heat').click()
  await setup.getByTestId('setup-heat-open').click()
  await reach(titlePage, curve)
  await expect(setup.getByTestId('setup-drag-first-night')).toBeVisible()
  await expect(heat).toHaveAttribute(
    'd',
    'M0.0,164.6 L390.0,161.8 L410.0,128.2 L540.0,118.9 L560.0,77.1 L1000.0,91.0',
  )
  await setup.getByTestId('setup-step-heat').click()
  await setup.getByTestId('setup-heat-sweet').click()
  await reach(titlePage, curve)
  await expect(heat).toHaveAttribute('d', 'M0.0,164.6 L390.0,161.8 L410.0,160.8 L1000.0,157.8')
  // Every other step goes without it.
  await setup.getByTestId('setup-step-tropes').click()
  await expect(setup.getByTestId('setup-curve')).toHaveCount(0)
})

test('Romance’s curve keeps its title, and its hint names only the cards there are to drag', async ({
  page,
}) => {
  await page.goto('/#/')
  await page.getByTestId('new-project-card').click()
  const titlePage = page.getByTestId('new-project-page')
  await titlePage.getByLabel('Title').fill('Sugar Rush')
  await titlePage.getByRole('radio', { name: /From a template/ }).click()
  await titlePage.getByTestId('create-go').click()
  await titlePage.getByRole('radio', { name: /^Fiction/ }).click()
  await expect(titlePage.locator('.rack')).toHaveClass(/landed/)
  await titlePage.locator('[data-cover="romance"]').click()
  await titlePage.getByTestId('create-go').click()
  const setup = titlePage.getByTestId('setup-screen')
  await setup.getByTestId('setup-step-heat').click()
  const curve = setup.getByTestId('setup-curve')
  await reach(titlePage, curve)
  // The title is Romance's own, from its outline.
  await expect(curve.locator('.title')).toHaveText('Where the heat lands')
  const hint = curve.locator('.foot')
  // Open door: the first night is in the book, so both cards can be dragged.
  // The heat is picked on its own screen, the step's first; the curve, further on, draws it.
  await setup.getByTestId('setup-step-heat').click()
  await setup.getByTestId('setup-heat-open').click()
  await reach(titlePage, curve)
  await expect(setup.getByTestId('setup-drag-first-night')).toBeVisible()
  await expect(hint).toHaveText(
    'Drag “First kiss” or “First night” along the book, or use the arrow keys.',
  )
  // Moving one card offers to put it back.
  await (await reach(titlePage, setup.getByTestId('setup-drag-first-kiss'))).focus()
  await page.keyboard.press('ArrowRight')
  await expect(curve.getByTestId('setup-curve-reset')).toHaveText('Put it back')
  await (await reach(titlePage, curve.getByTestId('setup-curve-reset'))).click()
  await expect(curve.getByTestId('setup-curve-reset')).toHaveCount(0)
  // Sweet: no first night, so the hint names the first kiss alone.
  await setup.getByTestId('setup-step-heat').click()
  await setup.getByTestId('setup-heat-sweet').click()
  await reach(titlePage, curve)
  await expect(setup.getByTestId('setup-drag-first-night')).toHaveCount(0)
  await expect(hint).toHaveText('Drag “First kiss” along the book, or use the arrow keys.')
  await expect(hint).not.toContainText('night')
  await expect(curve.locator('.title')).toHaveText('Where the heat lands')
})
