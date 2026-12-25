import { expect, test, type Page } from '@playwright/test'

// Where Write and the Notebook go when what they show goes to the trash: a
// chapter's page gives way to the chapter that takes its place, a scene on its own to the next
// scene, an entry to its folder's page; Undo brings it back and opens it again.

const SHOTS = process.env.SHIRO_SHOTS

function seed(page: Page) {
  return page.addInitScript(() => {
    if (sessionStorage.getItem('seeded')) return
    localStorage.clear()
    localStorage.setItem(
      'shiro.ui',
      JSON.stringify({
        locale: 'en',
        theme: 'paper',
        shiroOpen: false,
        editor: { view: 'scene', viewChosen: true, outline: 'tree' },
      }),
    )
    sessionStorage.setItem('seeded', '1')
  })
}

const chapterPage = (page: Page) => page.getByTestId('chapter-page')
const outline = (page: Page) => page.getByTestId('outline-tree')

test('trashing the chapter whose page is open lands on the chapter that takes its place', async ({
  page,
}) => {
  await seed(page)
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await outline(page).getByRole('link', { name: 'Chapter 2', exact: true }).click()
  await expect(chapterPage(page).getByText('Night Crossing').first()).toBeVisible()

  await outline(page)
    .getByRole('link', { name: 'Chapter 2', exact: true })
    .click({ button: 'right' })
  await page.getByTestId('menu-trash-chapter').click()

  // The old Chapter 3 is now Chapter 2, and its page is open: no empty page, no read-only line.
  await expect(chapterPage(page)).toBeVisible()
  await expect(page.getByTestId('chapter-name')).toHaveValue('Chapter 2')
  await expect(chapterPage(page).getByText('The Harbour').first()).toBeVisible()
  await expect(page.getByTestId('role-note')).toHaveCount(0)
  await expect(outline(page).getByRole('link', { name: 'Chapter 2', exact: true })).toHaveAttribute(
    'aria-current',
    'page',
  )
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/en-paper-1-chapter-landed.png` })

  // Undo puts it back and opens its page again.
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  await expect(chapterPage(page).getByText('Night Crossing').first()).toBeVisible()
  await expect(page.getByTestId('chapter-name')).toHaveValue('Chapter 2')
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/en-paper-2-chapter-undo.png` })
})

test('the last chapter gives way to the one before it', async ({ page }) => {
  await seed(page)
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await outline(page).getByRole('link', { name: 'Chapter 4', exact: true }).click()
  await expect(chapterPage(page).getByText('The Wreck').first()).toBeVisible()
  await outline(page)
    .getByRole('link', { name: 'Chapter 4', exact: true })
    .click({ button: 'right' })
  await page.getByTestId('menu-trash-chapter').click()
  await expect(page.getByTestId('chapter-name')).toHaveValue('Chapter 3')
  await expect(chapterPage(page).getByText('The Harbour').first()).toBeVisible()
})

test('trashing the scene open on its own opens the next one, and Undo opens it again', async ({
  page,
}) => {
  await seed(page)
  await page.goto('/#/p/sample/write?scene=SAMPLE0202')
  await expect(page.locator('.scene-title')).toHaveValue('Night Crossing')

  await outline(page)
    .getByRole('link', { name: /^Night Crossing,/ })
    .click({ button: 'right' })
  await page.getByTestId('menu-trash').first().click()

  await expect(page.locator('.scene-title')).toHaveValue('The Letter')
  await expect(page).toHaveURL(/scene=SAMPLE0203/)
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/en-paper-3-scene-landed.png` })

  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  await expect(page.locator('.scene-title')).toHaveValue('Night Crossing')
  await expect(page).toHaveURL(/scene=SAMPLE0202/)
})

test('trashing another scene leaves the open one where it is', async ({ page }) => {
  await seed(page)
  await page.goto('/#/p/sample/write?scene=SAMPLE0202')
  await expect(page.locator('.scene-title')).toHaveValue('Night Crossing')
  await outline(page)
    .getByRole('link', { name: /^The Letter,/ })
    .click({ button: 'right' })
  await page.getByTestId('menu-trash').first().click()
  await expect(outline(page).getByRole('link', { name: /^The Letter,/ })).toHaveCount(0)
  await expect(page.locator('.scene-title')).toHaveValue('Night Crossing')
  await expect(page).toHaveURL(/scene=SAMPLE0202/)
})

test('trashing the open entry lands on its folder, and Undo opens it again', async ({ page }) => {
  await seed(page)
  await page.goto('/#/p/sample/world?entry=SAMPLEW005')
  await expect(page.getByRole('textbox', { name: 'Name' })).toHaveValue('Elin Vey')

  await page.getByTestId('entry-menu').click()
  await page.getByTestId('entry-trash').click()

  await expect(page).toHaveURL(/folder=character/)
  await expect(page.getByText('Elin Vey moved to the trash.')).toBeVisible()
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/en-paper-4-entry-landed.png` })

  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  await expect(page).toHaveURL(/entry=SAMPLEW005/)
  await expect(page.getByRole('textbox', { name: 'Name' })).toHaveValue('Elin Vey')
})

// Move to trash from where the scene is, not only from the outline: the panel's header, the
// scene's own menu, the palette, and Delete on a row of the outline.

test('the panel’s header moves the scene in view to the trash', async ({ page }) => {
  await seed(page)
  await page.goto('/#/p/sample/write?scene=SAMPLE0202')
  await expect(page.locator('.scene-title')).toHaveValue('Night Crossing')
  await page.getByTestId('scene-page-toggle').click()
  await page.getByRole('button', { name: 'Scene options' }).click()
  await page.getByTestId('scene-trash').click()

  await expect(page.locator('.scene-title')).toHaveValue('The Letter')
  await expect(page).toHaveURL(/scene=SAMPLE0203/)
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  await expect(page.locator('.scene-title')).toHaveValue('Night Crossing')
})

test('the scene’s menu and the palette move the scene open to the trash', async ({ page }) => {
  await seed(page)
  await page.goto('/#/p/sample/write?scene=SAMPLE0202')
  await expect(page.locator('.scene-title')).toHaveValue('Night Crossing')
  await page.locator('.scene-menu').click()
  await page.getByTestId('scene-trash').click()
  await expect(page.locator('.scene-title')).toHaveValue('The Letter')
  await expect(outline(page).getByRole('link', { name: /^Night Crossing,/ })).toHaveCount(0)

  await page.keyboard.press('ControlOrMeta+k')
  await page.getByRole('combobox').fill('Move scene to trash')
  await page.getByRole('option', { name: /^Move scene to trash/ }).click()
  await expect(outline(page).getByRole('link', { name: /^The Letter,/ })).toHaveCount(0)
  await expect(page.locator('.scene-title')).not.toHaveValue('The Letter')
})

test('Delete on a row of the outline moves its scene or chapter to the trash', async ({ page }) => {
  await seed(page)
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  const crossing = outline(page).getByRole('link', { name: /^Night Crossing,/ })
  await crossing.focus()
  await page.keyboard.press('Delete')
  await expect(crossing).toHaveCount(0)
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  await expect(crossing).toHaveCount(1)

  const last = outline(page).getByRole('link', { name: 'Chapter 4', exact: true })
  await last.focus()
  await page.keyboard.press('Backspace')
  await expect(last).toHaveCount(0)
  await expect(page.getByText('moved to the trash').first()).toBeVisible()
})
