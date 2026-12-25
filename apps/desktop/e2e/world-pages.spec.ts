import { expect, test } from '@playwright/test'
import { newInWorld } from './worldNew'

const SHOTS = process.env.SHIRO_SHOTS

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

test('a diagram page draws its Mermaid block, and its code opens under the drawing', async ({
  page,
}) => {
  await page.goto('/#/p/sample/world')
  await newInWorld(page, 'Diagram')
  const block = page.getByTestId('diagram-block')
  await expect(block.locator('svg')).toBeVisible()
  await expect(block.getByText('House Vey')).toBeVisible()
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/diagram-page.png` })
  await block.getByRole('button', { name: 'Edit the diagram' }).click()
  const code = block.getByRole('textbox', { name: 'Diagram code' })
  await expect(code).toBeFocused()
  await code.press('End')
  await code.pressSequentially('\n  D --> E[The ferry]')
  await expect(block.getByText('The ferry')).toBeVisible()
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/diagram-code.png` })
  await code.press('Escape')
  await expect(code).toBeHidden()
  await expect(block.getByText('The ferry')).toBeVisible()
})

test('a mind map grows from the keyboard, as a map and as an outline', async ({ page }) => {
  await page.goto('/#/p/sample/world')
  await newInWorld(page, 'Mind map')
  const map = page.getByRole('tree', { name: 'New mind map' })
  await expect(map.getByRole('treeitem', { name: 'What if…' })).toBeVisible()
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/mindmap-map.png` })

  await page.getByTestId('mindmap-view-outline').click()
  const outline = page.getByTestId('mindmap-outline')
  const who = outline.getByRole('textbox', { name: 'Idea' }).first()
  await expect(who).toHaveValue('Who')
  await who.press('End')
  await who.press('Enter')
  await page.keyboard.type('[[Mara Vey]]')
  await page.keyboard.press('Tab')
  await page.keyboard.press('Enter')
  await page.keyboard.type('Joss')
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/mindmap-outline.png` })

  await page.getByTestId('mindmap-view-map').click()
  await expect(map.getByRole('treeitem', { name: 'Mara Vey' })).toBeVisible()
  await expect(map.getByRole('treeitem', { name: 'Joss' })).toBeVisible()
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/mindmap-linked.png` })
})

test('a /flowchart in a scene draws, and its code opens on a click', async ({ page }) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0303')
  const text = page.getByRole('textbox', { name: /^Text of/ })
  await text.click()
  await page.keyboard.press('Control+End')
  await page.keyboard.press('Enter')
  await page.keyboard.type('/flowchart')
  await expect(page.getByRole('option', { name: /^Flowchart/ })).toBeVisible()
  await page.keyboard.press('Enter')
  const block = text.locator('.diagram-block')
  await expect(block.locator('.diagram-drawing svg')).toBeVisible()
  await expect(block.locator('.diagram-drawing')).toContainText('House Vey')
  await block.locator('.diagram-drawing').click()
  await expect(block).toHaveClass(/editing/)
  await expect(block.locator('.diagram-code')).toBeVisible()
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/scene-diagram.png` })
})
