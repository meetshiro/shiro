import { expect, test, type Page } from '@playwright/test'

// Right-click menus (docs/design, "Menus"): every thing has one menu, the same from its ⋯ button,
// a right-click and the keyboard, starting with the ways to open it.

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

const card = (page: Page, title: string) =>
  page.getByRole('button', { name: new RegExp(`^${title}\\.`) })
const tabs = (page: Page) => page.getByTestId('desk-tabs')

/** The middle of `word` in the text, where a click on it lands. */
function wordAt(page: Page, word: string) {
  return page.evaluate((word) => {
    const walker = document.createTreeWalker(
      document.querySelector('.ProseMirror')!,
      NodeFilter.SHOW_TEXT,
    )
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const i = n.textContent!.indexOf(word)
      if (i < 0) continue
      const r = document.createRange()
      r.setStart(n, i + 1)
      r.setEnd(n, i + word.length - 1)
      const b = r.getBoundingClientRect()
      return { x: b.x + b.width / 2, y: b.y + b.height / 2 }
    }
    throw new Error(`No ${word}`)
  }, word)
}

/** What is at a point, and which menus are open: to say why a menu did not open. */
function under(page: Page, at: { x: number; y: number }) {
  return page.evaluate(({ x, y }) => {
    const el = document.elementFromPoint(x, y)
    const open = [...document.querySelectorAll('[role="menu"], [role="dialog"]')]
      .map((m) => m.getAttribute('data-testid') ?? m.getAttribute('aria-label') ?? m.tagName)
      .join(', ')
    return `${el?.outerHTML.slice(0, 160) ?? 'nothing'} at ${x},${y}; open: ${open || 'none'}`
  }, at)
}

test('a Board card’s right-click menu is its ⋯ menu, and opens the scene in a new tab', async ({
  page,
}) => {
  await page.goto('/#/p/sample/board')
  await card(page, 'Salt Flats').click({ button: 'right' })
  const menu = page.getByRole('menu')
  await expect(menu.getByRole('menuitem', { name: 'Open', exact: true })).toBeVisible()
  await expect(menu.getByRole('menuitem', { name: /Open in new tab/ })).toBeVisible()
  await expect(menu.getByRole('menuitem', { name: 'Show in the panel' })).toBeVisible()
  await expect(menu.getByRole('menuitem', { name: 'Move to trash' })).toBeVisible()
  await menu.getByRole('menuitem', { name: /Open in new tab/ }).click()
  await expect(page).toHaveURL(/write/)
  await expect(tabs(page).getByRole('link', { name: 'Salt Flats' })).toBeVisible()
})

test('several chosen cards share one menu that counts them', async ({ page }) => {
  await page.goto('/#/p/sample/board')
  await card(page, 'Salt Flats').click()
  const mod = process.platform === 'darwin' ? 'Meta' : 'Control'
  await card(page, 'The Ferry').click({ modifiers: [mod] })
  await card(page, 'Salt Flats').click({ modifiers: [mod] })
  await expect(page.getByTestId('board-chosen')).toBeVisible()
  await card(page, 'The Ferry').click({ button: 'right' })
  const menu = page.getByRole('menu')
  await expect(menu.getByText('2 scenes', { exact: true })).toBeVisible()
  await expect(menu.getByRole('menuitem', { name: 'Move 2 scenes to trash' })).toBeVisible()
  await page.keyboard.press('Escape')
})

const mod = process.platform === 'darwin' ? 'Meta' : 'Control'
const title = (page: Page) => page.getByRole('textbox', { name: 'Scene title' })
const outline = (page: Page, name: string) =>
  page
    .getByRole('navigation', { name: 'Outline' })
    .getByRole('link', { name: new RegExp(`^${name},`) })

test('the rail’s World opens in a new tab from its menu', async ({ page }) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await expect(title(page)).toHaveValue('Salt Flats')
  await outline(page, 'Salt Flats').click({ modifiers: [mod] })
  await expect(tabs(page).getByRole('link')).toHaveText(['Salt Flats'])
  // The sample book is in a series: its World sits with the books, beside the lens pill.
  await page.getByRole('button', { name: 'World', exact: true }).click({ button: 'right' })
  await expect(page.getByRole('menuitem', { name: 'Open World' })).toBeVisible()
  await page.getByRole('menuitem', { name: /Open in new tab/ }).click()
  await expect(page).toHaveURL(/world/)
  await expect(tabs(page).getByRole('link')).toHaveCount(2)
})

test('a World entry, a scene in the outline and a tab each have their menu', async ({ page }) => {
  await page.goto('/#/p/sample/world')
  const world = page.getByTestId('world-outline')
  await world.getByRole('link', { name: 'Mara Vey', exact: true }).click({ button: 'right' })
  const menu = page.getByRole('menu')
  await expect(menu.getByRole('menuitem', { name: 'Open beside the text' })).toBeVisible()
  await expect(menu.getByRole('menuitem', { name: 'Move to trash' })).toBeVisible()
  await menu.getByRole('menuitem', { name: /Open in new tab/ }).click()
  // With no tab open yet, World's home, which the sheet showed, keeps a tab of its own first.
  await expect(tabs(page).getByRole('link')).toHaveText(['World', 'Mara Vey'])

  // A scene from the Write outline, in a second tab.
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await outline(page, 'The Harbour').click({ button: 'right' })
  await page.getByRole('menuitem', { name: /Open in new tab/ }).click()
  await expect(title(page)).toHaveValue('The Harbour')
  await expect(tabs(page).getByRole('link')).toHaveText([
    'World',
    'Mara Vey',
    'Salt Flats',
    'The Harbour',
  ])

  // The first tab closes those to its right.
  await tabs(page).getByRole('link', { name: 'World', exact: true }).click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Close tabs to the right' }).click()
  await expect(tabs(page).getByRole('link')).toHaveText(['World'])
})

test('the Board’s List view has the card’s menu, and a chapter opens its page', async ({
  page,
}) => {
  await page.goto('/#/p/sample/board')
  await page.getByRole('radio', { name: 'List', exact: true }).click()
  await page.locator('tr[data-scene]').first().click({ button: 'right' })
  await expect(page.getByRole('menuitem', { name: 'Show in the panel' })).toBeVisible()
  await page.keyboard.press('Escape')

  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  const nav = page.getByRole('navigation', { name: 'Outline' })
  await nav.hover()
  await nav.getByText('Chapter 2', { exact: true }).click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Open', exact: true }).click()
  await expect(page).toHaveURL(/scope=chapter/)
  await expect(page.getByTestId('chapter-scene')).toHaveCount(3)
})

const text = (page: Page) => page.getByRole('textbox', { name: /^Text of/ })

test('the text has its own menu: cut, copy and paste, then Shiro and comments', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.goto('/#/p/sample/write?scene=SAMPLE0303')
  await text(page).click()
  await page.keyboard.press(`${mod}+End`)
  await page.keyboard.type(' Gulls rose.')
  await page.keyboard.press('Enter')
  const line = text(page).locator('p').last()
  await expect(line).toHaveText('')
  await expect(text(page)).toContainText('Gulls rose.')
  // A double click picks the word, as the editor sees it, and a right-click on it opens the
  // text's menu. Where the word is is read just before each click: the text may still be
  // settling (a save, a scroll) on a slow machine.
  const menu = page.getByTestId('text-menu')
  await expect(async () => {
    await page.keyboard.press('Escape')
    const at = await wordAt(page, 'Gulls')
    await page.mouse.dblclick(at.x, at.y)
    await expect
      .poll(() => page.evaluate(() => getSelection()!.toString().trim()), { timeout: 2000 })
      .toBe('Gulls')
    const again = await wordAt(page, 'Gulls')
    await page.mouse.click(again.x, again.y, { button: 'right' })
    try {
      await expect(menu.getByRole('menuitem', { name: /^Cut/ })).toBeVisible({ timeout: 2000 })
    } catch {
      throw new Error(`No text menu; under the pointer: ${await under(page, again)}`)
    }
  }).toPass({ timeout: 20_000 })
  await expect(menu.getByRole('menuitem', { name: /^Ask Shiro/ })).toBeVisible()
  await expect(menu.getByRole('menuitem', { name: /^Comment/ })).toBeVisible()
  await menu.getByRole('menuitem', { name: /^Copy/ }).click()
  await expect(menu).toHaveCount(0)
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('Gulls')
  // On an empty line there is no word to look up: the text's menu, and the caret goes there.
  await line.click({ button: 'right' })
  await page
    .getByTestId('text-menu')
    .getByRole('menuitem', { name: /^Paste/ })
    .click()
  await expect(line).toHaveText('Gulls')
})

test('a mention in the text opens its entry in a new tab', async ({ page }) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await expect(title(page)).toHaveValue('Salt Flats')
  const mention = text(page).locator('.mention').first()
  const name = (await mention.textContent())!.trim()
  await mention.click({ button: 'right' })
  const menu = page.getByTestId('text-menu')
  await expect(menu.getByRole('menuitem', { name: 'Open beside the text' })).toBeVisible()
  await menu.getByRole('menuitem', { name: /Open in new tab/ }).click()
  await expect(page).toHaveURL(/entry=/)
  // The scene it was opened from keeps a tab, before the entry's.
  await expect(tabs(page).getByRole('link')).toHaveText(['Salt Flats', name])
  expect(name.length).toBeGreaterThan(0)
})

test('empty space offers what can be made there, and a project’s cover has its menu', async ({
  page,
}) => {
  // A Board column, around its cards.
  await page.goto('/#/p/sample/board')
  const column = page.getByRole('listitem', { name: 'Chapter 2', exact: true })
  await column.locator('.colh').click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'New scene in Chapter 2' }).click()
  await expect(page.getByTestId('scene-composer')).toBeFocused()
  await page.keyboard.press('Escape')

  // The World outline, between its rows: fold everything.
  await page.goto('/#/p/sample/world')
  const world = page.getByTestId('world-outline')
  await expect(world.getByRole('link', { name: 'Mara Vey', exact: true })).toBeVisible()
  await world.click({ button: 'right', position: { x: 20, y: 4 } })
  await page.getByRole('menuitem', { name: 'Fold all', exact: true }).click()
  await expect(world.getByRole('link', { name: 'Mara Vey', exact: true })).toHaveCount(0)

  // Home: a right-click on a cover is the card's ⋯ menu.
  await page.goto('/#/')
  await page.getByRole('button', { name: 'Open The Long Shift' }).click({ button: 'right' })
  await expect(page.getByTestId('project-context')).toBeVisible()
  await expect(page.getByRole('menuitem', { name: 'Duplicate' })).toBeVisible()
})
