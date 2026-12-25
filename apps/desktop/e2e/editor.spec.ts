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

test('Mod-F finds in the scene: matches highlighted, counted, stepped through', async ({
  page,
}) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await expect(text(page)).toBeFocused()
  await page.keyboard.press(`${mod}+f`)
  const bar = page.getByTestId('find-bar')
  await expect(bar).toBeVisible()
  await bar.getByRole('searchbox', { name: 'Find' }).fill('the')
  await expect(page.getByTestId('find-count')).toContainText(/of \d+/)
  expect(await page.locator('.search-match').count()).toBeGreaterThan(1)
  await page.keyboard.press('Enter')
  await expect(page.locator('.search-match.current')).toHaveCount(1)
  await page.keyboard.press('Escape')
  await expect(bar).toBeHidden()
  await expect(text(page)).toBeFocused()
})

test('the find bar’s buttons have tooltips: name, what it does, and whether it is on', async ({
  page,
}) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await expect(text(page)).toBeFocused()
  await page.keyboard.press(`${mod}+f`)
  const bar = page.getByTestId('find-bar')
  const tooltip = page.getByTestId('tooltip')
  const matchCase = bar.getByRole('button', { name: 'Match case' })
  await matchCase.hover()
  await expect(tooltip).toContainText('Match case')
  await expect(tooltip).toContainText('Rose, not rose')
  await expect(tooltip).toContainText('Off')
  await matchCase.click()
  await expect(tooltip).toBeHidden()
  await bar.getByRole('button', { name: 'Whole words' }).hover()
  await matchCase.hover()
  await expect(tooltip).toContainText('On')
  await bar.getByRole('button', { name: 'Close find' }).hover()
  await expect(tooltip).toContainText('Esc')
})

test('the find bar’s Replace opens the replace row, and its options show when they are on', async ({
  page,
}) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await expect(text(page)).toBeFocused()
  await page.keyboard.press(`${mod}+f`)
  const bar = page.getByTestId('find-bar')
  const whole = bar.getByRole('button', { name: 'Whole words' })
  await whole.click()
  await expect(whole).toHaveAttribute('aria-pressed', 'true')
  const toggle = bar.getByRole('button', { name: 'Replace', expanded: false })
  await toggle.click()
  await expect(bar.getByRole('button', { name: 'Replace', expanded: true })).toBeVisible()
  await expect(bar.getByRole('textbox', { name: 'Replace with' })).toBeVisible()
})

test('the find bar hands its words and options to the project’s find and replace', async ({
  page,
}) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await expect(text(page)).toBeFocused()
  await page.keyboard.press(`${mod}+f`)
  const bar = page.getByTestId('find-bar')
  await bar.getByRole('searchbox', { name: 'Find' }).fill('Rousse')
  await bar.getByRole('button', { name: 'Match case' }).click()
  await bar.getByRole('button', { name: 'Replace', expanded: false }).click()
  await bar.getByRole('textbox', { name: 'Replace with' }).fill('Roussel')
  const project = bar.getByRole('button', { name: 'In the project' })
  await project.hover()
  await expect(page.getByTestId('tooltip')).toContainText('Find and replace in the project')
  await project.click()
  const sheet = page.getByRole('dialog', { name: 'Find and replace' })
  await expect(sheet.getByRole('textbox', { name: 'Find' })).toHaveValue('Rousse')
  await expect(sheet.getByRole('textbox', { name: 'Replace with' })).toHaveValue('Roussel')
  await expect(sheet.getByRole('checkbox', { name: 'Match case' })).toBeChecked()
  await expect(sheet.getByRole('status')).toContainText(/\d+ matches in \d+ documents/)
})

test('the selection toolbar formats: bold, italic, link', async ({ page }) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await text(page).locator('p').first().dblclick()
  const bar = page.getByRole('toolbar', { name: 'Shiro' })
  await bar.getByRole('button', { name: 'Bold' }).click()
  await expect(text(page).locator('strong').first()).toBeVisible()
  await expect(bar.getByRole('button', { name: 'Bold' })).toHaveAttribute('aria-pressed', 'true')
})

test('the selection toolbar turns paragraphs into a quote, lists and back to text', async ({
  page,
}) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  const first = text(page).locator('p').first()
  await first.dblclick()
  const bar = page.getByRole('toolbar', { name: 'Shiro' })
  const style = (name: string) => bar.getByRole('menuitemradio', { name, exact: true })
  const trigger = bar.getByTestId('block-styles')

  // The button names the style; its menu hangs under the bar, the formatting still in view.
  await expect(trigger).toHaveText('Text')
  await trigger.click()
  await expect(style('Text')).toHaveAttribute('aria-checked', 'true')
  await expect(bar.getByRole('button', { name: 'Bold' })).toBeVisible()
  await style('Quote').click()
  await expect(text(page).locator('blockquote')).toHaveCount(1)
  await expect(bar.getByRole('menu')).toHaveCount(0)
  await expect(trigger).toHaveText('Quote')

  // A quote turned into a list leaves the quote; its bullet shows.
  await trigger.click()
  await expect(style('Quote')).toHaveAttribute('aria-checked', 'true')
  await style('Bulleted list').click()
  await expect(text(page).locator('blockquote')).toHaveCount(0)
  const ul = text(page).locator('ul')
  await expect(ul).toHaveCount(1)
  await expect(ul).toHaveCSS('list-style-type', 'disc')

  await trigger.click()
  await style('Numbered list').click()
  await expect(text(page).locator('ol')).toHaveCSS('list-style-type', 'decimal')

  await trigger.click()
  await style('Task list').click()
  await expect(text(page).locator('li[data-task]')).toHaveCount(1)

  // The ticked style only closes the menu; Escape does too.
  await trigger.click()
  await style('Task list').click()
  await expect(bar.getByRole('menu')).toHaveCount(0)
  await expect(text(page).locator('li[data-task]')).toHaveCount(1)
  await trigger.click()
  await trigger.press('Escape')
  await expect(bar.getByRole('menu')).toHaveCount(0)

  // Text takes it back to plain paragraphs.
  await trigger.click()
  await style('Text').click()
  await expect(text(page).locator('li')).toHaveCount(0)
  await expect(text(page).locator('blockquote')).toHaveCount(0)
})

test('text put over several paragraphs that start on a World name takes no underline', async ({
  page,
}) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0301')
  await expect(text(page)).toBeFocused()
  // The name is drawn with a line under it, which the browser would give the new text.
  await expect(text(page).locator('.mention').first()).toHaveText('Mara')
  // As dictation or a phone's keyboard gives it: no key is pressed.
  await page.keyboard.press(`${mod}+a`)
  await page.keyboard.insertText('Mara reached the harbour.')
  await page.keyboard.press('Enter')
  await page.keyboard.insertText('Rain came in sideways.')
  await expect(text(page).locator('p')).toHaveText([
    'Mara reached the harbour.',
    'Rain came in sideways.',
  ])
  await expect(text(page).locator('u')).toHaveCount(0)
  // A letter composed with a dead key, over the whole text again.
  await page.keyboard.press(`${mod}+a`)
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Input.imeSetComposition', { text: '^', selectionStart: 1, selectionEnd: 1 })
  await cdp.send('Input.insertText', { text: 'Ê' })
  await page.keyboard.type('tre.')
  await expect(text(page).locator('p')).toHaveText(['Être.'])
  await expect(text(page).locator('u')).toHaveCount(0)
})

test('a click on the count steps through words, the book’s words and characters, characters, reading time, pages and nothing', async ({
  page,
}) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  const cycle = page.getByTestId('word-count-cycle')
  await expect(cycle).toHaveText(/^[\d,]+ words?$/)
  const num = async () => Number((await cycle.textContent())!.replace(/\D/g, ''))
  const sceneWords = await num()
  // Then the whole book: its words, more than the scene's, counted as they are typed, and its
  // characters.
  await cycle.click()
  await expect(cycle).toHaveText(/^[\d,]+ words? in the book$/)
  const bookWords = await num()
  expect(bookWords).toBeGreaterThan(sceneWords)
  await text(page).press('ControlOrMeta+End')
  await page.keyboard.type(' Three more words.')
  await expect.poll(num).toBe(bookWords + 3)
  await cycle.click()
  await expect(cycle).toHaveText(/^[\d,]+ characters? in the book$/)
  const bookChars = await num()
  expect(bookChars).toBeGreaterThan(bookWords * 3)
  await text(page).press('ControlOrMeta+End')
  await page.keyboard.type(' Go.')
  await expect.poll(num).toBe(bookChars + 4)
  await cycle.click()
  await expect(cycle).toHaveText(/^[\d,]+ characters?$/)
  await cycle.click()
  await expect(cycle).toHaveText(/^[\d,]+ characters? without spaces$/)
  await cycle.click()
  await expect(cycle).toHaveText(/^\d+ min read$/)
  await cycle.click()
  await expect(cycle).toHaveText(/^About \d+ pages?$/)
  await cycle.click()
  await expect(cycle).toHaveText('')
  await expect(cycle).toHaveAccessibleName(/^Count hidden\. Click to show words$/)
  // Remembered: it comes back as it was left.
  await page.reload()
  await expect(page.getByTestId('word-count-cycle')).toHaveAccessibleName(/^Count hidden/)
  await page.getByTestId('word-count-cycle').click()
  await expect(page.getByTestId('word-count-cycle')).toHaveText(/^[\d,]+ words?$/)
})

test('the save state, the word count and the mode show under the text, and the sprint timer in the header', async ({
  page,
}) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  const count = page.getByTestId('word-count')
  // The count in the middle with its unit and nothing else (no target here), the mode at the right.
  // The sprint timer is in the header, before Display and Focus.
  await expect(count.getByTestId('word-count-cycle')).toHaveText(/^[\d,]+ words?$/)
  await expect(count.locator('.middle').getByRole('button')).toHaveCount(1)
  await expect(count.locator('.target-ring')).toHaveCount(0)
  await expect(count.getByRole('button', { name: 'Writing sprint' })).toHaveCount(0)
  const tools = page.locator('.sheet-header button')
  // At rest the sprint is in Focus's menu, the ⌄ right after Focus.
  await expect(
    page.locator('.sheet-header').getByRole('button', { name: 'Writing sprint' }),
  ).toHaveCount(0)
  const names = await tools.evaluateAll((bs) => bs.map((b) => b.getAttribute('aria-label')))
  // How the text looks is in Settings, not on a button here.
  expect(names).not.toContain('Display')
  expect(names.indexOf('More for Focus')).toBe(names.indexOf('Focus mode') + 1)
  await expect(count.getByTestId('mode-menu')).toBeVisible()
  await expect(text(page)).toBeFocused()
  await text(page).press('End')
  await page.keyboard.type(' More words.')
  // The save state sits under the text, at its left end, in words that stay.
  const status = count.getByTestId('save-status')
  await expect(status).toHaveAttribute('data-word-save', 'saved', { timeout: 5000 })
  await expect(page.locator('.sheet-header').getByTestId('save-status')).toHaveCount(0)
  await expect(status.locator('.label')).toHaveText('Saved')
  await page.waitForTimeout(3500)
  await expect(status.locator('.label')).toHaveClass(/shown/)
  await status.hover()
  const tip = page.getByTestId('tooltip')
  await expect(tip).toContainText('Shiro saves a second after you stop typing.')
  await expect(tip).toContainText(/Last saved at \d/)
})

test('a scene with inline code and a fence opens whole and keeps them', async ({ page }) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await text(page).press(`${mod}+End`)
  await page.keyboard.type(' Use `ls` here.')
  await expect(text(page).locator('code').first()).toHaveText('ls')
})
