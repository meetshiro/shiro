import type { Page } from '@playwright/test'
// Rule 0 (docs/templates/README.md, “Rules”): with the AI off and no network.
import { closePart, openDrawer, scenePlan } from './drawer'
import { expect, test } from './no-ai'

// Scene templates that carry the scene's metadata, and the variables they fill
// (docs/templates/README.md, “Scene, entry and note templates” and “Variables”).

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

/** Another app writes a file of the project, or of its series (the shared World). */
const outside = (page: Page, id: string, path: string, change: string | [string, string]) =>
  page.evaluate(
    ([id, path, change]) =>
      (
        window as unknown as {
          __shiroOutside: (
            id: string,
            p: string,
            t: string | ((old: string) => string),
          ) => Promise<void>
        }
      ).__shiroOutside(
        id,
        path,
        typeof change === 'string' ? change : (old) => old.replace(change[0], change[1]),
      ),
    [id, path, change] as const,
  )

/** New scene from a template, from the open scene's menu. */
async function fromTemplate(page: Page, name: string) {
  await page.getByRole('button', { name: 'Scene options' }).click()
  await page.getByTestId('from-template').click()
  await page.getByRole('menuitem', { name }).click()
  await expect(page.getByRole('textbox', { name: 'Scene title' })).toHaveValue(name)
}

/** The open scene's details, beside the text. */
async function details(page: Page) {
  await openDrawer(page)
  await closePart(page)
  const d = page.getByTestId('scene-details')
  await expect(d).toBeVisible()
  return d
}

test('a scene template brings its label, status, point of view and its aim', async ({ page }) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0201')
  await expect(text(page)).toBeVisible()
  // Rousse is the book's second lead, by slot, in the series' shared World.
  await outside(page, 'tide-keepers', 'World/Characters/Rousse.md', [
    '---\n',
    '---\nslot: cast.lead-2\n',
  ])
  await outside(
    page,
    'sample',
    'Templates/Scenes/the-crossing.md',
    `---
template: scene
name: The crossing
synopsis: '{{cast.lead-2}} takes the ferry over, in {{book.title}}.'
pov: cast.lead-2
label: Night crossing
status: First draft
---

> What does {{pov}} see from the wheel, in {{chapter}}?
`,
  )
  await fromTemplate(page, 'The crossing')
  // The variables, filled once as the scene is made.
  await expect((await scenePlan(page)).getByTestId('tip-row').first()).toContainText(
    'What does Rousse see from the wheel, in Chapter 2?',
  )
  const d = await details(page)
  await expect(d.getByRole('combobox', { name: 'Status' })).toContainText('First draft')
  await expect(d.getByRole('button', { name: 'Label', exact: true })).toContainText(
    'Night crossing',
  )
  await expect(d.getByTestId('picker-pov').locator('.tag')).toHaveText(['Rousse'])
  // The template's synopsis is the scene's aim, written in as its description.
  const synopsis = d.getByTestId('synopsis-view')
  await expect(synopsis).toHaveText('Rousse takes the ferry over, in Salt and Silence.')
  await expect(synopsis).toHaveClass(/filled/)
  await expect((await scenePlan(page)).getByTestId('plan-aim')).toHaveValue(
    'Rousse takes the ferry over, in Salt and Silence.',
  )
})

test('Save as template keeps what its checklist says, the description only when ticked', async ({
  page,
}) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0201')
  await expect(text(page)).toBeVisible()
  await page.getByRole('button', { name: 'Scene options' }).click()
  await page.getByTestId('save-as-template').click()
  const save = page.getByTestId('save-template')
  const keep = save.getByTestId('save-template-keep')
  await expect(keep.getByRole('checkbox', { name: 'Label: Backstory' })).toBeChecked()
  await expect(keep.getByRole('checkbox', { name: 'Status: First draft' })).toBeChecked()
  const description = keep.getByRole('checkbox', { name: /^Description/ })
  await expect(description).not.toBeChecked()
  // Leave the status behind: the new scene starts as any new scene does.
  await keep.getByRole('checkbox', { name: 'Status: First draft' }).uncheck()
  await save.getByRole('textbox', { name: 'Name' }).fill('Captain’s log')
  await save.getByRole('button', { name: 'Save template' }).click()
  await expect(page.getByText('“Captain’s log” saved to this project’s templates.')).toBeVisible()

  await fromTemplate(page, 'Captain’s log')
  // Its text came only as the plan's tips, never as text.
  await expect((await scenePlan(page)).getByTestId('tip-row').first()).toContainText(
    'He had seen the lights go out one by one.',
  )
  const d = await details(page)
  await expect(d.getByRole('button', { name: 'Label', exact: true })).toContainText('Backstory')
  await expect(d.getByRole('combobox', { name: 'Status' })).toContainText('To do')
  // Unticked, the description stays behind, and the point of view is never kept.
  await expect(d.getByTestId('synopsis-view')).toHaveText('What happens in this scene?')
  await expect(d.getByTestId('picker-pov').locator('.tag')).toHaveCount(0)

  // Ticked, it comes back as the next scene's description, its aim.
  await page.goto('/#/p/sample/write?scene=SAMPLE0201')
  await expect(text(page)).toBeVisible()
  await page.getByRole('button', { name: 'Scene options' }).click()
  await page.getByTestId('save-as-template').click()
  await save
    .getByTestId('save-template-keep')
    .getByRole('checkbox', { name: /^Description/ })
    .check()
  await save.getByRole('textbox', { name: 'Name' }).fill('Captain’s side')
  await save.getByRole('button', { name: 'Save template' }).click()
  await fromTemplate(page, 'Captain’s side')
  const synopsis = (await details(page)).getByTestId('synopsis-view')
  await expect(synopsis).toHaveText('The captain’s side of the story.')
  await expect(synopsis).toHaveClass(/filled/)
})
