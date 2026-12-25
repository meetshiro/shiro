import { expect, test, type Page } from '@playwright/test'

// Making a scene or a chapter from where the writer is: the + after the
// pager's dots on the book's last scene, a typed scene break, Start a chapter here, and the keys.

const mod = process.platform === 'darwin' ? 'Meta' : 'Control'

function asView(page: Page, view: 'book' | 'scene') {
  return page.addInitScript((v) => {
    if (sessionStorage.getItem('seeded')) return
    localStorage.setItem(
      'shiro.ui',
      JSON.stringify({ editor: { view: v, viewChosen: true, outline: 'tree' } }),
    )
    sessionStorage.setItem('seeded', '1')
  }, view)
}

const sceneId = (page: Page) => new URL(page.url().replace('/#/', '/')).searchParams.get('scene')

test('the last scene offers a + after the dots, and New scene opens one after it', async ({
  page,
}) => {
  await asView(page, 'scene')
  await page.goto('/#/p/sample/write?scene=SAMPLE0401')
  const nav = page.getByTestId('scene-stepper')
  await expect(nav.locator('.group i')).toHaveCount(9)
  await expect(nav.getByTestId('step-next')).toHaveCount(0)
  const add = nav.getByTestId('step-new')
  await expect(add).toHaveAccessibleName('New scene, chapter or part')
  await add.click()
  const menu = page.getByTestId('step-new-menu')
  await expect(menu.getByTestId('step-new-chapter')).toContainText('New chapter after this one')
  await expect(menu.getByTestId('step-new-part')).toBeVisible()
  // A chapter's only scene: a chapter already starts there.
  await expect(menu.getByTestId('step-start-chapter')).toHaveCount(0)
  await menu.getByTestId('step-new-scene').click()
  await expect(page).not.toHaveURL(/scene=SAMPLE0401/)
  await expect(nav.locator('.group i')).toHaveCount(10)
  await expect(nav.getByTestId('step-prev')).toBeVisible()
  // Only the last scene has it: the one before now leads on to the new one.
  await nav.getByTestId('step-prev').click()
  await expect(page).toHaveURL(/scene=SAMPLE0401/)
  await expect(nav.getByTestId('step-new')).toHaveCount(0)
  await expect(nav.getByTestId('step-next')).toBeVisible()
})

test('a middle scene has no +', async ({ page }) => {
  await asView(page, 'scene')
  await page.goto('/#/p/sample/write?scene=SAMPLE0201')
  await expect(page.getByTestId('step-next')).toBeVisible()
  await expect(page.getByTestId('step-new')).toHaveCount(0)
})

test('*** on its own line and Enter starts a new scene; Undo keeps it as text', async ({
  page,
}) => {
  await asView(page, 'scene')
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  const nav = page.getByTestId('scene-stepper')
  const text = page.getByRole('textbox', { name: /^Text of/ })
  await expect(nav.locator('.group i')).toHaveCount(9)
  // Between the first paragraph and the rest: the caret at the end of the first paragraph (End
  // only reaches the end of its visual line).
  await text.locator('p').first().click()
  await text
    .locator('p')
    .first()
    .evaluate((p) => {
      const r = document.createRange()
      r.selectNodeContents(p)
      r.collapse(false)
      document.getSelection()!.removeAllRanges()
      document.getSelection()!.addRange(r)
    })
  // The editor reads the caret a frame after it moved.
  await page.waitForTimeout(200)
  await page.keyboard.press('Enter')
  await page.keyboard.type('***')
  await page.keyboard.press('Enter')
  await expect(page.getByText('New scene from the break.')).toBeVisible()
  await expect(page).not.toHaveURL(/scene=SAMPLE0101/)
  await expect(nav.locator('.group i')).toHaveCount(10)
  await expect(text).not.toContainText('***')

  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(page).toHaveURL(/scene=SAMPLE0101/)
  await expect(nav.locator('.group i')).toHaveCount(9)
  await expect(text).toContainText('***')
})

test('*** on a scene’s first line stays a break inside the scene', async ({ page }) => {
  await asView(page, 'scene')
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  const text = page.getByRole('textbox', { name: /^Text of/ })
  await text.locator('p').first().click()
  await page.keyboard.press(`${mod}+Home`)
  await page.keyboard.press('Enter')
  await page.keyboard.press('ArrowUp')
  await page.keyboard.type('***')
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/scene=SAMPLE0101/)
  await expect(page.getByTestId('scene-stepper').locator('.group i')).toHaveCount(9)
})

test('Start a chapter here, from the outline’s menu: the scene and the rest of its chapter', async ({
  page,
}) => {
  await asView(page, 'scene')
  await page.goto('/#/p/sample/write?scene=SAMPLE0202')
  const outline = page.getByRole('navigation', { name: 'Outline' })
  await expect(outline.getByText('Chapter 4').first()).toBeVisible()
  await expect(outline.getByText('Chapter 5')).toHaveCount(0)
  await outline.locator('[data-scene="SAMPLE0202"]').first().click({
    button: 'right',
  })
  await page.getByTestId('menu-start-chapter').click()
  await expect(page.getByTestId('notice').getByText(/Chapter 3 starts at/)).toBeVisible()
  await expect(outline.getByText('Chapter 5').first()).toBeVisible()
  // The scene stays open, in its new chapter: Chapter 2 keeps one scene.
  await expect(page).toHaveURL(/scene=SAMPLE0202/)
  const groups = page.getByTestId('scene-stepper').locator('.group')
  await expect(groups).toHaveCount(5)
  await expect(groups.nth(1).locator('i')).toHaveCount(1)
  await expect(groups.nth(2).locator('i')).toHaveCount(2)
})

test('the slash menu offers Start a chapter here past a chapter’s first scene', async ({
  page,
}) => {
  await asView(page, 'scene')
  await page.goto('/#/p/sample/write?scene=SAMPLE0102')
  const text = page.getByRole('textbox', { name: /^Text of/ })
  await text.click()
  await page.keyboard.press(`${mod}+End`)
  await page.keyboard.press('Enter')
  await page.keyboard.type('/start chap')
  const list = page.getByRole('listbox')
  await expect(list.getByText('Start a chapter here')).toBeVisible()
  await page.keyboard.press('Enter')
  await expect(page.getByTestId('notice').getByText(/Chapter 2 starts at/)).toBeVisible()
  await expect(page.getByTestId('scene-stepper').locator('.group')).toHaveCount(5)
})

test('⌥⌘N makes a chapter after this one; ⇧⌘Enter splits at the caret', async ({ page }) => {
  await asView(page, 'scene')
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  const nav = page.getByTestId('scene-stepper')
  const text = page.getByRole('textbox', { name: /^Text of/ })
  await text.locator('p').first().click()
  await page.keyboard.press('End')
  await page.keyboard.press(`${mod}+Shift+Enter`)
  await expect(page).not.toHaveURL(/scene=SAMPLE0101/)
  await expect(nav.locator('.group i')).toHaveCount(10)
  const split = sceneId(page)

  await page.keyboard.press(`${mod}+Alt+n`)
  await expect(page).not.toHaveURL(new RegExp(`scene=${split}`))
  await expect(nav.locator('.group')).toHaveCount(5)
  await expect(nav.locator('.group i')).toHaveCount(11)
  await expect(nav.locator('.group').nth(1).locator('i.on')).toHaveCount(1)
})
