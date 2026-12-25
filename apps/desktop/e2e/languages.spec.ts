import { expect, test, type Page } from '@playwright/test'
import { newInWorld } from './worldNew'

const SHOTS = process.env.SHIRO_SHOTS

function seed(
  page: Page,
  locale: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja' = 'en',
  theme: 'paper' | 'ink' = 'paper',
) {
  return page.addInitScript(
    ([locale, theme]) => {
      if (!sessionStorage.getItem('seeded')) {
        localStorage.clear()
        localStorage.setItem(
          'shiro.ui',
          JSON.stringify({ locale, theme, editor: { view: 'scene', viewChosen: true } }),
        )
        sessionStorage.setItem('seeded', '1')
      }
    },
    [locale, theme],
  )
}

/** Makes Old Saltish in the sample's World, with a few words and a sample, from the page. */
async function makeSaltish(page: Page) {
  await page.goto('/#/p/sample/world')
  await newInWorld(page, 'Language')
  const title = page.getByRole('textbox', { name: 'Name', exact: true })
  await title.fill('Old Saltish')
  await title.blur()
  const details = page.getByTestId('language-details')
  await expect(details).toBeVisible()
  // Named: its code comes from its name.
  await expect(details.getByText('x-salt', { exact: true })).toBeVisible()

  const add = page.getByTestId('lexicon-add')
  let n = 0
  for (const [word, pos, meaning, say] of [
    ['kael', 'noun', 'light; the lamp', '/kaɪl/ KILE'],
    ['sennat', 'verb', 'to keep watch', '/ˈsɛn.at/'],
    ['tholl', 'noun', 'deep water', '/θɔl/'],
    ['iska', 'adjective', 'quiet, still', '/ˈis.ka/'],
    ['dun', 'particle', 'not, never', '/dun/'],
  ]) {
    await add.getByRole('textbox', { name: 'Word' }).fill(word!)
    await add.getByRole('combobox', { name: 'Part of speech' }).fill(pos!)
    await add.getByRole('textbox', { name: 'Meaning' }).fill(meaning!)
    await add.getByRole('textbox', { name: 'Pronunciation' }).fill(say!)
    await add.getByRole('button', { name: 'Add' }).click()
    await expect(page.getByTestId('lexicon-row')).toHaveCount(++n)
    // The row is empty for the next word, its part of speech too.
    await expect(add.getByRole('combobox', { name: 'Part of speech' })).toHaveValue('')
    await expect(add.getByRole('textbox', { name: 'Word' })).toHaveValue('')
  }
  // kael and tholl are used in the prose too.
  await page.getByRole('checkbox', { name: 'kael is used in the prose' }).check()
  await page.getByRole('checkbox', { name: 'tholl is used in the prose' }).check()
  await expect(page.getByRole('checkbox', { name: 'tholl is used in the prose' })).toBeChecked()
}

test('a Language entry keeps a lexicon, grammar and samples glossed from the lexicon', async ({
  page,
}) => {
  await seed(page)
  await makeSaltish(page)
  await expect(page.getByTestId('lexicon-row')).toHaveCount(5)
  // Sorted as a dictionary.
  await expect(page.getByTestId('lexicon-row').first().locator('input').first()).toHaveValue('dun')

  // Import more words from a pasted list, choosing what each column holds.
  await page.getByTestId('lexicon-import').click()
  await page
    .getByRole('textbox', { name: 'Words to import' })
    .fill('word,meaning,part of speech\nvey,kin; house,noun\nombra-sel,low tide,noun\n')
  await page.getByTestId('lexicon-import-run').click()
  await expect(page.getByTestId('lexicon-row')).toHaveCount(7)
  await page.getByRole('searchbox', { name: 'Search the lexicon' }).fill('tide')
  await expect(page.getByTestId('lexicon-row')).toHaveCount(1)
  await page.getByRole('searchbox', { name: 'Search the lexicon' }).fill('')
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/en-paper-1-lexicon.png` })

  await page.getByTestId('language-part-grammar').click()
  await expect(page.getByTestId('grammar')).toBeVisible()

  await page.getByTestId('language-part-samples').click()
  const form = page.getByTestId('sample-add')
  await form
    .getByRole('textbox', { name: 'Text in the language' })
    .fill('Kael sennat, tholl dun iska.')
  await form
    .getByRole('textbox', { name: 'Translation' })
    .fill('Keep the light; the deep is never still.')
  await form.getByRole('button', { name: 'Add a sample' }).click()
  await form.getByRole('textbox', { name: 'Text in the language' }).fill('Vey brenn ombra-sel.')
  await form.getByRole('textbox', { name: 'Translation' }).fill('Kin go home at low tide.')
  await form.getByRole('button', { name: 'Add a sample' }).click()
  const first = page.getByTestId('sample').first()
  await expect(first.getByText('keep.watch')).toBeVisible()
  await expect(first.getByText('deep.water')).toBeVisible()
  // An unknown word is flagged, and goes into the lexicon from the sample.
  const second = page.getByTestId('sample').nth(1)
  await expect(second.getByRole('button', { name: 'Add brenn to the lexicon' })).toBeVisible()
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/en-paper-2-samples.png` })
  await second.getByRole('button', { name: 'Add brenn to the lexicon' }).click()
  await expect(page.getByTestId('lexicon')).toBeVisible()
  await expect(page.getByTestId('lexicon-row')).toHaveCount(1)

  // The style sheet lists the language's words, read-only.
  await page.goto('/#/p/sample/world?view=style')
  const group = page.getByTestId('style-language')
  await expect(group.getByText('From Old Saltish: 8 words')).toBeVisible()
  await expect(group.getByText('Old Saltish, in the prose')).toHaveCount(1)
  await group.getByRole('button', { name: '3 more' }).click()
  await expect(group.getByText('Old Saltish, in the prose')).toHaveCount(2)
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/en-paper-3-style-sheet.png` })
})

test('in Write, a passage marked as the language is checked against its lexicon', async ({
  page,
}) => {
  await seed(page)
  await makeSaltish(page)
  await page.goto('/#/p/sample/write?scene=SAMPLE0303')
  const text = page.getByRole('textbox', { name: /^Text of/ })
  await text.click()
  await page.keyboard.press('Control+End')
  await page.keyboard.press('Enter')
  await page.keyboard.type('Below, the tholl turned. She said: ')
  await page.keyboard.type('/saltish')
  await expect(page.getByRole('option', { name: /^Mark as Old Saltish/ })).toBeVisible()
  await page.keyboard.press('Enter')
  await page.keyboard.type('Kael sennat, tholl dun iksa')
  const marked = text.locator('span[lang="x-salt"]')
  await expect(marked).toContainText('Kael sennat, tholl dun iksa')
  // Only the word missing from the lexicon is underlined; tholl in the prose is a loanword.
  const wrong = text.locator('.spell-error[data-lang="x-salt"]')
  await expect(wrong).toHaveText(['iksa'])
  await expect(text.locator('.spell-error', { hasText: 'tholl' })).toHaveCount(0)

  // Its menu offers the lexicon's closest word, and Add to the language.
  await wrong.click({ button: 'right' })
  await expect(page.getByRole('menuitem', { name: 'iska' })).toBeVisible()
  await expect(page.getByTestId('spell-add')).toHaveText('Add to Old Saltish')
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/en-paper-4-spelling.png` })
  await page.getByRole('menuitem', { name: 'iska' }).click()
  await expect(text.locator('.spell-error[data-lang="x-salt"]')).toHaveCount(0)

  // A word of the language, looked up: its card from the lexicon.
  const box = (await marked.boundingBox())!
  await page.mouse.click(box.x + 8, box.y + box.height / 2, { button: 'right' })
  const card = page.getByTestId('lexicon-card')
  await expect(card).toContainText('light; the lamp')
  await expect(card).toContainText('/kaɪl/ KILE')
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/en-paper-5-look-up.png` })
  await card.getByRole('button', { name: 'Open in Old Saltish' }).click()
  await expect(page.getByTestId('language-details')).toBeVisible()
  await expect(page.getByRole('searchbox', { name: 'Search the lexicon' })).toHaveValue('kael')
})

test('the language page in French and Ink', async ({ page }) => {
  await seed(page, 'fr', 'ink')
  await page.goto('/#/p/sample/world')
  await newInWorld(page, 'Langue')
  const title = page.getByRole('textbox', { name: 'Nom', exact: true })
  await title.fill('Vieux salant')
  await title.blur()
  const add = page.getByTestId('lexicon-add')
  await add.getByRole('textbox', { name: 'Mot' }).fill('kael')
  await add.getByRole('combobox', { name: 'Nature' }).fill('nom')
  await add.getByRole('textbox', { name: 'Sens' }).fill('lumière ; la lampe')
  await add.getByRole('button', { name: 'Ajouter' }).click()
  await expect(page.getByTestId('lexicon-row')).toHaveCount(1)
  await expect(
    page.getByTestId('language-details').getByText('x-sala', { exact: true }),
  ).toBeVisible()
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/fr-ink-1-lexicon.png` })
})
