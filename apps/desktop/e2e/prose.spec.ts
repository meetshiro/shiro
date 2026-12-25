import { expect, test, type Page } from '@playwright/test'
import { pickOption } from './select'
import { openPart, closePart } from './drawer'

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
const panel = (page: Page) => page.getByTestId('prose-panel')
const card = (page: Page, rule: string) => panel(page).locator(`[data-card="${rule}"]`)
/** A check's chip: its accessible name is the whole count, as "2 adverbs." */
const chip = (page: Page, rule: string) => panel(page).locator(`[data-chip="${rule}"]`)
/** The ⋯ in the drawer header, Prose settings…, then All settings… for the full dialog. */
async function openSettings(page: Page) {
  await page.getByTestId('prose-more').click()
  await page.getByTestId('prose-quick-open').click()
  await page.getByTestId('prose-all-settings').click()
}

async function write(page: Page, paragraphs: string[]) {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await expect(text(page)).toContainText('The flats ran white')
  await text(page).click()
  await page.keyboard.press(`${mod}+a`)
  await page.keyboard.press('Backspace')
  for (const [i, p] of paragraphs.entries()) {
    if (i) await page.keyboard.press('Enter')
    await page.keyboard.insertText(p)
  }
}

test('the prose report grades the scene, highlights what it finds and steps through it', async ({
  page,
}) => {
  await write(page, [
    'She walked slowly to the door. The letter was written by Tom. It was very cold.',
    '"Come here," she whispered. He smiled sadly.',
  ])
  await page.getByTestId('scene-page-toggle').click()
  await openPart(page, 'prose')
  await expect(panel(page)).toBeVisible()
  await expect(page.getByTestId('prose-grade')).toHaveText(/^Grade \d+$/)
  await expect(chip(page, 'adverb')).toHaveAccessibleName('2 adverbs.')
  await expect(chip(page, 'passive')).toHaveAccessibleName('1 use of the passive voice.')
  await expect(chip(page, 'filler')).toHaveAccessibleName('1 weakener.')
  await expect(chip(page, 'tag')).toHaveAccessibleName('1 dialogue tag other than said.')
  // The chart colours the sentences of the checks that are lit.
  await expect(panel(page).locator('.lengths rect.marked')).not.toHaveCount(0)
  await expect(text(page).locator('.prose-adverb')).toHaveText(['slowly', 'sadly'])
  await expect(text(page).locator('.prose-passive')).toHaveText('was written')
  await expect(text(page).locator('.prose-adverb').first()).toHaveAttribute('title', 'Adverb')

  // A chip opens its check's card. Next goes from one adverb to the other, and round again.
  await chip(page, 'adverb').click()
  await expect(chip(page, 'adverb')).toHaveAttribute('aria-expanded', 'true')
  const next = card(page, 'adverb').getByRole('button', { name: 'Next: adverbs' })
  await next.click()
  await expect(text(page).locator('.prose-current')).toHaveText('slowly')
  await expect(card(page, 'adverb')).toContainText('1 of 2')
  await expect(page.getByTestId('prose-reading-line')).toBeAttached()
  await next.click()
  await expect(text(page).locator('.prose-current')).toHaveText('sadly')

  // The eye hides a check's highlights; a card explains its rule.
  await card(page, 'adverb').getByRole('button', { name: 'Highlight adverbs' }).click()
  await expect(text(page).locator('.prose-adverb')).toHaveCount(0)
  await chip(page, 'passive').click()
  await expect(card(page, 'adverb')).toHaveCount(0)
  await expect(card(page, 'passive')).toContainText('Saying who acts')

  // Typing again: the report follows.
  await text(page).press(`${mod}+End`)
  await page.keyboard.insertText(' The cake was eaten.')
  await expect(chip(page, 'passive')).toHaveAccessibleName('2 uses of the passive voice.')

  await closePart(page)
  await expect(panel(page)).toBeHidden()
  await expect(text(page).locator('.prose-mark')).toHaveCount(0)
})

test('the linguistic focus fades all but dialogue, or all but one check', async ({ page }) => {
  await write(page, ['"Come quickly," she said. He walked slowly to the boat.'])
  await page.getByTestId('scene-page-toggle').click()
  await openPart(page, 'prose')
  await expect(chip(page, 'adverb')).toHaveAccessibleName('2 adverbs.')
  await pickOption(page.getByTestId('prose-focus'), 'dialogue')
  await expect(text(page)).toHaveClass(/prose-focus/)
  const kept = () => text(page).locator('.prose-keep').allTextContents()
  await expect.poll(async () => (await kept()).join('')).toBe('"Come quickly,"')
  await pickOption(page.getByTestId('prose-focus'), 'adverb')
  await expect(text(page).locator('.prose-keep')).toHaveText(['quickly', 'slowly'])
  // English is read with a part-of-speech tagger: nouns, verbs and adjectives can be kept.
  await pickOption(page.getByTestId('prose-focus'), 'verb')
  await expect.poll(kept).toEqual(['Come', 'said', 'walked'])
  await pickOption(page.getByTestId('prose-focus'), '')
  await expect(text(page)).not.toHaveClass(/prose-focus/)
})

test('thresholds and word lists are the project’s', async ({ page }) => {
  await write(page, ['The ferry was late. It was somehow colder than the night before.'])
  await page.getByTestId('scene-page-toggle').click()
  await openPart(page, 'prose')
  // Checks with nothing found are named in one quiet line, without a chip.
  await expect(chip(page, 'filler')).toHaveCount(0)
  await expect(panel(page).getByTestId('prose-nothing').first()).toContainText('weakeners')

  // The quick settings under the ⋯ turn a check off at once.
  await page.getByTestId('prose-more').click()
  await page.getByTestId('prose-quick-open').click()
  await expect(page.getByTestId('prose-quick-adverb')).toHaveAttribute('aria-checked', 'true')
  await page.getByTestId('prose-quick-adverb').click()
  await expect(page.getByTestId('prose-quick-adverb')).toHaveAttribute('aria-checked', 'false')
  await page.getByTestId('prose-all-settings').click()
  const dialog = page.getByRole('dialog', { name: 'Prose settings' })
  await expect(dialog.getByRole('checkbox', { name: 'adverbs' })).not.toBeChecked()
  await dialog.getByTestId('prose-list-filler').fill('somehow')
  await dialog.getByTestId('prose-save').click()
  await expect(dialog).toBeHidden()
  await expect(chip(page, 'filler')).toHaveAccessibleName('1 weakener.')
  await expect(chip(page, 'adverb')).toHaveCount(0)
  await expect(panel(page).getByTestId('prose-nothing').first()).not.toContainText('adverbs')

  // Saved in the project: the settings open with them.
  await openSettings(page)
  await expect(dialog.getByTestId('prose-list-filler')).toHaveValue('somehow')
  await expect(dialog.getByRole('checkbox', { name: 'adverbs' })).not.toBeChecked()
})

test('a passage ignored here stays quiet, and comes back from the settings', async ({ page }) => {
  await write(page, ['She walked slowly. He walked slowly too.'])
  await page.getByTestId('scene-page-toggle').click()
  await openPart(page, 'prose')
  await expect(chip(page, 'adverb')).toHaveAccessibleName('2 adverbs.')
  await chip(page, 'adverb').click()
  await card(page, 'adverb').getByRole('button', { name: 'Next: adverbs' }).click()
  await card(page, 'adverb').getByTestId('prose-ignore').click()
  await expect(chip(page, 'adverb')).toHaveAccessibleName('1 adverb.')
  await expect(card(page, 'adverb')).toContainText('1 adverb.')
  await expect(panel(page)).toContainText('1 passage ignored here.')
  await expect(text(page).locator('.prose-adverb')).toHaveCount(1)

  // Editing elsewhere keeps it ignored; editing its sentence brings it back.
  await text(page).press(`${mod}+End`)
  await page.keyboard.insertText(' The end.')
  await expect(panel(page)).toContainText('1 passage ignored here.')
  await page.getByTestId('prose-more').click()
  await page.getByTestId('prose-forget').click()
  await expect(chip(page, 'adverb')).toHaveAccessibleName('2 adverbs.')
})

test('the book’s readers set the level the report aims at, until the writer sets their own', async ({
  page,
}) => {
  await page.goto('/#/p/sample/publish?section=book')
  const hint = page.getByTestId('book-audience-hint')
  await expect(hint).toContainText('Grade 9 or lower')
  await pickOption(page.getByTestId('book-audience'), 'middle-grade')
  await expect(hint).toContainText('Grade 3 to Grade 6')

  await write(page, [
    'The ferry was late again, and the harbour master, who had waited since dawn, considered the consequences of an unprecedented delay.',
  ])
  await page.getByTestId('scene-page-toggle').click()
  await openPart(page, 'prose')
  await expect(panel(page)).toContainText('Aim for Grade 6 or lower.')

  // A target typed in the prose settings wins, and the Book page says so.
  await openSettings(page)
  const dialog = page.getByRole('dialog', { name: 'Prose settings' })
  await expect(dialog.getByTestId('prose-targetGrade')).toHaveValue('6')
  await dialog.getByTestId('prose-targetGrade').fill('8')
  await dialog.getByTestId('prose-save').click()
  await expect(panel(page)).toContainText('Aim for Grade 8 or lower.')

  await page.goto('/#/p/sample/publish?section=book')
  await expect(hint).toContainText('your own reading level')
  await page.getByTestId('book-follow-readers').click()
  await expect(hint).toContainText('Grade 3 to Grade 6')
})

test('words rare for the readers are told from a word list, on this device', async ({ page }) => {
  await write(page, ['The dog ran home through the pernicious fog.'])
  await page.getByTestId('scene-page-toggle').click()
  await openPart(page, 'prose')
  await expect(chip(page, 'rare')).toHaveAccessibleName('1 word rare for your readers.')
  // Off in the text until its chip is clicked: the chip lights it and opens its card.
  await expect(text(page).locator('.prose-rare')).toHaveCount(0)
  await chip(page, 'rare').click()
  await expect(card(page, 'rare')).toBeVisible()
  await expect(text(page).locator('.prose-rare')).toHaveText('pernicious')
  await expect(text(page).locator('.prose-rare')).toHaveAttribute('title', 'Rare for your readers')
  // A novel for adults: no acronyms, strong language or Easy Read checks.
  await expect(chip(page, 'acronym')).toHaveCount(0)
  await expect(chip(page, 'language')).toHaveCount(0)
  await expect(chip(page, 'easyread')).toHaveCount(0)
  await expect(panel(page)).not.toContainText('acronyms')
})

test('a long text draws a bar for each run of sentences, not one per sentence', async ({
  page,
}) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await expect(text(page)).toContainText('The flats ran white')
  await text(page).click()
  await page.keyboard.press(`${mod}+a`)
  await page.keyboard.press('Backspace')
  // About 1,200 sentences, pasted at once.
  const md = Array.from(
    { length: 400 },
    (_, i) => `Mara waited by the rail ${i}. The tide turned. She went aboard without a word.`,
  ).join('\n\n')
  await text(page).evaluate((el, md) => {
    const dt = new DataTransfer()
    dt.setData('text/plain', md)
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true }))
  }, md)
  await page.getByTestId('scene-page-toggle').click()
  await openPart(page, 'prose')
  await expect(page.getByTestId('prose-grade')).toBeVisible()
  const bars = panel(page).locator('.lengths rect')
  await expect(bars).toHaveCount(134)
  await expect(bars.first().locator('title')).toHaveText(
    'Sentences 1 to 9: the longest has 6 words',
  )
  await closePart(page)
})

test('opened from a scene in the whole book, the report reads that scene alone', async ({
  page,
}) => {
  const words = async () => {
    const row = panel(page)
      .locator('.stats dt', { hasText: /^Words$/ })
      .locator('xpath=..')
    return Number(await row.locator('dd [data-value]').getAttribute('data-value'))
  }
  await page.goto('/#/p/sample/write?scene=SAMPLE0102')
  await expect(text(page)).toBeVisible()
  await page.getByTestId('scene-page-toggle').click()
  await openPart(page, 'prose')
  await expect(page.getByTestId('prose-grade')).toBeVisible()
  const alone = await words()
  expect(alone).toBeGreaterThan(0)
  await closePart(page)

  await page.goto('/#/p/sample/write?scene=SAMPLE0102&scope=book')
  await expect(text(page).first()).toContainText('The flats ran white')
  await openPart(page, 'prose')
  await expect(page.getByTestId('prose-grade')).toBeVisible()
  await expect.poll(words).toBe(alone)
  await closePart(page)
})
