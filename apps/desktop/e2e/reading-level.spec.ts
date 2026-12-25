import { expect, test } from '@playwright/test'
import { boardView } from './board'
import { pickOption } from './select'

const mod = process.platform === 'darwin' ? 'Meta' : 'Control'

test.beforeEach(async ({ page }) => {
  // Nothing here needs Shiro Cloud: any request to it fails the spec.
  await page.route('**/api.meetshiro.com/**', (r) => r.abort())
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

const HARD =
  'Notwithstanding considerable institutional resistance, the administration systematically implemented comprehensive organisational restructuring initiatives, fundamentally transforming departmental responsibilities.'

test('the Board shows each chapter’s reading level against the readers’ band', async ({ page }) => {
  // Chapter 1 becomes hard to read.
  await page.goto('/#/p/sample/write?scene=SAMPLE0102')
  const text = page.getByRole('textbox', { name: /^Text of/ })
  await expect(text).toContainText('The ferry smelled of tar')
  await text.click()
  await page.keyboard.press(`${mod}+a`)
  await page.keyboard.press('Backspace')
  await page.keyboard.insertText(Array(8).fill(HARD).join(' '))

  await page.goto('/#/p/sample/board')
  await boardView(page, 'Charts')
  await pickOption(page.getByRole('combobox', { name: 'View' }), { label: 'Reading level' })
  const reading = page.getByTestId('board-reading')
  await expect(page.getByTestId('reading-whole')).toHaveText(
    /^The whole text reads at (Grade \d+|College|Post-graduate), /,
  )

  const chart = page.getByTestId('reading-chart')
  await expect(chart.locator('caption')).toHaveText(
    'Reading level by chapter, against your readers’ level, Grade 9 or lower',
  )
  const row = (title: string) => chart.locator('tr.chapter', { hasText: title })
  await expect(row('Chapter 1')).toHaveAttribute('data-level', 'hard')
  await expect(row('Chapter 1')).toContainText('Too hard')
  await expect(row('Chapter 3')).toHaveAttribute('data-level', 'good')
  await expect(row('Chapter 3')).toContainText('Right level')
  await expect(row('Chapter 4')).toContainText('Not enough text')
  await expect(page.getByTestId('reading-drifts')).toContainText(
    /Chapter 1 reads at .+, above your readers \(Grade 9 or lower\)\./,
  )

  // Scenes show under their chapter; a scene's name opens it in Write.
  await expect(chart.locator('tr.scene')).toHaveCount(0)
  await reading.getByRole('button', { name: 'Show scenes' }).click()
  await expect(chart.locator('tr.scene[data-scene="SAMPLE0102"]')).toHaveAttribute(
    'data-level',
    'hard',
  )
  await expect(chart.locator('tr.scene[data-scene="SAMPLE0201"]')).toContainText('Not enough text')
  await chart.getByRole('button', { name: 'Salt Flats' }).click()
  await expect(page).toHaveURL(/\/write\?scene=SAMPLE0101/)

  // A chapter's name opens its page in Write.
  await page.goBack()
  await boardView(page, 'Charts')
  await pickOption(page.getByRole('combobox', { name: 'View' }), { label: 'Reading level' })
  await chart.getByRole('button', { name: 'Chapter 3', exact: true }).click()
  await expect(page).toHaveURL(/scope=chapter/)
})

test('a scene card shows its reading grade, until the Cards menu leaves it off', async ({
  page,
}) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0102')
  const text = page.getByRole('textbox', { name: /^Text of/ })
  await expect(text).toContainText('The ferry smelled of tar')
  await text.click()
  await page.keyboard.press(`${mod}+a`)
  await page.keyboard.press('Backspace')
  await page.keyboard.insertText(Array(8).fill(HARD).join(' '))

  await page.goto('/#/p/sample/board')
  const card = page.locator('[data-scene="SAMPLE0102"]').getByTestId('card-grade')
  await expect(card).toHaveClass(/hard/)
  await expect(card).toHaveAttribute('title', /above your readers \(Grade 9 or lower\)\./)
  // A scene too short to measure shows no grade.
  await expect(page.locator('[data-scene="SAMPLE0201"]').getByTestId('card-grade')).toHaveCount(0)

  await page.getByTestId('cards-menu').click()
  await page.getByRole('menuitemcheckbox', { name: 'Reading level' }).click()
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('card-grade')).toHaveCount(0)
})
