import { expect, test, type Page } from '@playwright/test'
import { expectValue, optionLabels, pickOption } from './select'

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

const book = (page: Page) => page.getByRole('textbox', { name: 'Text of The Ferry' })
const alt = (page: Page, name: string) =>
  page.getByRole('textbox', { name: `Text of ${name}, an alternative of The Ferry` })
const panel = (page: Page) => page.getByTestId('alternatives-panel')
const card = (page: Page, name: string) =>
  panel(page).getByTestId('alternative').filter({ hasText: name })
/** One of a card's actions in its ⋯ menu. */
async function more(page: Page, name: string, action: string) {
  await card(page, name).getByTestId('alternative-more').click()
  await page.getByTestId(action).click()
}
const startFrom = (page: Page, label: RegExp) =>
  panel(page).getByTestId('alternative-from').getByRole('radio', { name: label }).check()

test('a scene keeps alternatives: write in one, put it in the book, switch back, settle', async ({
  page,
}) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0102')
  await expect(page.getByRole('textbox', { name: 'Scene title' })).toHaveValue('The Ferry')
  const original = (await book(page).innerText()).trim()

  // From the scene menu: a new alternative, a copy of the text in the book, opened to write in.
  await page.getByRole('button', { name: 'Scene options' }).click()
  await page.getByTestId('scene-new-alternative').click()
  await panel(page).getByTestId('alternative-name').fill('From the quay')
  await startFrom(page, /Empty page/)
  await panel(page).getByTestId('alternative-create').click()
  await expect(page.getByTestId('alternative-banner')).toContainText(
    'From the quay is not in the book. Original is compiled and counted.',
  )
  await alt(page, 'From the quay').click()
  await page.keyboard.type('Joss watched the ferry come in from the quay, soaked to the bone.')

  // Back to the one in the book: its text is as it was.
  await page.getByRole('button', { name: 'Back to Original' }).click()
  await expect(book(page)).toHaveText(original)
  await expect(card(page, 'Original')).toContainText('In the book')

  // Put the new one in the book from the panel.
  await card(page, 'From the quay').getByTestId('alternative-use').click()
  await expect(book(page)).toContainText('Joss watched the ferry come in from the quay')
  await expect(card(page, 'From the quay')).toContainText('In the book')

  // The scene's Versions list it.
  await page.getByRole('button', { name: 'Scene options' }).click()
  await page.getByRole('menuitem', { name: 'History', exact: true }).click()
  const sheet = page.getByTestId('versions-panel')
  const entry = sheet
    .getByTestId('history-entry')
    .filter({ hasText: 'Put “From the quay” in the book for The Ferry' })
  await expect(entry).toBeVisible()
  await expect(
    sheet.getByTestId('history-entry').filter({ hasText: 'Made the alternative “From the quay”' }),
  ).toBeVisible()

  // Switching back is the alternatives' own business.
  await page.getByRole('button', { name: 'Scene options' }).click()
  await page.getByTestId('scene-alternatives').click()
  await card(page, 'Original').getByTestId('alternative-use').click()
  await expect(book(page)).toHaveText(original)

  // Settle on the one in the book: one text again, the other kept as a snapshot.
  await more(page, 'Original', 'alternative-settle')
  await page.getByTestId('settle-confirm').click()
  await expect(panel(page)).toContainText('Try an alternative of this scene')
  await page.getByRole('button', { name: 'Scene options' }).click()
  await page.getByRole('menuitem', { name: 'History', exact: true }).click()
  await expect(page.getByTestId('versions-panel')).toContainText('From the quay (alternative)')
})

test('putting a take in the book counts the words just typed in it', async ({ page }) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0102')
  await expect(page.getByRole('textbox', { name: 'Scene title' })).toHaveValue('The Ferry')
  await page.getByRole('button', { name: 'Scene options' }).click()
  await page.getByTestId('scene-new-alternative').click()
  await panel(page).getByTestId('alternative-name').fill('Darker')
  await panel(page).getByTestId('alternative-create').click()
  await alt(page, 'Darker').click()
  await page.keyboard.press('ControlOrMeta+End')
  await page.keyboard.type(' Then nothing.')
  // Used before the take's last words were saved: the message counts them, as its card does.
  await card(page, 'Darker').getByTestId('alternative-use').click()
  await expect(card(page, 'Darker')).toContainText('In the book')
  await expect(card(page, 'Darker')).toContainText('25 words')
  await expect(page.getByText('Darker is in the book: 25 words in place of 23.')).toBeVisible()
})

test('an alternative opens beside the text, and the Board counts them', async ({ page }) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0102')
  await expect(page.getByRole('textbox', { name: 'Scene title' })).toHaveValue('The Ferry')
  await page.getByRole('button', { name: 'Scene options' }).click()
  await page.getByTestId('scene-new-alternative').click()
  await panel(page).getByTestId('alternative-name').fill('Darker')
  await panel(page).getByTestId('alternative-create').click()
  await expect(page.getByTestId('alternative-banner')).toBeVisible()
  await page.getByRole('button', { name: 'Back to Original' }).click()

  await more(page, 'Darker', 'alternative-beside')
  const pane = page.getByTestId('beside-pane')
  await expect(pane).toHaveAttribute('data-kind', 'alternative')
  await expect(pane).toContainText('An alternative of The Ferry')
  await expect(alt(page, 'Darker').or(pane.getByRole('textbox'))).toBeVisible()

  await page.goto('/#/p/sample/board')
  await expect(page.getByTestId('card-alternatives')).toHaveText('2')
})

test('in the whole book, an alternative beside the text follows the scene on screen', async ({
  page,
}) => {
  // One named "Darker" on Salt Flats and on The Ferry; none on Night Crossing.
  for (const [id, title] of [
    ['SAMPLE0101', 'Salt Flats'],
    ['SAMPLE0102', 'The Ferry'],
  ] as const) {
    await page.goto(`/#/p/sample/write?scene=${id}`)
    await expect(page.getByRole('textbox', { name: 'Scene title' })).toHaveValue(title)
    await page.getByRole('button', { name: 'Scene options' }).click()
    await page.getByTestId('scene-new-alternative').click()
    await panel(page).getByTestId('alternative-name').fill('Darker')
    await panel(page).getByTestId('alternative-create').click()
    await expect(page.getByTestId('alternative-banner')).toBeVisible()
    await page.getByRole('button', { name: 'Back to Original' }).click()
  }
  await more(page, 'Darker', 'alternative-beside')
  const pane = page.getByTestId('beside-pane')
  await expect(pane).toContainText('An alternative of The Ferry')

  await page.setViewportSize({ width: 1600, height: 900 })
  await page.goto('/#/p/sample/write?scene=SAMPLE0101&scope=book&at=title')
  await page
    .getByRole('complementary', { name: 'Shiro' })
    .getByRole('button', { name: /^Hide Shiro/ })
    .click()
  const text = page.getByRole('textbox', { name: /^Text of/ }).first()
  const scrollTo = (words: string) =>
    text
      .getByText(words)
      .first()
      .evaluate((el) => el.closest('section')!.scrollIntoView({ block: 'start' }))
  await text.getByText('The flats ran white').first().click()

  // On the scene of the one pinned, then on another scene's take of the same name.
  await scrollTo('The ferry smelled of tar')
  await expect(pane.locator('.kind')).toHaveText('An alternative of The Ferry')
  await scrollTo('The flats ran white')
  await expect(pane.locator('.kind')).toHaveText('An alternative of Salt Flats')
  await expect(pane.locator('h2')).toHaveText('Darker')

  // A scene with none: the pane stays, and says so.
  await scrollTo('There was no moon')
  await expect(pane.locator('.kind')).toHaveText('Alternatives of Night Crossing')
  await expect(pane.getByTestId('beside-no-alternative')).toBeVisible()

  // Back up: the alternative again.
  await scrollTo('The ferry smelled of tar')
  await expect(pane.locator('.kind')).toHaveText('An alternative of The Ferry')
})

test('Write opens again on the whole book with a take pinned beside', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  await page.goto('/#/p/sample/write?scene=SAMPLE0102')
  await expect(page.getByRole('textbox', { name: 'Scene title' })).toHaveValue('The Ferry')
  await page.getByRole('button', { name: 'Scene options' }).click()
  await page.getByTestId('scene-new-alternative').click()
  await panel(page).getByTestId('alternative-name').fill('Darker')
  await panel(page).getByTestId('alternative-create').click()
  await expect(page.getByTestId('alternative-banner')).toBeVisible()
  await page.getByRole('button', { name: 'Back to Original' }).click()
  await more(page, 'Darker', 'alternative-beside')
  const pane = page.getByTestId('beside-pane')
  await expect(pane).toContainText('An alternative of The Ferry')

  await page.goto('/#/p/sample/write?scene=SAMPLE0102&scope=book')
  await expect(pane).toBeVisible()
  // Away and back: Write is made again with the scope and the take still pinned.
  await page.locator('button[data-lens="board"]').click()
  await expect(page.locator('button[data-lens="board"]')).toHaveAttribute('aria-current', 'page')
  await page.locator('button[data-lens="write"]').click()
  const text = page.getByRole('textbox', { name: /^Text of/ }).first()
  await expect(text.getByText('The ferry smelled of tar').first()).toBeVisible()
  // The pane draws and follows the scene on screen.
  await expect(pane).toHaveAttribute('data-kind', 'alternative')
  await text
    .getByText('The ferry smelled of tar')
    .first()
    .evaluate((el) => el.closest('section')!.scrollIntoView({ block: 'start' }))
  await expect(pane.locator('.kind')).toHaveText('An alternative of The Ferry')
  expect(errors.filter((e) => /before initialization/.test(e))).toEqual([])
})

test('Publish compiles an alternate edition with the alternatives of one name', async ({
  page,
}) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0102')
  await expect(page.getByRole('textbox', { name: 'Scene title' })).toHaveValue('The Ferry')
  await page.getByRole('button', { name: 'Scene options' }).click()
  await page.getByTestId('scene-new-alternative').click()
  await panel(page).getByTestId('alternative-name').fill('Reader copy')
  await startFrom(page, /Empty page/)
  await panel(page).getByTestId('alternative-create').click()
  await alt(page, 'Reader copy').click()
  await page.keyboard.type('Only the gulls saw the ferry leave.')
  await page.getByRole('button', { name: 'Back to Original' }).click()

  await page.goto('/#/p/sample/publish?section=export')
  const choice = page.getByTestId('compile-alternatives')
  expect(await optionLabels(choice)).toContain('Reader copy, one scene')
  await pickOption(choice, 'Reader copy')
  await expectValue(choice, 'Reader copy')
})

test('a new alternative needs no name, and opens to write in', async ({ page }) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0102')
  await expect(page.getByRole('textbox', { name: 'Scene title' })).toHaveValue('The Ferry')
  await page.getByRole('button', { name: 'Scene options' }).click()
  await page.getByTestId('scene-new-alternative').click()
  const form = page.getByTestId('alternative-new-form')
  // Cancel and Create side by side, Create at the right.
  const cancel = await form.getByRole('button', { name: 'Cancel' }).boundingBox()
  const create = await form.getByTestId('alternative-create').boundingBox()
  expect(Math.abs(cancel!.y - create!.y)).toBeLessThan(2)
  expect(cancel!.x).toBeLessThan(create!.x)
  await expect(form.getByTestId('alternative-name')).toHaveAttribute('placeholder', 'Take 2')
  await form.getByTestId('alternative-create').click()
  await expect(page.getByTestId('alternative-banner')).toContainText('Take 2 is not in the book.')
  await expect(alt(page, 'Take 2')).toBeVisible()
  // The sheet takes the take's tint while it is open.
  await expect(page.locator('.write[data-take="Take 2"]')).toHaveCount(1)
  await page.getByRole('button', { name: 'Back to Original' }).click()
  await expect(page.locator('.write[data-take]')).toHaveCount(0)
})

test('Compare shows a take against the one in the book at once', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 })
  await page.goto('/#/p/sample/write?scene=SAMPLE0102')
  await expect(page.getByRole('textbox', { name: 'Scene title' })).toHaveValue('The Ferry')
  await page.getByRole('button', { name: 'Scene options' }).click()
  await page.getByTestId('scene-new-alternative').click()
  await panel(page).getByTestId('alternative-name').fill('Gulls')
  await startFrom(page, /Empty page/)
  await panel(page).getByTestId('alternative-create').click()
  await alt(page, 'Gulls').click()
  await page.keyboard.type('Only the gulls saw the ferry leave.')
  await page.getByRole('button', { name: 'Back to Original' }).click()

  // From the card in the book: the newest take, without picking anything, beside the text, both
  // open to write in, each marking where it differs from the other.
  await card(page, 'Original').getByTestId('alternative-compare').click()
  const pane = page.getByTestId('beside-pane')
  await expect(pane.getByRole('heading')).toHaveText('Gulls')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  const take = pane.getByRole('textbox')
  await expect(take.locator('.cmp-add').first()).toContainText('Only the gulls')
  await expect(book(page).locator('.cmp-add').first()).toContainText('The ferry smelled')
  // Written into, the take marks its new words too, and the book still holds its own.
  await take.click()
  await page.keyboard.press('ControlOrMeta+End')
  await page.keyboard.type(' The tide turned.')
  await expect(take.locator('.cmp-add').first()).toContainText('The tide turned')
  await expect(book(page)).not.toContainText('The tide turned.')
  // Its controls are in the drawer: inline shows the two as one read-only text, without ticks.
  const drawer = page.getByTestId('compare-in-drawer')
  await expect(drawer.getByRole('combobox', { name: 'Compare with' })).toHaveCount(0)
  await drawer.getByRole('radio', { name: 'Inline' }).click()
  const diff = pane.getByTestId('compare-diff')
  await expect(diff.locator('ins').first()).toContainText('Only the gulls saw the ferry')
  await expect(diff.getByRole('checkbox')).toHaveCount(0)
  await drawer.getByRole('radio', { name: 'Side by side' }).click()
  await expect(diff).toHaveCount(0)
  // Closing it from the drawer clears the marks.
  await drawer.getByTestId('compare-close').click()
  await expect(book(page).locator('.cmp-add')).toHaveCount(0)
})

test('in the whole book, opening a take shows it in its scene and saves into it', async ({
  page,
}) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0102')
  await expect(page.getByRole('textbox', { name: 'Scene title' })).toHaveValue('The Ferry')
  await page.getByRole('button', { name: 'Scene options' }).click()
  await page.getByTestId('scene-new-alternative').click()
  await panel(page).getByTestId('alternative-name').fill('Gulls')
  await startFrom(page, /Empty page/)
  await panel(page).getByTestId('alternative-create').click()
  await page.getByRole('button', { name: 'Back to Original' }).click()

  await page.setViewportSize({ width: 1600, height: 900 })
  await page.goto('/#/p/sample/write?scene=SAMPLE0102&scope=book')
  const text = page.getByRole('textbox', { name: /^Text of/ }).first()
  await expect(text).toContainText('The ferry smelled of tar')
  const ferry = text.locator('section[data-scene]').filter({ hasText: 'The ferry smelled of tar' })
  await ferry.getByText('The ferry smelled of tar').first().click()
  // The drawer is still on Alternatives, now following the scene the caret is in.
  await card(page, 'Gulls').getByTestId('alternative-open').click()

  const take = text.locator('section.alt-take')
  await expect(take).toHaveAttribute('data-alternative', 'Gulls')
  await expect(take.locator('.alt-line')).toContainText('Gulls is not in the book.')
  await expect(text).not.toContainText('The ferry smelled of tar')
  await take.locator('.scene-text').click()
  await page.keyboard.type('Only the gulls saw the ferry leave.')

  // Back to the one in the book: its text is untouched, the take kept what was typed.
  await take.getByRole('button', { name: 'Back to Original' }).click()
  await expect(text).toContainText('The ferry smelled of tar')
  await expect(text).not.toContainText('Only the gulls')
  await card(page, 'Gulls').getByTestId('alternative-open').click()
  await expect(text.locator('section.alt-take')).toContainText(
    'Only the gulls saw the ferry leave.',
  )
})

test('a take open in Write offers no Comment, which it has nowhere to write', async ({ page }) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0102')
  await expect(page.getByRole('textbox', { name: 'Scene title' })).toHaveValue('The Ferry')
  const bar = page.getByRole('toolbar')
  // On the scene in the book, the selection bar has Comment.
  await book(page).locator('p').first().dblclick()
  await expect(bar.getByRole('button', { name: 'Bold' })).toBeVisible()
  await expect(bar.getByRole('button', { name: 'Comment' })).toBeVisible()

  await page.getByRole('button', { name: 'Scene options' }).click()
  await page.getByTestId('scene-new-alternative').click()
  await panel(page).getByTestId('alternative-create').click()
  await alt(page, 'Take 2').click()
  await page.keyboard.type('Joss watched the ferry come in.')
  await alt(page, 'Take 2').locator('p').first().dblclick()
  // On a take, the bar keeps to the text: comments are on the scene in the book.
  await expect(bar.getByRole('button', { name: 'Bold' })).toBeVisible()
  await expect(bar.getByRole('button', { name: 'Comment' })).toHaveCount(0)
})
