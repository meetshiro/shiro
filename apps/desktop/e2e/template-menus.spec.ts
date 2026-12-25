import type { Page } from '@playwright/test'
import { lastLook } from './setupScreens'
// Rule 0 (docs/templates/README.md, “Rules”): with the AI off and no network.
import { scenePlan } from './drawer'
import { expect, test } from './no-ai'
import { newInWorld } from './worldNew'

// The two groups every template menu shows, This book and More templates, and the defaults New
// scene uses with no template picked: a folder's, then the book's (docs/templates/README.md,
// “Template menus” and “Defaults”).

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

const text = (page: Page) => page.getByRole('textbox', { name: /^Text of/ })
const title = (page: Page) => page.getByRole('textbox', { name: 'Scene title' })
const outline = (page: Page) => page.getByRole('navigation', { name: 'Outline' })
const outlineScene = (page: Page, name: string) =>
  outline(page).getByRole('link', { name: new RegExp(`^${name},`) })

/** Another app writes a file of the project. */
const outside = (page: Page, id: string, path: string, change: string | [string, string]) =>
  page.evaluate(
    ([id, path, change]) =>
      (
        window as unknown as {
          __shiroOutside: (
            id: string,
            p: string,
            t: string | ((old: string) => string),
          ) => Promise<void>
        }
      ).__shiroOutside(
        id,
        path,
        typeof change === 'string' ? change : (old) => old.replace(change[0], change[1]),
      ),
    [id, path, change] as const,
  )

const FOG = `---
template: scene
name: Harbour fog
---

> Where is the fog thickest?
`

/** The open scene's menu, at New scene from a template. */
async function fromTemplateMenu(page: Page) {
  await page.getByRole('button', { name: 'Scene options' }).click()
  await page.getByTestId('from-template').click()
}

/** More templates, folded: its row unfolds it in place, the menu staying open. */
async function openMore(page: Page, by: 'mouse' | 'keyboard' = 'mouse') {
  const row = page.getByTestId('more-templates')
  await expect(row).toHaveAttribute('aria-expanded', 'false')
  if (by === 'mouse') await row.click()
  else {
    await row.focus()
    await page.keyboard.press('Enter')
  }
  await expect(row).toHaveAttribute('aria-expanded', 'true')
}

/** The middle of a thing on the screen. */
async function middle(page: Page, testid: string) {
  const box = (await page.getByTestId(testid).boundingBox())!
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

/**
 * The pointer from New scene from a template straight to More templates, across the scene menu's
 * rows, in `steps` moves `gap` ms apart, as a hand moves a mouse; then a click there.
 */
async function aimAtMore(page: Page, steps: number, gap: number) {
  const from = await middle(page, 'from-template')
  const to = await middle(page, 'more-templates')
  await page.mouse.move(from.x, from.y)
  for (let i = 1; i <= steps; i++) {
    await page.mouse.move(
      from.x + ((to.x - from.x) * i) / steps,
      from.y + ((to.y - from.y) * i) / steps,
    )
    await page.waitForTimeout(gap)
  }
  await page.mouse.down()
  await page.mouse.up()
}

/** New scene, with no template picked, from the open scene's menu. */
async function newScene(page: Page) {
  await page.getByRole('button', { name: 'Scene options' }).click()
  await page
    .getByRole('menuitem', { name: /^New scene/ })
    .first()
    .click()
}

/** A folder's New scenes here use…, from its menu in the Write outline. */
async function folderUses(page: Page, folder: string, choice: string) {
  await outline(page).hover()
  await outline(page).getByText(folder, { exact: true }).click({ button: 'right' })
  await page.getByTestId('menu-folder-template').click()
  await page.getByRole('menuitemradio', { name: choice }).click()
}

/** A new Romance, open in Write at a scene: six scene templates of its own. */
async function romanceInWrite(page: Page) {
  await page.goto('/#/')
  await page.getByTestId('new-project-card').click()
  const titlePage = page.getByTestId('new-project-page')
  await titlePage.getByLabel('Title').fill('Salt Marsh')
  await titlePage.getByRole('radio', { name: /From a template/ }).click()
  await titlePage.getByTestId('create-go').click()
  await titlePage.getByRole('radio', { name: /^Fiction/ }).click()
  await expect(titlePage.locator('.rack')).toHaveClass(/landed/)
  await titlePage.locator('[data-cover="romance"]').click()
  await expect(titlePage.getByTestId('create-go')).toHaveText('Set up the book')
  await titlePage.getByTestId('create-go').click()
  await expect(titlePage).toHaveAttribute('data-step', 'setup')
  // The setup's last look starts the book.
  await lastLook(titlePage)
  await titlePage.getByTestId('create-go').click()
  await expect(page).toHaveURL(/\/board/)
  await page.goto(page.url().replace(/\/board.*$/, '/write'))
  await outline(page).hover()
  await outline(page)
    .getByRole('link', { name: /, Chapter \d+, / })
    .first()
    .click()
  await expect(title(page)).toBeVisible()
}

test('a Romance offers its own templates first, the others folded under More templates', async ({
  page,
}) => {
  await romanceInWrite(page)

  // This book: the templates the Romance came with, Meet cute among them.
  await fromTemplateMenu(page)
  const book = page.locator('[data-group="book"]')
  await expect(book.filter({ hasText: 'Meet cute' })).toBeVisible()
  await expect(page.getByRole('menuitem', { name: 'Letter' })).toBeHidden()
  // More templates is folded: Shiro's own for any book, and none of This book's again.
  await openMore(page)
  const more = page.locator('[data-group="more"]')
  await expect(more.filter({ hasText: 'Letter' })).toBeVisible()
  await expect(more.filter({ hasText: 'Meet cute' })).toHaveCount(0)

  // Taking one copies it into the book: it is in This book from then on.
  await more.filter({ hasText: 'Letter' }).click()
  await expect(title(page)).toHaveValue('Letter')
  await expect((await scenePlan(page)).getByTestId('tip-row').first()).toContainText(
    'Who is writing, and to whom?',
  )
  await fromTemplateMenu(page)
  await expect(book.filter({ hasText: 'Letter' })).toBeVisible()
  await openMore(page, 'keyboard')
  await expect(more.filter({ hasText: 'Letter' })).toHaveCount(0)
})

test('More templates is in reach of the mouse on a straight path, slow or coarse', async ({
  page,
}) => {
  await romanceInWrite(page)
  const row = page.getByTestId('more-templates')
  // Straight from the submenu's row, over the scene menu's rows: in a few coarse moves, and slowly,
  // over a second. The submenu stays open on the way and the click unfolds the row.
  const paces: [steps: number, gap: number][] = [
    [8, 40],
    [40, 25],
  ]
  for (const [steps, gap] of paces) {
    await fromTemplateMenu(page)
    await aimAtMore(page, steps, gap)
    await expect(row).toHaveAttribute('aria-expanded', 'true')
    await expect(page.locator('[data-group="more"]').filter({ hasText: 'Letter' })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('menu')).toHaveCount(0)
  }
  // In one jump, as a click from elsewhere moves it.
  await fromTemplateMenu(page)
  await openMore(page)
})

test('a book with no templates of its own has More templates open', async ({ page }) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await expect(text(page)).toBeVisible()
  await fromTemplateMenu(page)
  await expect(page.getByTestId('more-templates')).toHaveCount(0)
  await expect(page.locator('[data-group="book"]')).toHaveCount(0)
  await expect(page.locator('[data-group="more"]').filter({ hasText: 'Letter' })).toBeVisible()
})

test('a chapter set to use a scene template makes its new scenes from it, in Write and on the Board', async ({
  page,
}) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0201')
  await expect(text(page)).toBeVisible()
  await outside(page, 'sample', 'Templates/Scenes/harbour-fog.md', FOG)
  await folderUses(page, 'Chapter 2', 'Harbour fog')

  // Write: New scene, no template picked, after a scene of Chapter 2.
  await newScene(page)
  // A template that is only the default does not name the scene: it is numbered like any other
  // (docs/specs/2026-11-22-scene-names.md, "Which mode applies", 3).
  await expect(title(page)).toHaveValue('')
  await expect(title(page)).toHaveAttribute('placeholder', /^\d+$/)
  await expect((await scenePlan(page)).getByTestId('tip-row').first()).toContainText(
    'Where is the fog thickest?',
  )

  // The Board: a card typed into Chapter 2's column.
  await page.goto('/#/p/sample/board')
  await page.getByRole('button', { name: 'New scene in Chapter 2' }).click()
  await page.getByRole('textbox', { name: 'Title of the new scene in Chapter 2' }).fill('Fog bank')
  await page.keyboard.press('Enter')
  await page.goto('/#/p/sample/write?scene=SAMPLE0201')
  await outlineScene(page, 'Fog bank').click()
  await expect(title(page)).toHaveValue('Fog bank')
  await expect((await scenePlan(page)).getByTestId('tip-row').first()).toContainText(
    'Where is the fog thickest?',
  )

  // The book's default clears it: a plain scene again.
  await folderUses(page, 'Chapter 2', 'The book’s default')
  await newScene(page)
  await expect(title(page)).not.toHaveValue(/Harbour fog|Fog bank/)
  await expect((await scenePlan(page)).getByTestId('tip-row')).toHaveCount(0)
})

test('the book’s default scene template makes New scene with none picked', async ({ page }) => {
  // The book's default, as Settings › Book › Templates saves it, before the book opens.
  await page.goto('/#/')
  await expect(page.getByTestId('new-project-card')).toBeVisible()
  await outside(page, 'sample', 'Templates/Scenes/harbour-fog.md', FOG)
  await outside(page, 'sample', '.shiro/project.json', [
    '{',
    '{"template_defaults":{"scene":"harbour-fog"},',
  ])
  await page.evaluate(() => (location.hash = '#/p/sample/write?scene=SAMPLE0101'))
  await expect(text(page)).toBeVisible()
  // Marked Default in the menu, first in This book.
  await fromTemplateMenu(page)
  const first = page.locator('[data-group="book"]').first()
  await expect(first).toHaveAttribute('data-default', 'true')
  await expect(first).toContainText('Harbour fog')
  await expect(first).toContainText('Default')
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')

  await newScene(page)
  // A template that is only the default does not name the scene: it is numbered like any other
  // (docs/specs/2026-11-22-scene-names.md, "Which mode applies", 3).
  await expect(title(page)).toHaveValue('')
  await expect(title(page)).toHaveAttribute('placeholder', /^\d+$/)
  await expect((await scenePlan(page)).getByTestId('tip-row').first()).toContainText(
    'Where is the fog thickest?',
  )
})

test('World › New entry opens on the book’s default for the kind, the others beside it', async ({
  page,
}) => {
  await page.goto('/#/')
  await expect(page.getByTestId('new-project-card')).toBeVisible()
  await outside(
    page,
    'sample',
    'Templates/World/harbour-hand.md',
    `---
template: entry
name: Harbour hand
kind: character
fields:
  tide: Which tide do they work?
---
`,
  )
  await outside(page, 'sample', '.shiro/project.json', [
    '{',
    '{"template_defaults":{"entry":{"character":"harbour-hand"}},',
  ])
  await page.evaluate(() => (location.hash = '#/p/sample/world'))
  await newInWorld(page, 'Character')
  const start = page.getByTestId('entry-start')
  // The default is the first door, and the one chosen: a name and Enter use it.
  const first = start.getByRole('radio').first()
  await expect(first).toContainText('Harbour hand')
  await expect(first).toHaveAttribute('aria-checked', 'true')
  await expect(start.getByRole('radio', { name: /^Blank/ })).toBeVisible()
  await start.getByTestId('entry-start-name').fill('Yann')
  await start.getByTestId('entry-start-name').press('Enter')
  await expect(start).toBeHidden()
  await expect(page.locator('[data-field="tide"]').getByRole('textbox')).toHaveAttribute(
    'placeholder',
    'Which tide do they work?',
  )
})
