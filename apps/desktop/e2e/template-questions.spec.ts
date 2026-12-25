import type { Page } from '@playwright/test'
// Rule 0 (docs/templates/README.md, “Rules”): with the AI off and no network.
import { closePart, openDrawer, scenePlan } from './drawer'
import { expect, test } from './no-ai'
import { newInWorld } from './worldNew'

// Questions when an item is made (docs/templates/README.md, “Questions when an item is made”): a
// template the writer picks that asks opens a small sheet before the item is made, its questions
// beside the template's preview as the answers shape it. Confirm makes the item with the answers;
// Escape makes nothing. A template that asks nothing makes the item at once.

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
const title = (page: Page) => page.getByRole('textbox', { name: 'Scene title' })

/** Another app writes a file of the project. */
const outside = (page: Page, path: string, content: string) =>
  page.evaluate(
    ([path, content]) =>
      (
        window as unknown as {
          __shiroOutside: (id: string, p: string, t: string) => Promise<void>
        }
      ).__shiroOutside('sample', path, content),
    [path, content] as const,
  )

const LETTER = `---
template: scene
name: A letter home
description: Who writes, and to whom.
ask:
  - id: who
    question: Who writes?
    into: pov
    choices:
      - { id: odile, label: Odile writes, value: Odile }
      - { id: rousse, label: Rousse writes, value: Rousse }
  - { id: to, question: To whom?, type: name, into: var.to, default: her brother }
  - id: kind
    question: What kind of letter?
    into: label
    choices:
      - { id: news, label: News }
      - { id: farewell, label: Farewell }
---

> What does {{pov}} want {{to}} to know?
`

/** New scene from a template, from the open scene's menu: the sheet opens if it asks. */
async function pick(page: Page, name: string) {
  await page.getByRole('button', { name: 'Scene options' }).click()
  await page.getByTestId('from-template').click()
  await page.getByRole('menuitem', { name }).click()
}

async function details(page: Page) {
  await openDrawer(page)
  await closePart(page)
  const d = page.getByTestId('scene-details')
  await expect(d).toBeVisible()
  return d
}

test('a letter that asks who writes and to whom: the sheet, its preview, Confirm and Escape', async ({
  page,
}) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0201')
  await expect(text(page)).toBeVisible()
  const before = await title(page).inputValue()
  await outside(page, 'Templates/Scenes/letter-home.md', LETTER)

  // Escape makes nothing.
  await pick(page, 'A letter home')
  const sheet = page.getByRole('dialog', { name: 'New scene from A letter home' })
  await expect(sheet).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(sheet).toBeHidden()
  await expect(title(page)).toHaveValue(before)

  await pick(page, 'A letter home')
  await expect(sheet).toBeVisible()
  // The first question has the focus: its picked choice.
  await expect(sheet.getByRole('radio', { name: 'Odile writes' })).toBeFocused()
  const preview = sheet.getByTestId('template-questions-preview')
  await expect(preview.getByTestId('template-questions-prompts')).toHaveText(
    'What does Odile want her brother to know?',
  )
  await expect(preview.getByTestId('template-questions-pov')).toHaveText('Odile')
  await expect(preview.getByTestId('template-questions-label')).toHaveText('News')

  // The preview follows the answers.
  await sheet.getByRole('radio', { name: 'Rousse writes' }).click()
  await sheet.getByRole('textbox', { name: 'To whom?' }).fill('the captain')
  await sheet.getByRole('radio', { name: 'Farewell' }).click()
  await expect(preview.getByTestId('template-questions-prompts')).toHaveText(
    'What does Rousse want the captain to know?',
  )
  await expect(preview.getByTestId('template-questions-pov')).toHaveText('Rousse')
  await expect(preview.getByTestId('template-questions-label')).toHaveText('Farewell')

  // Confirm makes the scene with them.
  await sheet.getByRole('button', { name: 'Make the scene' }).click()
  await expect(sheet).toBeHidden()
  await expect(title(page)).toHaveValue('A letter home')
  await expect((await scenePlan(page)).getByTestId('tip-row').first()).toContainText(
    'What does Rousse want the captain to know?',
  )
  const d = await details(page)
  await expect(d.getByTestId('picker-pov').locator('.tag')).toHaveText(['Rousse'])
  await expect(d.getByRole('button', { name: 'Label', exact: true })).toContainText('Farewell')
})

test('a template that asks nothing makes the scene at once', async ({ page }) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0201')
  await expect(text(page)).toBeVisible()
  await outside(
    page,
    'Templates/Scenes/plain-letter.md',
    '---\ntemplate: scene\nname: Plain letter\n---\n\n> Who is it for?\n',
  )
  await pick(page, 'Plain letter')
  await expect(title(page)).toHaveValue('Plain letter')
  await expect(page.getByTestId('template-questions')).toHaveCount(0)
})

test('an entry template that asks, by keyboard alone', async ({ page }) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0201')
  await expect(text(page)).toBeVisible()
  await outside(
    page,
    'Templates/World/witness.md',
    `---
template: entry
name: Witness
kind: character
ask:
  - { id: name, question: Their name?, type: name, into: title }
  - { id: saw, question: What did they see?, type: text, into: var.saw, default: the boat }
fields:
  story: Why do they say they saw {{saw}}?
---
`,
  )
  await page.evaluate(() => (location.hash = '#/p/sample/world'))
  await newInWorld(page, 'Character')
  const start = page.getByTestId('entry-start')
  await expect(start).toBeVisible()
  // From the name, to the ways in, From a template, then the template, all by keys.
  await start.getByRole('radio', { name: /^Blank/ }).focus()
  await page.keyboard.press('ArrowRight')
  await expect(start.getByRole('radio', { name: /From a template/ })).toBeFocused()
  const go = start.getByTestId('entry-start-go')
  // Past the book's parts under the doors (In this book), to the button.
  await page.keyboard.press('Tab')
  await expect(
    start.getByTestId('entry-start-parts').getByRole('button', { name: 'Witness' }),
  ).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(go).toBeFocused()
  await page.keyboard.press('Enter')
  // The book's own template comes first, and has the focus.
  await expect(start.locator('[data-template="witness"]')).toBeFocused()
  // Past More templates, folded, to the button that uses it.
  for (let i = 0; i < 4 && !(await go.evaluate((el) => el === document.activeElement)); i++)
    await page.keyboard.press('Tab')
  await expect(go).toBeFocused()
  await expect(go).toHaveText('Use Witness')
  await page.keyboard.press('Enter')

  const sheet = page.getByRole('dialog', { name: 'New entry from Witness' })
  await expect(sheet).toBeVisible()
  const name = sheet.getByRole('textbox', { name: 'Their name?' })
  await expect(name).toBeFocused()
  await page.keyboard.type('Old Pell')
  await page.keyboard.press('Tab')
  await expect(sheet.getByRole('textbox', { name: 'What did they see?' })).toBeFocused()
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.type('a light')
  await expect(sheet.getByTestId('template-questions-fields')).toHaveText(
    'Why do they say they saw a light?',
  )
  // An answer of several lines keeps Enter: Cmd+Enter (Ctrl+Enter) confirms.
  await page.keyboard.press('ControlOrMeta+Enter')
  await expect(sheet).toBeHidden()
  await expect(page.getByRole('article', { name: 'Old Pell', exact: true })).toBeVisible()
  await expect(page.locator('[data-field="story"]').getByRole('textbox')).toHaveAttribute(
    'placeholder',
    'Why do they say they saw a light?',
  )
})
