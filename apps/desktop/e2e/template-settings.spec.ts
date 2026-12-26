import type { Page } from '@playwright/test'
import { lastLook } from './setupScreens'
// Rule 0 (docs/templates/README.md, “Rules”): with the AI off and no network.
import { expect, test } from './no-ai'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// Settings › Book › Templates (docs/templates/README.md, “Templates in Settings”): the book's
// templates by kind with their default switches, Duplicate, Remove from this book, Add from the
// library and Problems; and the defaults Add from a template offers (3.8).

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('seeded')) {
      localStorage.clear()
      localStorage.setItem('shiro.ui', JSON.stringify({ locale: 'en', theme: 'paper' }))
      sessionStorage.setItem('seeded', '1')
    }
  })
})

/** The open project's id, from the address. */
const projectId = (page: Page) => /#\/p\/([^/?]+)/.exec(page.url())![1]!

/** Another app writes a file of the project, as the desktop watcher reports it. */
const outside = (page: Page, path: string, text: string) =>
  page.evaluate(
    ([id, path, text]) =>
      (
        window as unknown as {
          __shiroOutside: (id: string, p: string, t: string) => Promise<void>
        }
      ).__shiroOutside(id, path, text),
    [projectId(page), path, text] as const,
  )

/** The book's `project.json`, as it is on the disk. */
const projectFile = (page: Page) =>
  page.evaluate(async (id) => {
    let read = ''
    await (
      window as unknown as {
        __shiroOutside: (id: string, p: string, t: (old: string) => string) => Promise<void>
      }
    ).__shiroOutside(id, '.shiro/project.json', (old) => (read = old))
    return JSON.parse(read) as { template_defaults?: Record<string, unknown> }
  }, projectId(page))

/** A Romance from the shelf, its setup taken as it comes. */
async function romance(page: Page) {
  await page.goto('/#/')
  await page.getByTestId('new-project-card').click()
  const titlePage = page.getByTestId('new-project-page')
  await titlePage.getByLabel('Title').fill('Sugar Rush')
  await titlePage.getByRole('radio', { name: /From a template/ }).click()
  await titlePage.getByTestId('create-go').click()
  await titlePage.getByRole('radio', { name: /^Fiction/ }).click()
  await expect(titlePage.locator('.rack')).toHaveClass(/landed/)
  await titlePage.locator('[data-cover="romance"]').click()
  await titlePage.getByTestId('create-go').click()
  await titlePage.getByTestId('setup-screen').getByTestId('setup-step-shape').click()
  await titlePage.getByTestId('create-go').click()
  await lastLook(titlePage)
  await expect(titlePage.getByTestId('create-go')).toHaveText('Start writing')
  await titlePage.getByTestId('create-go').click()
  // Making the whole book, its beat cards and templates, can take a while on a busy machine.
  await expect(page).toHaveURL(/\/board/, { timeout: 20_000 })
}

/** Settings › Book › Templates, from the Book page. */
async function templatesPage(page: Page) {
  await page.goto(page.url().replace(/\/(board|write).*$/, '/publish?section=book'))
  await page.getByTestId('book-templates-open').click()
  const s = page.getByTestId('template-settings')
  await expect(s).toBeVisible()
  return s
}

test('a Romance lists its templates by kind, and its scene default goes to project.json', async ({
  page,
}) => {
  test.setTimeout(60_000)
  await romance(page)
  const s = await templatesPage(page)
  await expect(s.getByTestId('template-kind-scene')).toContainText('Meet cute')
  await expect(s.getByTestId('template-kind-entry')).toContainText('Romance lead')
  const row = s.locator('[data-testid="template-row"][data-template="meet-cute"]')
  const on = row.getByRole('switch', { name: 'Default for new scenes: Meet cute' })
  await expect(on).toHaveAttribute('aria-checked', 'false')
  await expect(row.getByTestId('template-default')).toHaveCount(0)

  await on.click()
  await expect(on).toHaveAttribute('aria-checked', 'true')
  await expect(row.getByTestId('template-default')).toHaveText('Default')
  await expect
    .poll(async () => (await projectFile(page)).template_defaults?.scene)
    .toBe('meet-cute')
  // One default for new scenes: another turned on turns this one off.
  const kiss = s.locator('[data-testid="template-row"][data-template="first-kiss"]')
  await kiss.getByRole('switch', { name: /^Default for new scenes/ }).click()
  await expect(on).toHaveAttribute('aria-checked', 'false')
  await expect
    .poll(async () => (await projectFile(page)).template_defaults?.scene)
    .toBe('first-kiss')
  // Off clears it, so the next rule decides.
  await kiss.getByRole('switch', { name: /^Default for new scenes/ }).click()
  await expect
    .poll(async () => 'scene' in ((await projectFile(page)).template_defaults ?? {}))
    .toBe(false)
})

test('Duplicate makes a second one, and Remove takes it off the list with its default', async ({
  page,
}) => {
  test.setTimeout(60_000)
  await romance(page)
  const s = await templatesPage(page)
  const row = s.locator('[data-testid="template-row"][data-template="meet-cute"]')
  // Rarely used, so in the row's menu.
  await row.getByRole('button', { name: 'More for Meet cute' }).click()
  await page.getByRole('menuitem', { name: 'Duplicate' }).click()
  const copy = s.locator('[data-testid="template-row"][data-template="meet-cute-copy"]')
  await expect(copy).toContainText('Meet cute (copy)')
  await expect(row).toBeVisible()

  await row.getByRole('switch', { name: 'Default for new scenes: Meet cute' }).click()
  await expect
    .poll(async () => (await projectFile(page)).template_defaults?.scene)
    .toBe('meet-cute')
  await row.getByRole('button', { name: 'More for Meet cute' }).click()
  await page.getByRole('menuitem', { name: 'Remove from this book' }).click()
  await expect(row).toHaveCount(0)
  await expect(
    page.getByText(
      '“Meet cute” removed from this book. It is no longer the default for: New scenes.',
    ),
  ).toBeVisible()
  await expect
    .poll(async () => 'scene' in ((await projectFile(page)).template_defaults ?? {}))
    .toBe(false)
  // It went to the trash: Undo brings it back, its default with it.
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(row).toBeVisible()
  await expect(row.getByTestId('template-default')).toHaveText('Default')
})

test('Add from the library adds one, and a template with a problem shows under Problems', async ({
  page,
}) => {
  test.setTimeout(60_000)
  await romance(page)
  const s = await templatesPage(page)
  const library = s.getByTestId('template-library')
  await library.getByRole('searchbox', { name: 'Search the library' }).fill('letter')
  const letter = library.locator('[data-testid="library-row"][data-template="letter"]')
  await letter.getByRole('button', { name: 'Add Letter to this book' }).click()
  await expect(s.locator('[data-testid="template-row"][data-template="letter"]')).toBeVisible()
  await expect(letter).toHaveCount(0)
  // The search that found it is cleared: the library shows again, not "No template matches".
  await expect(library.getByRole('searchbox', { name: 'Search the library' })).toHaveValue('')
  await expect(library).not.toContainText('No template matches')

  await outside(
    page,
    'Templates/Scenes/the-storm.md',
    "---\ntemplate: scene\nname: 'The storm'\n---\n\n> Where is {{weather}} now?\n",
  )
  const problem = s.locator('[data-testid="template-problem"][data-template="the-storm"]')
  await expect(problem).toContainText('The storm')
  await expect(problem).toContainText('In this book: Templates/Scenes/the-storm.md')
  await expect(problem).toContainText('can be used in a template')
  await expect(s.locator('[data-testid="template-row"][data-template="the-storm"]')).toHaveCount(0)
  // Edit opens the file: fixed, it leaves Problems for the list.
  await problem.getByRole('button', { name: 'Edit The storm' }).click()
  const file = page.getByTestId('template-file')
  const source = file.getByRole('textbox')
  // The file as it is, to fix in place: not an empty box.
  await expect(source).toHaveValue(/Where is \{\{weather\}\} now\?/)
  await source.fill("---\ntemplate: scene\nname: 'The storm'\n---\n\n> Where is the storm now?\n")
  await file.getByTestId('template-file-save').click()
  await expect(problem).toHaveCount(0)
  await expect(s.locator('[data-testid="template-row"][data-template="the-storm"]')).toBeVisible()
})

test('Add from a template offers its default, and applies it', async ({ page }) => {
  test.setTimeout(60_000)
  // A plugin's book template with a scene template of its own, and the default it names.
  const dir = mkdtempSync(join(tmpdir(), 'shiro-plugin-'))
  writeFileSync(
    join(dir, 'shiro-plugin.json'),
    JSON.stringify({
      id: 'com.example.tea-room',
      name: 'Tea room',
      version: '1.0.0',
      description: 'A cosy book, a scene at a time.',
      author: 'Ines',
      repository: 'https://github.com/example/tea-room',
      permissions: [],
      templates: ['tea-room'],
      contributes: {},
    }),
  )
  mkdirSync(join(dir, 'tea-room', 'scenes'), { recursive: true })
  writeFileSync(
    join(dir, 'tea-room', 'template.md'),
    "---\ntemplate: book\nname: 'Tea room'\ndescription: 'A cosy book.'\ngenre: romance\nsubtemplates:\n  scenes: [tea-time]\ndefaults:\n  scene: tea-time\n---\n",
  )
  writeFileSync(
    join(dir, 'tea-room', 'scenes', 'tea-time.md'),
    "---\ntemplate: scene\nname: 'Tea time'\n---\n\n> Who pours?\n",
  )
  await page.goto('/#/settings/plugins')
  await page.getByTestId('plugin-folder').setInputFiles(dir)
  await page.getByRole('dialog').getByRole('button', { name: 'Install' }).click()
  await expect(page.getByTestId('plugin-installed')).toContainText('Tea room')

  await page.goto('/#/')
  await page.getByTestId('new-project-card').click()
  const titlePage = page.getByTestId('new-project-page')
  await titlePage.getByLabel('Title').fill('Dead Calm')
  await titlePage.getByLabel('Title').press('Enter')
  await titlePage.getByRole('button', { name: 'Start writing' }).click()
  await expect(page).toHaveURL(/\/write/)
  // A blank book has no templates of its own yet.
  await page.goto(page.url().replace(/\/write.*$/, '/publish?section=templates'))
  await expect(page.getByTestId('template-settings-empty')).toContainText('no templates of its own')

  await page.goto(page.url().replace(/\/publish.*$/, '/publish?section=structure'))
  await page.getByTestId('add-from-template-open').click()
  const dialog = page.getByTestId('add-from-template')
  await dialog.locator('[data-template="tea-room"]').click()
  await expect(dialog.locator('[data-adds="templates"]')).toContainText('Tea time')
  const offer = dialog.getByRole('checkbox', { name: 'New scenes: Tea time' })
  await expect(offer).toBeChecked()
  await dialog.getByTestId('add-from-template-apply').click()
  await expect(page.getByText('“Tea room” template added.')).toBeVisible()
  await expect.poll(async () => (await projectFile(page)).template_defaults?.scene).toBe('tea-time')

  await page.goto(page.url().replace(/\/publish.*$/, '/publish?section=templates'))
  const row = page.locator('[data-testid="template-row"][data-template="tea-time"]')
  await expect(row.getByTestId('template-default')).toHaveText('Default')
})
