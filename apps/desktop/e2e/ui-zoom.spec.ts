import { expect, test, type Locator, type Page } from '@playwright/test'
import { pickOption } from './select'

// Interface size (Settings › Appearance) is a zoom on the whole page. In a zoomed page the browser
// says where things are in the window's pixels and styles are written in the page's own, so a
// pop-up placed "where its anchor is" once landed a quarter too far at 125 %, off the window's
// right and bottom edges, and a dialog "as tall as the window" was taller than it. Here every kind
// of pop-up opens at 125 % (and at 90 %, where the mistake goes the other way): it must be whole
// inside the window, beside what opened it, and its rows must take a click.

const WINDOW = { width: 1440, height: 1000 }
test.use({ viewport: WINDOW })

function seed(page: Page, uiScale: number) {
  return page.addInitScript((uiScale) => {
    if (sessionStorage.getItem('seeded')) return
    localStorage.clear()
    localStorage.setItem(
      'shiro.ui',
      JSON.stringify({
        locale: 'en',
        theme: 'paper',
        uiScale,
        // Ask Shiro's panel is closed, as a writer short of room at a larger size has it.
        shiroOpen: false,
        editor: { view: 'scene', viewChosen: true },
      }),
    )
    sessionStorage.setItem('seeded', '1')
  }, uiScale)
}

/** The box of something on screen, which must lie whole inside the window. */
async function inWindow(part: Locator, window = WINDOW) {
  await expect(part).toBeVisible()
  const box = (await part.boundingBox())!
  expect(box.x, 'left edge').toBeGreaterThanOrEqual(0)
  expect(box.y, 'top edge').toBeGreaterThanOrEqual(0)
  expect(box.x + box.width, 'right edge').toBeLessThanOrEqual(window.width + 0.5)
  expect(box.y + box.height, 'bottom edge').toBeLessThanOrEqual(window.height + 0.5)
  return box
}

/** How far apart two boxes are: 0 when they touch or overlap. */
function gap(
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number },
) {
  const dx = Math.max(0, a.x - (b.x + b.width), b.x - (a.x + a.width))
  const dy = Math.max(0, a.y - (b.y + b.height), b.y - (a.y + a.height))
  return Math.hypot(dx, dy)
}

const text = (page: Page) => page.getByRole('textbox', { name: /^Text of/ })

for (const scale of [125, 90]) {
  test.describe(`at ${scale} %`, () => {
    test.beforeEach(({ page }) => seed(page, scale))

    test('the interface is zoomed, and the page still fills the window exactly', async ({
      page,
    }) => {
      await page.goto('/#/p/sample/write?scene=SAMPLE0102')
      await expect(text(page)).toBeVisible()
      await expect(page.locator('html')).toHaveCSS('zoom', String(scale / 100))
      const shell = (await page.locator('.shell').boundingBox())!
      expect(Math.round(shell.width)).toBe(WINDOW.width)
      expect(Math.round(shell.height)).toBe(WINDOW.height)
    })

    test('a right-click on a name near the right edge opens its menu at the pointer', async ({
      page,
    }) => {
      await page.goto('/#/p/sample/write?scene=SAMPLE0102')
      await text(page).click()
      await page.keyboard.press('ControlOrMeta+a')
      // The name ends the first line, at the right of the text.
      await page.keyboard.insertText('The harbour lights came up slowly on the water, and Mara')
      const name = page.locator('.ProseMirror .mention', { hasText: 'Mara' }).first()
      const at = (await name.boundingBox())!
      const point = { x: at.x + at.width / 2, y: at.y + at.height / 2 }
      await page.mouse.click(point.x, point.y, { button: 'right' })
      const menu = page.getByTestId('text-menu')
      const box = await inWindow(menu)
      // At the pointer: one of the menu's corners is on it, give or take its offset.
      expect(gap(box, { ...point, width: 0, height: 0 })).toBeLessThan(12)
      await page.getByTestId('menu-beside').click()
      await expect(menu).toHaveCount(0)
      await expect(page.getByTestId('beside-pane')).toBeVisible()
    })

    test('the Posture menu opens above its pill, and Revise takes a click', async ({ page }) => {
      await page.goto('/#/p/sample/write?scene=SAMPLE0101')
      await expect(text(page)).toBeFocused()
      const pill = page.getByTestId('mode-menu')
      await pill.click()
      const revise = page.getByTestId('posture-revise')
      const row = await inWindow(revise)
      const menu = await inWindow(page.getByRole('menu'))
      expect(gap(menu, (await pill.boundingBox())!)).toBeLessThan(16)
      expect(row.y).toBeLessThan((await pill.boundingBox())!.y)
      await revise.click()
      await expect(page.getByTestId('pass-list')).toBeVisible()
    })

    test('a select near the right edge opens under itself and takes a choice', async ({ page }) => {
      await page.goto('/#/p/sample/world?view=continuity')
      const select = page.locator('.shiro-select').first()
      await expect(select).toHaveAttribute('data-value', 'error')
      await select.click()
      const list = page.getByRole('listbox')
      const box = await inWindow(list)
      expect(gap(box, (await select.boundingBox())!)).toBeLessThan(16)
      await page.keyboard.press('Escape')
      await pickOption(select, 'warning')
      await expect(select).toHaveAttribute('data-value', 'warning')
    })

    test('the outline’s menu for the last scene stays on screen down to Move to trash', async ({
      page,
    }) => {
      // The last scene is open, so its row is the one the outline names, lowest in the list.
      await page.goto('/#/p/sample/write?scene=SAMPLE0401')
      await expect(text(page)).toBeFocused()
      const last = page.getByRole('link', { name: /^The Wreck/ })
      await last.hover()
      await last.click({ button: 'right' })
      const menu = page.getByRole('menu')
      const box = await inWindow(menu)
      expect(gap(box, (await last.boundingBox())!)).toBeLessThan(16)
      const trash = menu.getByRole('menuitem', { name: 'Move to trash' })
      await trash.scrollIntoViewIfNeeded()
      await inWindow(trash)
      await trash.click()
      await expect(page.getByRole('link', { name: /^The Wreck/ })).toHaveCount(0)
    })

    test('the sprint popover opens under the timer, and its word target takes a click', async ({
      page,
    }) => {
      await page.goto('/#/p/sample/write?scene=SAMPLE0303')
      await expect(text(page)).toBeFocused()
      await page.getByTestId('focus-more').click()
      await page.getByTestId('focus-menu-sprint').click()
      const timer = page.locator('.sheet-header').getByRole('button', { name: 'Writing sprint' })
      const pop = page.getByRole('dialog', { name: 'Writing sprint' })
      const box = await inWindow(pop)
      expect(gap(box, (await timer.boundingBox())!)).toBeLessThan(16)
      const target = pop.getByRole('textbox', { name: 'Word target' })
      await target.click()
      // The click landed on the field, inside the popover: it is still open, and the field types.
      await expect(target).toBeFocused()
      await page.keyboard.type('500')
      await expect(target).toHaveValue('500')
      await inWindow(pop)
    })

    test('Home’s New menu opens under its button, and Import opens from it', async ({ page }) => {
      await page.goto('/#/')
      const button = page.getByTestId('new')
      await button.click()
      const menu = page.getByRole('menu')
      const box = await inWindow(menu)
      expect(gap(box, (await button.boundingBox())!)).toBeLessThan(16)
      await page.getByTestId('import').click()
      await inWindow(page.getByRole('dialog'))
    })
  })
}

test('Export keeps a preview worth looking at, at 125 %', async ({ page }) => {
  // Its columns once followed the window's width: at 125 % the page holds a quarter less, and the
  // preview was left an 84 px column beside the settings. It goes under them, full width.
  await seed(page, 125)
  await page.goto('/#/p/sample/publish?section=export')
  const settings = page.locator('section.export')
  await expect(settings).toBeVisible()
  const preview = (await page.locator('section.export .right').boundingBox())!
  expect(preview.width).toBeGreaterThan(400)
})

test.describe('a dialog taller than the window, at 125 %', () => {
  // A short window: the relationship form does not fit, and must scroll inside itself.
  const short = { width: 1100, height: 380 }
  test.use({ viewport: short })

  test('stays inside the window, and its last button is reached by scrolling', async ({ page }) => {
    await seed(page, 125)
    await page.goto('/#/p/sample/world')
    await page.getByTestId('world-outline').getByRole('link', { name: 'Relationship map' }).click()
    await page.getByRole('button', { name: 'Add a relationship' }).click()
    const dialog = page.getByRole('dialog', { name: 'Add a relationship' })
    const box = await inWindow(dialog, short)
    // Its content is taller than it is: it scrolls, where once it grew past the window's foot.
    const scrolls = await dialog.evaluate((el) => el.scrollHeight > el.clientHeight + 1)
    expect(scrolls, `a ${Math.round(box.height)} px dialog should scroll in this window`).toBe(true)
    const lastButton = dialog.getByRole('button').last()
    await lastButton.scrollIntoViewIfNeeded()
    await inWindow(lastButton, short)
  })
})
