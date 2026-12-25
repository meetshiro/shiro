import { expect, test, type Page } from '@playwright/test'

const mod = process.platform === 'darwin' ? 'Meta' : 'Control'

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
const blur = (page: Page) =>
  page.evaluate(() => {
    ;(document.activeElement as HTMLElement | null)?.blur()
    window.getSelection()?.removeAllRanges()
  })

test('letters typed with nothing focused go back to the scene, where the caret was', async ({
  page,
}) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await expect(text(page)).toBeFocused()
  await page.keyboard.press(`${mod}+Home`)
  await page.keyboard.type('Zq ')
  await blur(page)
  await expect(text(page)).not.toBeFocused()
  await page.keyboard.type('Yv ')
  await expect(text(page)).toBeFocused()
  await expect(text(page)).toContainText('Zq Yv ')
  // The landing glows once.
  await expect(page.getByTestId('stray-landed')).toHaveCount(1)
})

test('shortcuts keep their keys with a button focused', async ({ page }) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await expect(text(page)).toBeFocused()
  const before = await text(page).textContent()
  const button = page.getByRole('button', { name: /^Focus/ }).first()
  await button.focus()
  await page.keyboard.press(`${mod}+k`)
  await expect(page.getByRole('combobox', { name: 'Search and commands' })).toHaveValue('')
  await page.keyboard.press('Escape')
  await expect(text(page)).toHaveText(before ?? '')
})

test('after typing in Ask Shiro, stray letters go to the chat box', async ({ page }) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await expect(text(page)).toBeFocused()
  const panel = page.getByRole('complementary', { name: 'Shiro' })
  const seal = page.getByTestId('shiro-toggle')
  await expect(seal.or(panel).first()).toBeVisible()
  if (await seal.isVisible()) await seal.click()
  const box = panel.getByRole('textbox', { name: /^Ask Shiro/ })
  await expect(box).toBeVisible()
  await box.fill('Why does')
  await blur(page)
  await page.keyboard.type(' Mara')
  await expect(box).toBeFocused()
  await expect(box).toHaveValue('Why does Mara')
})

test('on the Board, with no field, typing opens the search with the letters', async ({ page }) => {
  await page.goto('/#/p/sample/board')
  await expect(page.locator('.shell')).toBeVisible()
  await expect(page.getByRole('textbox', { name: /^Text of/ })).toHaveCount(0)
  await blur(page)
  await page.keyboard.type('Mara')
  const search = page.getByRole('combobox', { name: 'Search and commands' })
  await expect(search).toBeFocused()
  await expect(search).toHaveValue('Mara')
})

/** Opens Ask Shiro beside the scene, and gives its box. */
async function openChat(page: Page) {
  const panel = page.getByRole('complementary', { name: 'Shiro' })
  const seal = page.getByTestId('shiro-toggle')
  await expect(seal.or(panel).first()).toBeVisible()
  if (await seal.isVisible()) await seal.click()
  const box = panel.getByRole('textbox', { name: /^Ask Shiro/ })
  await expect(box).toBeVisible()
  return { panel, box }
}

test('after a click beside the chat box, letters go to the chat, not the scene', async ({
  page,
}) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await expect(text(page)).toBeFocused()
  const { panel, box } = await openChat(page)
  await text(page).focus()
  await page.keyboard.type('Zq ')
  const scene = await text(page).textContent()
  // The empty conversation, well clear of the box.
  await panel.locator('.conversation').click()
  await expect(text(page)).not.toBeFocused()
  await page.keyboard.type('Mara')
  await expect(box).toBeFocused()
  await expect(box).toHaveValue('Mara')
  await expect(text(page)).toHaveText(scene ?? '')
})

test('a press on the margin of the chat box puts the caret in it', async ({ page }) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await expect(text(page)).toBeFocused()
  const { panel, box } = await openChat(page)
  // The box's top margin, above the text.
  const form = panel.locator('form.composer')
  const size = await form.boundingBox()
  await form.click({ position: { x: (size?.width ?? 0) / 2, y: 4 } })
  await expect(box).toBeFocused()
})

test('after chatting, a click outside the chat sends letters back to the scene', async ({
  page,
}) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await expect(text(page)).toBeFocused()
  await page.keyboard.press(`${mod}+Home`)
  await page.keyboard.type('Zq ')
  const { box } = await openChat(page)
  await box.fill('Why does')
  // A press on the page's sheet, outside its text.
  await page.locator('section.sheet').click({ position: { x: 8, y: 8 } })
  await expect(box).not.toBeFocused()
  await page.keyboard.type('Yv ')
  await expect(text(page)).toBeFocused()
  await expect(text(page)).toContainText('Zq Yv ')
  await expect(box).toHaveValue('Why does')
})
