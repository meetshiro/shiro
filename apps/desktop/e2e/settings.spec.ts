import { expect, test, type Page } from '@playwright/test'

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
const mod = process.platform === 'darwin' ? 'Meta' : 'Control'
const shown = (keys: string) => (process.platform === 'darwin' ? `⌘ ${keys}` : `Ctrl ${keys}`)

test('the page settings in Appearance change the manuscript in Write', async ({ page }) => {
  await page.goto('/#/settings/appearance?from=sample')
  await page.getByRole('slider', { name: 'Text size' }).fill('24')
  await page.getByRole('radio', { name: 'Indented' }).click()
  await page.getByTestId('font-write').click()
  await page.getByRole('radio', { name: 'Figtree' }).click()
  await expect(page.getByTestId('editor-preview')).toHaveCSS('font-size', '24px')

  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  const ms = page.locator('.manuscript')
  await expect(ms).toHaveCSS('font-size', '24px')
  await expect(ms).toHaveCSS('font-family', /Figtree/)
  await expect(ms.locator('p + p').first()).not.toHaveCSS('text-indent', '0px')
})

test('with smart typography off, quotes and dashes stay as typed', async ({ page }) => {
  await page.goto('/#/settings/editor?from=sample')
  await page.getByRole('switch', { name: 'Smart typography' }).click()
  await expect(page.getByRole('switch', { name: 'Dashes' })).toBeDisabled()

  await page.goto('/#/p/sample/write?scene=SAMPLE0303')
  await text(page).click()
  await page.keyboard.type('"Low" -- yes...')
  await expect(text(page)).toContainText('"Low" -- yes...')
})

test('Focus can dim the paragraphs around the one being written', async ({ page }) => {
  await page.goto('/#/settings/editor?from=sample')
  await page.getByRole('switch', { name: 'Dim other paragraphs' }).click()
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await text(page).locator('p').first().click()
  await page.getByRole('button', { name: 'Focus mode' }).click()
  await expect(text(page).locator('p').first()).toHaveCSS('opacity', '1')
  await expect(text(page).locator('p').nth(1)).toHaveCSS('opacity', '0.3')
  await page.keyboard.press('Escape')
  await expect(text(page).locator('p').nth(1)).toHaveCSS('opacity', '1')
})

test('reading aids set the manuscript in a legible font with more space', async ({ page }) => {
  await page.goto('/#/settings/appearance?from=sample')
  await page.getByTestId('font-write').click()
  await page.getByRole('radio', { name: 'OpenDyslexic' }).click()
  await page
    .getByRole('radiogroup', { name: 'Letter spacing' })
    .getByRole('radio', { name: 'Wider' })
    .click()
  await page
    .getByRole('radiogroup', { name: 'Word spacing' })
    .getByRole('radio', { name: 'Wide', exact: true })
    .click()
  const preview = page.getByTestId('editor-preview')
  await expect(preview).toHaveCSS('font-family', /OpenDyslexic/)
  await expect(preview).toHaveCSS('letter-spacing', '2.28px')

  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  const ms = page.locator('.manuscript')
  await expect(ms).toHaveCSS('font-family', /OpenDyslexic/)
  await expect(ms).toHaveCSS('letter-spacing', '2.28px')
  await expect(ms).toHaveCSS('word-spacing', '3.04px')
  expect(await page.evaluate(() => document.fonts.check('19px OpenDyslexic'))).toBe(true)
})

test('the line ruler follows the caret while the text has focus', async ({ page }) => {
  await page.goto('/#/settings/editor?from=sample')
  await page.getByRole('switch', { name: 'Line ruler' }).click()
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  const ruler = page.getByTestId('line-ruler')
  // Opening a scene puts the caret in its text; without focus, there is no ruler.
  await expect(text(page)).toBeVisible()
  await text(page).evaluate((el) => (el as HTMLElement).blur())
  await expect(ruler).toBeHidden()
  const first = text(page).locator('p').first()
  await first.click({ position: { x: 4, y: 4 } })
  await expect(ruler).toBeVisible()
  const top = async () => (await ruler.boundingBox())!.y
  await expect.poll(top).toBeCloseTo((await first.boundingBox())!.y, -1)
  // Down line by line through the first paragraph (its line count depends on the font), then into
  // the next one.
  const lines = await first.evaluate((el) =>
    Math.round(el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight)),
  )
  for (let i = 0; i < lines; i++) await page.keyboard.press('ArrowDown')
  await expect.poll(top).toBeCloseTo((await text(page).locator('p').nth(1).boundingBox())!.y, -1)
  await text(page).evaluate((el) => (el as HTMLElement).blur())
  await expect(ruler).toBeHidden()
})

test('high contrast and a tint derive from Paper and from Ink', async ({ page }) => {
  await page.goto('/#/settings/appearance?from=sample')
  await page
    .getByRole('radiogroup', { name: 'Contrast' })
    .getByRole('radio', { name: 'High' })
    .click()
  await page.getByRole('radio', { name: 'Cream' }).click()
  const html = page.locator('html')
  await expect(html).toHaveAttribute('data-contrast', 'high')
  await expect(html).toHaveAttribute('data-tint', 'cream')
  const sheet = page.locator('section.sheet')
  await expect(sheet).toHaveCSS('background-color', 'rgb(251, 242, 220)')
  await expect(sheet).toHaveCSS('color', 'rgb(0, 0, 0)')

  await page.locator('[data-theme-choice="ink"]').click()
  await expect(sheet).toHaveCSS('background-color', 'rgb(35, 32, 26)')
  await expect(sheet).toHaveCSS('color', 'rgb(255, 255, 255)')

  await page.getByRole('radio', { name: 'None' }).click()
  await page
    .getByRole('radiogroup', { name: 'Contrast' })
    .getByRole('radio', { name: 'Standard' })
    .click()
  await expect(html).not.toHaveAttribute('data-tint', /.*/)
  await expect(sheet).toHaveCSS('background-color', 'rgb(23, 23, 26)')
})

test('the avatar menu changes the theme, fonts, size and spacing', async ({ page }) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  const ms = page.locator('.manuscript')
  // No Aa in Write's header or the chat's any more: it all sits in the avatar's menu.
  await expect(page.getByTestId('display-button')).toHaveCount(0)
  await page.getByTestId('account-button').click()
  const menu = page.getByTestId('account-menu')
  await menu.locator('[data-theme-choice="ink"]').click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'ink')
  await expect(menu.getByTestId('account-text-page')).toContainText('Write and World')
  await menu.getByTestId('account-text-page').click()
  const card = page.getByTestId('display-card')

  await card.getByTestId('display-font').click()
  await page.getByRole('radio', { name: 'Literata' }).click()
  await expect(ms).toHaveCSS('font-family', /Literata/)
  await card.getByTestId('display-size').fill('22')
  await expect(ms).toHaveCSS('font-size', '22px')
  await card
    .getByRole('radiogroup', { name: 'Line spacing' })
    .getByRole('radio', { name: 'Loose' })
    .click()
  await expect(ms).toHaveCSS('line-height', '44px')

  // Revise and Read can set the text in another face, to read it back fresh.
  await card.getByTestId('display-revise-font').click()
  await page
    .getByRole('radiogroup', { name: 'Font in Revise and Read' })
    .getByRole('radio', { name: 'Atkinson Hyperlegible' })
    .click()
  await expect(ms).toHaveCSS('font-family', /Literata/)
  await page.keyboard.press('Escape')
  await page.getByTestId('mode-menu').click()
  await page.getByTestId('posture-read').click()
  await expect(ms).toHaveCSS('font-family', /Atkinson Hyperlegible/)
})

test('the chat and World take their own text from the avatar menu', async ({ page }) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  const chatSize = () =>
    page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue('--chat-size').trim(),
    )
  // Cmd+Alt+D in the chat opens the menu on the chat's text; it keeps its own size and font.
  await expect(page.getByTestId('chat-display-button')).toHaveCount(0)
  await page.getByTestId('shiro-panel').getByRole('textbox').first().click()
  await page.keyboard.press(`${mod}+Alt+d`)
  const card = page.getByTestId('display-card')
  await expect(card).toHaveAttribute('data-place', 'chat')
  await expect(card.getByTestId('display-place')).toHaveText('Text in the chat')
  await expect(card.getByTestId('display-reset')).toHaveCount(0)
  await card.getByTestId('display-larger').click()
  await card.getByTestId('display-larger').click()
  await expect(card.getByTestId('display-sample')).toHaveCSS('font-size', '16px')
  expect(await chatSize()).toContain('16px')
  await card.getByTestId('display-chat-font').click()
  await page.getByRole('radio', { name: 'Lora' }).click()
  await expect(card.getByTestId('display-sample')).toHaveCSS('font-family', /Lora/)
  // The manuscript is not touched.
  await expect(page.locator('.manuscript')).toHaveCSS('font-size', '19px')
  // Reset puts the chat back as it was.
  await card.getByTestId('display-reset').click()
  await expect(card.getByTestId('display-sample')).toHaveCSS('font-size', '14px')
  // The menu's other row sets Write from here.
  await page.getByTestId('account-text-page').click()
  await expect(card).toHaveAttribute('data-place', 'page')
  await card.getByTestId('display-size').fill('24')
  await expect(page.locator('.manuscript')).toHaveCSS('font-size', '24px')
  await page.keyboard.press('Escape')
  await expect(card).toHaveCount(0)

  // World's notes follow Write, set from the same row.
  await page.goto('/#/p/sample/world?entry=SAMPLEW001')
  const notes = page.locator('.entry .notes-text').first()
  await expect(notes).toHaveCSS('font-size', '24px')
  await page.getByTestId('account-button').click()
  await page.getByTestId('account-text-page').click()
  await expect(card.getByTestId('display-place')).toHaveText('Text in Write and World')
  await card
    .getByRole('radiogroup', { name: 'Line spacing' })
    .getByRole('radio', { name: 'Loose' })
    .click()
  await expect(notes).toHaveCSS('line-height', '48px')
  await page.keyboard.press('Escape')
  await page.keyboard.press(`${mod}+=`)
  await expect(notes).toHaveCSS('font-size', '26px')
})

test('the theme flips from the keyboard and from Cmd+K', async ({ page }) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  const html = page.locator('html')
  await expect(page.locator('.manuscript')).toBeVisible()
  await page.keyboard.press(`${mod}+Alt+l`)
  await expect(html).toHaveAttribute('data-theme', 'ink')
  await page.keyboard.press(`${mod}+k`)
  await page.keyboard.type('Theme: Paper')
  await page.keyboard.press('Enter')
  await expect(html).toHaveAttribute('data-theme', 'paper')
})

test('Appearance holds Ink depth, a paper page in Ink, the interface size and motion', async ({
  page,
}) => {
  await page.goto('/#/settings/appearance?from=sample')
  const html = page.locator('html')
  await page.locator('[data-theme-choice="ink"]').click()
  await page
    .getByRole('radiogroup', { name: 'Ink depth' })
    .getByRole('radio', { name: 'True black' })
    .click()
  await expect(html).toHaveAttribute('data-depth', 'black')
  await expect(page.locator('section.sheet')).toHaveCSS('background-color', 'rgb(0, 0, 0)')
  await page.getByRole('switch', { name: 'Paper page in Ink' }).click()
  await page
    .getByRole('radiogroup', { name: 'Interface size' })
    .getByRole('radio', { name: '110%' })
    .click()
  await expect(html).toHaveCSS('zoom', '1.1')
  await page.getByRole('switch', { name: 'Reduce motion' }).click()
  await expect(html).toHaveAttribute('data-motion', 'reduce')

  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  const column = page.locator('.write[data-page="paper"] .ms > .column')
  await expect(column).toHaveCSS('background-color', 'rgb(255, 255, 255)')
  // The text keeps its size on screen, whatever the interface size: 19px over a zoom of 1.1.
  await expect(page.locator('.manuscript')).toHaveCSS('font-size', /^17\.2\d*px$/)
})

test('Shortcuts lists every command with its keys', async ({ page }) => {
  await page.goto('/#/settings/shortcuts?from=sample')
  const row = page.locator('[data-shortcut="palette"]')
  await expect(row.locator('kbd')).toHaveText(/^(⌘ K|Ctrl K)$/)
  await expect(page.locator('[data-shortcut="lens-3"]')).toContainText('Go to World or Research')
  await expect(page.locator('[data-shortcut="leave-focus"]')).toContainText('Esc')
  await expect(page.locator('[data-shortcut="bold"]')).toContainText('Fixed')
  await expect(page.locator('[data-shortcut="bold"]').getByRole('button')).toHaveCount(0)
  await expect(page.getByTestId('shortcuts-reset-all')).toBeDisabled()
})

test('a command takes new keys, and the old ones stop working', async ({ page }) => {
  await page.goto('/#/settings/shortcuts?from=sample')
  await page.getByRole('button', { name: /^Change the keys for Search and commands/ }).click()
  const change = page.locator('[data-shortcut="palette"] button.keys')
  await expect(change).toHaveText('Press the new keys')
  await expect(page.getByTestId('shortcuts-said')).toHaveText(
    /Press the new keys for Search and commands/,
  )
  // Keys with no modifier would type text.
  await page.keyboard.press('p')
  await expect(page.locator('.refused')).toContainText('so the keys do not type text')
  await page.keyboard.press(`${mod}+Shift+p`)
  await expect(page.locator('[data-shortcut="palette"] kbd')).toHaveText(
    process.platform === 'darwin' ? '⌘ ⇧ P' : 'Ctrl Shift P',
  )
  await expect(page.getByTestId('shortcuts-said')).toHaveText(/Search and commands is now/)
  await expect(change).toBeFocused()

  await page.goto('/#/p/sample/write')
  await expect(text(page).first()).toBeVisible()
  await page.keyboard.press(`${mod}+k`)
  await expect(page.getByRole('dialog', { name: 'Search and commands' })).toHaveCount(0)
  await page.keyboard.press(`${mod}+Shift+p`)
  await expect(page.getByRole('dialog', { name: 'Search and commands' })).toBeVisible()
})

test('keys another command has are asked about, then moved', async ({ page }) => {
  await page.goto('/#/settings/shortcuts?from=sample')
  await page.getByRole('button', { name: /^Change the keys for Save now/ }).click()
  await page.keyboard.press(`${mod}+k`)
  const ask = page.locator('.ask')
  await expect(ask).toHaveText(`${shown('K')} is already the shortcut for Search and commands.`)
  await page.getByRole('button', { name: 'Use here instead' }).click()
  await expect(page.locator('[data-shortcut="save"] kbd')).toHaveText(shown('K'))
  await expect(page.locator('[data-shortcut="palette"]')).toContainText('None')
  await expect(page.getByTestId('shortcuts-said')).toHaveText(
    `Save now is now ${shown('K')}. Search and commands has no shortcut now.`,
  )

  // Text keys are refused outright.
  await page.getByRole('button', { name: /^Change the keys for Focus mode/ }).click()
  await page.keyboard.press(`${mod}+b`)
  await expect(page.locator('.refused')).toContainText('is Bold in Write')
  await page.keyboard.press('Escape')
  await expect(page.locator('[data-shortcut="focus"] kbd')).toHaveText(
    process.platform === 'darwin' ? '⌘ ⇧ F' : 'Ctrl Shift F',
  )

  await page.getByTestId('shortcuts-reset-all').click()
  await expect(page.locator('[data-shortcut="palette"] kbd')).toHaveText(shown('K'))
  await expect(page.locator('[data-shortcut="save"] kbd')).toHaveText(shown('S'))
  await expect(page.getByTestId('shortcuts-said')).toHaveText(
    'Every shortcut is back to its default.',
  )
})

test('VoiceOver’s keys are asked about first', async ({ page }) => {
  test.skip(process.platform !== 'darwin', 'Control-Option is VoiceOver’s on a Mac only')
  await page.goto('/#/settings/shortcuts?from=sample')
  await page.getByRole('button', { name: /^Change the keys for Save now/ }).click()
  await page.keyboard.press('Control+Alt+s')
  await expect(page.locator('.ask')).toContainText('VoiceOver also uses ⌃ ⌥ S')
  await page.getByRole('button', { name: 'Use anyway' }).click()
  await expect(page.locator('[data-shortcut="save"]')).toContainText(
    'VoiceOver also uses these keys.',
  )
})

test('Use AI switches AI off from Overview and Privacy, and Privacy opens the AI use report', async ({
  page,
}) => {
  await page.goto('/#/settings/ai?from=sample')
  const reach = (name: string) =>
    page.getByRole('radiogroup', { name: 'Use AI' }).getByRole('radio', { name })
  await expect(reach('Everywhere')).toHaveAttribute('aria-checked', 'true')
  await reach('Chat only').click()
  await expect(reach('Chat only')).toHaveAttribute('aria-checked', 'true')
  await expect(page.getByText('No other AI anywhere.')).toBeVisible()
  await reach('Off').click()
  await expect(reach('Off')).toHaveAttribute('aria-checked', 'true')
  await expect(page.getByText('AI is off in every project.')).toBeVisible()
  await page.goto('/#/settings/privacy?from=sample')
  await expect(page.getByText('Shiro collects no usage data')).toBeVisible()
  await expect(reach('Off')).toHaveAttribute('aria-checked', 'true')
  await reach('Everywhere').click()
  await expect(reach('Everywhere')).toHaveAttribute('aria-checked', 'true')
  await page.goto('/#/settings/tasks?from=sample')
  await expect(page.getByRole('radiogroup', { name: 'Use AI' })).toHaveCount(0)
  await page.goto('/#/settings/privacy?from=sample')
  await page.getByRole('button', { name: 'Open the AI use report' }).click()
  await expect(page).toHaveURL(/#\/p\/sample\/publish\?section=aiReport/)
})

test('Overview holds the switch on and off, and with AI off Shiro AI keeps only it', async ({
  page,
}) => {
  await page.goto('/#/settings/ai?from=sample')
  const row = (id: string) => page.locator(`.nav-row[data-section="${id}"]`)
  // On: Overview first, the switch alone.
  for (const id of ['ai', 'providers', 'tasks', 'skills']) await expect(row(id)).toHaveCount(1)
  await expect(row('ai')).toContainText('Overview')
  const reach = (name: string) =>
    page.getByRole('radiogroup', { name: 'Use AI' }).getByRole('radio', { name })
  await expect(page.getByRole('radiogroup', { name: 'Use AI' })).toBeVisible()
  await expect(page.getByTestId('ai-off-gives')).toHaveCount(0)
  // Providers no longer carries the switch.
  await page.goto('/#/settings/providers?from=sample')
  await expect(page.getByRole('radiogroup', { name: 'Use AI' })).toHaveCount(0)
  await page.goto('/#/settings/ai?from=sample')
  await reach('Off').click()
  // No requests were made on this device, so Requests goes with the others.
  for (const id of ['providers', 'tasks', 'skills', 'history']) await expect(row(id)).toHaveCount(0)
  await expect(row('ai')).toHaveCount(1)
  await expect(page.getByTestId('ai-off-gives')).toContainText('You choose the models')
  // A link to a hidden page lands on the switch, and a search for a model still finds it.
  for (const hidden of ['skills', 'providers', 'keys']) {
    await page.goto(`/#/settings/${hidden}?from=sample`)
    await expect(page).toHaveURL(/\/settings\/ai/)
  }
  await page.getByRole('searchbox', { name: 'Search settings' }).fill('Anthropic')
  await expect(row('ai')).toHaveCount(1)
  await page.getByRole('searchbox', { name: 'Search settings' }).fill('')
  await reach('Everywhere').click()
  for (const id of ['providers', 'tasks', 'skills', 'history']) await expect(row(id)).toHaveCount(1)
  await expect(page.getByTestId('ai-off-gives')).toHaveCount(0)
})

test('with AI off, Requests stays while there are past requests', async ({ page }) => {
  await page.addInitScript(() => {
    const at = new Date().toISOString()
    const call = {
      id: 'c1',
      at,
      source: 'local',
      model: 'qwen',
      task: 'chat',
      input: 10,
      output: 5,
    }
    localStorage.setItem('shiro.aiHistory', JSON.stringify([{ call }]))
    localStorage.setItem('shiro.ai', JSON.stringify({ off: true }))
  })
  await page.goto('/#/settings/ai?from=sample')
  await expect(
    page.getByRole('radiogroup', { name: 'Use AI' }).getByRole('radio', { name: 'Off' }),
  ).toHaveAttribute('aria-checked', 'true')
  await expect(page.locator('.nav-row[data-section="history"]')).toHaveCount(1)
  await expect(page.locator('.nav-row[data-section="skills"]')).toHaveCount(0)
})

test('each provider shows its own mark, and Custom keeps the key', async ({ page }) => {
  await page.goto('/#/settings/keys')
  for (const id of ['openrouter', 'anthropic', 'openai', 'google', 'replicate', 'fal'])
    await expect(page.locator(`[data-provider="${id}"] .provider-logo`)).toHaveCount(1)
  await expect(page.locator('[data-provider="custom"] .provider-logo')).toHaveCount(0)
  await expect(page.locator('[data-provider="custom"] .lucide-key-round')).toHaveCount(1)
})
