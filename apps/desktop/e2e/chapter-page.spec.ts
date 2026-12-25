import { expect, test, type Page } from '@playwright/test'

const SHOTS = process.env.SHIRO_SHOTS

function seed(
  page: Page,
  locale: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja',
  theme: 'paper' | 'ink',
  outline: 'tree' | 'lines',
) {
  return page.addInitScript(
    ([locale, theme, outline]) => {
      if (sessionStorage.getItem('seeded')) return
      localStorage.clear()
      localStorage.setItem(
        'shiro.ui',
        JSON.stringify({
          locale,
          theme,
          shiroOpen: false,
          editor: { view: 'scene', viewChosen: true, outline },
        }),
      )
      sessionStorage.setItem('seeded', '1')
    },
    [locale, theme, outline] as const,
  )
}

const chapterPage = (page: Page) => page.getByTestId('chapter-page')

test('a chapter’s row opens its page: counts, summary, target, cards and a list', async ({
  page,
}) => {
  await seed(page, 'en', 'paper', 'tree')
  await page.goto('/#/p/sample/write?scene=SAMPLE0201')
  const tree = page.getByTestId('outline-tree')
  await tree.getByRole('link', { name: 'Chapter 2', exact: true }).click()

  await expect(page).toHaveURL(/scope=chapter/)
  await expect(
    chapterPage(page).getByRole('heading', { name: 'Chapter 2', level: 1 }),
  ).toBeVisible()
  await expect(tree.getByRole('link', { name: 'Chapter 2', exact: true })).toHaveAttribute(
    'aria-current',
    'page',
  )
  await expect(page.getByTestId('chapter-counts')).toContainText('3 scenes')
  await expect(page.getByTestId('chapter-counts')).toContainText('Day 1, noon → Day 2, night')
  await expect(page.getByTestId('chapter-scene')).toHaveCount(3)
  await expect(chapterPage(page)).toContainText('Storm on the water; the letter goes overboard.')
  // The line at the foot counts the chapter, without the sprint or the mode, which are for writing.
  await expect(page.getByTestId('word-count-chapter')).toHaveText('48 words')
  await expect(page.getByTestId('word-count').getByRole('button')).toHaveCount(0)

  // Its arrow still folds it, and stays on the page.
  await tree.getByRole('button', { name: 'Fold or unfold Chapter 2' }).click()
  await expect(tree.getByRole('link', { name: /^Rousse,/ })).toHaveCount(0)
  await expect(chapterPage(page)).toBeVisible()

  // A summary typed in place, and a word target with its bar.
  await page
    .getByTestId('chapter-summary')
    .fill(
      'Rousse takes Mara across in the dark. A storm, a letter, and the first lie between them.',
    )
  await page.getByTestId('chapter-summary').blur()
  await page.getByRole('button', { name: 'Set a word target' }).click()
  await page.getByTestId('chapter-target-input').fill('120')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('progressbar', { name: 'Word target' })).toHaveAttribute(
    'aria-valuemax',
    '120',
  )
  await expect(page.getByTestId('chapter-target')).toContainText('48 of 120 words')
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/en-paper-1-cards.png` })

  // The list, kept for the next chapter.
  await page.getByTestId('chapter-view-list').click()
  await expect(chapterPage(page).getByRole('row')).toHaveCount(4)
  await expect(chapterPage(page).getByRole('row').nth(1)).toContainText('Rousse')
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/en-paper-2-list.png` })
  await page
    .getByTestId('outline-tree')
    .getByRole('link', { name: 'Chapter 3', exact: true })
    .click()
  await expect(chapterPage(page).getByRole('heading', { name: 'Chapter 3' })).toBeVisible()
  await expect(chapterPage(page).getByRole('row')).toHaveCount(4)
  await page.getByTestId('chapter-view-grid').click()

  // A card opens its scene; Read the chapter opens the whole book there.
  await page.getByTestId('chapter-scene').first().click()
  await expect(page).toHaveURL(/scene=SAMPLE0301/)
  await expect(page.getByRole('textbox', { name: 'Scene title' })).toHaveValue('The Harbour')
  await page.goBack()
  await page.getByTestId('chapter-read').click()
  await expect(page).toHaveURL(/scope=book/)
  await expect(page).toHaveURL(/scene=SAMPLE0301/)
})

test('a new scene from the chapter page lands at the chapter’s end and opens', async ({ page }) => {
  await seed(page, 'en', 'paper', 'tree')
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await page
    .getByTestId('outline-tree')
    .getByRole('link', { name: 'Chapter 4', exact: true })
    .click()
  await expect(page.getByTestId('chapter-scene')).toHaveCount(1)
  await page.getByTestId('chapter-new-scene').click()
  // Numbered by its place, as a novel names new scenes.
  await expect(page.getByRole('textbox', { name: 'Scene title' })).toHaveAttribute(
    'placeholder',
    '2',
  )
  const chapter4 = page.getByTestId('outline-tree').getByRole('region', { name: 'Chapter 4' })
  await expect(chapter4.locator('a[data-scene]')).toHaveText(['The Wreck', '2'])
})

test('in lines, a chapter’s name opens its page too, in French and ink', async ({ page }) => {
  await seed(page, 'fr', 'ink', 'lines')
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  const outline = page.getByRole('navigation', { name: 'Plan' })
  await outline.hover()
  await outline.getByRole('link', { name: 'Chapter 2', exact: true }).click()
  await expect(
    chapterPage(page).getByRole('heading', { name: 'Chapter 2', level: 1 }),
  ).toBeVisible()
  await expect(page.getByTestId('chapter-counts')).toContainText('3 scènes · 48 mots')
  await expect(page.getByRole('button', { name: 'Lire le chapitre' })).toBeVisible()
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/fr-ink-1-lines.png` })
})

test('a chapter is named on its page, or from its menu', async ({ page }) => {
  await seed(page, 'en', 'paper', 'tree')
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  const tree = page.getByTestId('outline-tree')
  await tree.getByRole('link', { name: 'Chapter 2', exact: true }).click()

  // Its name on the page is typed in place; the page follows the chapter to its new address.
  const name = page.getByTestId('chapter-name')
  await expect(chapterPage(page).getByRole('heading', { level: 1 })).toBeVisible()
  await name.fill('The Crossing')
  await name.press('Enter')
  await expect(tree.getByRole('link', { name: 'The Crossing', exact: true })).toHaveAttribute(
    'aria-current',
    'page',
  )
  await expect(page).toHaveURL(/scope=chapter:Manuscript\/02\+The\+Crossing/)
  await expect(page.getByTestId('chapter-scene')).toHaveCount(3)
  // Escape puts it back.
  await name.fill('Nope')
  await name.press('Escape')
  await expect(name).toHaveValue('The Crossing')

  // From the chapter's menu, its name in a dialog.
  await tree.getByRole('link', { name: 'Chapter 3', exact: true }).click({ button: 'right' })
  await page.getByTestId('menu-rename').click()
  await page.getByRole('dialog').getByRole('textbox').fill('The Harbour')
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click()
  await expect(tree.getByRole('link', { name: 'The Harbour', exact: true })).toBeVisible()
  await expect(tree.getByRole('link', { name: 'Chapter 3', exact: true })).toHaveCount(0)
})

test('in lines, a double-click on a chapter asks for its name', async ({ page }) => {
  await seed(page, 'fr', 'paper', 'lines')
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  const outline = page.getByRole('navigation', { name: 'Plan' })
  await outline.hover()
  await outline.getByRole('link', { name: 'Chapter 4', exact: true }).dblclick()
  await page.getByRole('dialog').getByRole('textbox').fill('L’épave')
  await page.getByRole('dialog').getByRole('textbox').press('Enter')
  await expect(outline.getByRole('link', { name: 'L’épave', exact: true })).toBeVisible()
})
