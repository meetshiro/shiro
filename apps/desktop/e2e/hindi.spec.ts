import { expect, test, type Page } from '@playwright/test'
import { unicodeToKruti } from '../../../packages/core/src/hindi/legacy'
import { serveDictionaries } from './dictionaries'

// A Hindi novelist's way through Shiro: type Hindi on the keyboard they have, bring in what they
// wrote in Kruti Dev, put right what a proofreader would, and weigh a verse.

async function book(page: Page, editor: Record<string, unknown> = {}) {
  await page.addInitScript(
    (ui) => {
      if (sessionStorage.getItem('seeded')) return
      localStorage.clear()
      localStorage.setItem('shiro.ui', JSON.stringify(ui))
      sessionStorage.setItem('seeded', '1')
    },
    { locale: 'hi', theme: 'paper', editor: { view: 'scene', viewChosen: true, ...editor } },
  )
  await page.goto('/#/')
  await page.getByTestId('new-project-card').click()
  const form = page.getByTestId('new-project-page')
  await form.getByRole('textbox').first().fill('बनारस की शाम')
  await form.getByTestId('create-go').click()
  await page.waitForTimeout(500)
  await form.getByTestId('create-go').click()
  await page.waitForURL(/board|write/)
  await page.goto(page.url().replace(/\/board.*$/, '/write'))
  const text = page.locator('.manuscript').first()
  await expect(text).toBeVisible()
  await text.locator('p').first().click()
  return text
}

const paste = (page: Page, text: string) =>
  page.evaluate((t) => {
    const data = new DataTransfer()
    data.setData('text/plain', t)
    document
      .querySelector('.manuscript')!
      .dispatchEvent(
        new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }),
      )
  }, text)

test('Hindi is typed in Latin letters, with the words to choose from', async ({ page }) => {
  const text = await book(page)
  await page.keyboard.press('ControlOrMeta+Alt+g')
  await page.waitForTimeout(800)
  await page.keyboard.type('mera naam Ram hai. ')
  await expect(text).toHaveText('मेरा नाम राम है।')
  const words = page.getByTestId('hindi-words')
  await page.keyboard.type('ghar')
  await expect(words.getByRole('option').first()).toContainText('घर')
  // A click takes a word, and the caret stays in the text.
  await words.getByRole('option').first().click()
  await expect(words).toHaveCount(0)
  await page.keyboard.type(' shiro')
  await page.keyboard.press('Escape')
  await page.keyboard.type(' ')
  await expect(text).toContainText('घर shiro')
  // Off again, Latin letters are Latin letters.
  await page.keyboard.press('ControlOrMeta+Alt+g')
  await page.keyboard.type('ghar ')
  await expect(text).toContainText('ghar')
})

test('a typist keeps the layout they know', async ({ page }) => {
  const text = await book(page)
  await page.keyboard.type('क')
  await page.keyboard.press('ControlOrMeta+a')
  await page.getByTestId('format-hindi-keys').click()
  const dialog = page.getByTestId('hindi-keys-dialog')
  await dialog.getByTestId('hindi-keys-remington').check()
  await expect(dialog.getByTestId('hindi-chart')).toBeVisible()
  await page.keyboard.press('Escape')
  // The caret is back in the text as it goes, the words still selected.
  await expect(dialog).toHaveCount(0)
  await expect(text).toBeFocused()
  await page.keyboard.type('fgUnh esa fLFkfr')
  await expect(text).toHaveText('हिन्दी में स्थिति')
  await expect(text.locator('p')).toHaveCount(1)
})

test('Kruti Dev text pasted in is read, and copied back out', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  const text = await book(page)
  const said = 'राम ने कहा कि वह घर में है और अभी नहीं आएगा। यह उसके लिए था।'
  await paste(page, unicodeToKruti(said))
  await expect(text).toHaveText(said)
  await page.keyboard.press('Control+End')
  await page.keyboard.press('Enter')
  await page.keyboard.type('/kruti')
  await page.locator('.slash-menu').getByRole('option', { name: 'साइट या प्रेस' }).click()
  const dialog = page.getByTestId('hindi-copy')
  await expect(dialog.getByTestId('hindi-copy-text')).toHaveValue(said)
  await dialog
    .getByTestId('hindi-copy-as')
    .selectOption('kruti')
    .catch(async () => {
      await dialog.getByTestId('hindi-copy-as').click()
      await page.getByRole('option').nth(1).click()
    })
  await dialog.getByTestId('hindi-copy-go').click()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(unicodeToKruti(said))
})

test('a verse is weighed, and the poet has the last word', async ({ page }) => {
  await book(page)
  await paste(page, 'बड़ा हुआ तो क्या हुआ, जैसे पेड़ खजूर।\nपंथी को छाया नहीं, फल लागे अति दूर॥')
  await page.keyboard.press('Control+End')
  await page.keyboard.type(' ')
  await page.keyboard.press('Enter')
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('ControlOrMeta+a')
  await page.getByTestId('format-hindi-verse').click()
  const verse = page.getByTestId('hindi-verse')
  await expect(verse.getByTestId('hindi-metre')).toContainText('दोहा')
  await expect(verse.getByTestId('hindi-matras-0')).toContainText('24')
  await verse.locator('.syllables button').first().click()
  await expect(verse.getByTestId('hindi-matras-0')).toContainText('25')
  await expect(verse.getByTestId('hindi-metre')).not.toContainText('दोहा')
})

test('Hindi spelling is checked once its dictionary is here', async ({ page }) => {
  await serveDictionaries(page)
  const text = await book(page)
  await page.keyboard.type('वह लडका घर नही आया। खिड़कियों से धूप आई।')
  await page.waitForTimeout(1200)
  const back = page.url()
  await page.goto('/#/settings/editor')
  await page.getByTestId('dictionary-hi').getByRole('button').click()
  await expect(page.getByTestId('dictionary-hi').getByRole('status')).toHaveCount(0, {
    timeout: 20_000,
  })
  await page.goto(back)
  await expect(text.locator('.misspelled, .spell-error, [class*=spell]')).toHaveText(
    ['लडका', 'नही'],
    { timeout: 15_000 },
  )
})

test('on a phone, the words are big enough to tap', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const text = await book(page, { hindiKeys: 'phonetic' })
  await page.waitForTimeout(800)
  await page.keyboard.type('namaste')
  const words = page.getByTestId('hindi-words')
  await expect(words).toBeVisible()
  const box = (await words.boundingBox())!
  expect(box.x).toBeGreaterThanOrEqual(0)
  expect(box.x + box.width).toBeLessThanOrEqual(390)
  await words.getByRole('option').first().click()
  await expect(text).toHaveText('नमस्ते')
})
