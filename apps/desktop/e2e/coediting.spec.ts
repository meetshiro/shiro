import { expect, test } from '@playwright/test'
import { openScene, TestSync, type Writer } from './sync'
import { openPart } from './drawer'

// Live co-editing (docs/coediting/README.md): two writers in one cloud book, each in a browser
// of their own, synced through the stand-in in sync.ts.

const INES: Writer = { id: 'u1', name: 'Ines Marlowe', email: 'ines@example.com', role: 'owner' }
const MARC: Writer = { id: 'u2', name: 'Marc Duval', email: 'marc@example.com', role: 'coauthor' }
const VERA: Writer = { id: 'u3', name: 'Vera Lind', email: 'vera@example.com', role: 'viewer' }

test.describe.configure({ mode: 'serial' })

test('what one writer types shows in the other’s scene without reloading', async ({ browser }) => {
  const sync = new TestSync()
  const scene = await sync.seed('The keeper climbed the stairs.\n\nThe lamp was lit.\n')
  const a = await sync.open(browser, INES)
  const b = await sync.open(browser, MARC)
  const textA = await openScene(a.page, scene.id)
  const textB = await openScene(b.page, scene.id)
  await expect(textB).toContainText('The lamp was lit.')

  // Ines types at the end of the first paragraph.
  await textA.getByText('The keeper climbed the stairs.').click()
  await a.page.keyboard.press('End')
  await a.page.keyboard.press('ArrowLeft')
  await a.page.keyboard.type(' at dusk')
  await expect(textB).toContainText('The keeper climbed the stairs at dusk.', { timeout: 10000 })
  // Marc types in the second, while Ines goes on in the first: both see both.
  await textB.getByText('The lamp was lit.').click()
  await b.page.keyboard.press('End')
  await b.page.keyboard.press('ArrowLeft')
  await b.page.keyboard.type(' again')
  await a.page.keyboard.type(', slowly')
  await expect(textA).toContainText('The lamp was lit again.', { timeout: 10000 })
  await expect(textB).toContainText('at dusk, slowly.', { timeout: 10000 })
  // The server holds it as Markdown.
  await expect
    .poll(() => sync.read(scene.path), { timeout: 10000 })
    .toContain('The keeper climbed the stairs at dusk, slowly.\n\nThe lamp was lit again.\n')
  await a.context.close()
  await b.context.close()
})

test('a viewer follows the typing but cannot type', async ({ browser }) => {
  const sync = new TestSync()
  const scene = await sync.seed('The keeper climbed the stairs.\n')
  const a = await sync.open(browser, INES)
  const v = await sync.open(browser, VERA)
  const textA = await openScene(a.page, scene.id)
  const textV = await openScene(v.page, scene.id)
  await expect(textV).toHaveAttribute('contenteditable', 'false')
  await textA.getByText('The keeper climbed the stairs.').click()
  await a.page.keyboard.press('End')
  await a.page.keyboard.press('ArrowLeft')
  await a.page.keyboard.type(' twice')
  await expect(textV).toContainText('climbed the stairs twice.', { timeout: 10000 })
  // Ines' caret shows for the viewer too.
  await expect(textV.locator('.peer-caret[data-peer="Ines Marlowe"]')).toHaveCount(1, {
    timeout: 10000,
  })
  await textV.click()
  await v.page.keyboard.type('Vera was here')
  await expect(textV).not.toContainText('Vera was here')
  expect(sync.read(scene.path)).not.toContain('Vera')
  await a.context.close()
  await v.context.close()
})

test('each writer sees the other’s caret and selection, in their colour, with their name', async ({
  browser,
}) => {
  const sync = new TestSync()
  const scene = await sync.seed('The keeper climbed the stairs.\n\nThe lamp was lit.\n')
  const a = await sync.open(browser, INES)
  const b = await sync.open(browser, MARC)
  const textA = await openScene(a.page, scene.id)
  const textB = await openScene(b.page, scene.id)
  await textA.getByText('The keeper climbed the stairs.').click()
  // Marc selects a word: Ines sees the selection tinted, his caret at its end, his name on it.
  await textB.getByText('The lamp was lit.').dblclick({ position: { x: 40, y: 8 } })
  const caret = textA.locator('.peer-caret[data-peer="Marc Duval"]')
  await expect(caret).toHaveCount(1, { timeout: 10000 })
  await expect(caret).toHaveAttribute('style', /--peer: var\(--peer-2\)/)
  // Read again until it holds: the caret is drawn anew at each move, and one just replaced has no style.
  await expect
    .poll(() => caret.evaluate((el) => getComputedStyle(el, '::after').content))
    .toBe('"Marc Duval"')
  const selection = textA.locator('.peer-selection')
  await expect(selection).toHaveText('lamp', { timeout: 10000 })
  // The colour is the token, drawn: a tint under the text, not the text's colour.
  const tint = await selection.evaluate((el) => getComputedStyle(el).backgroundColor)
  expect(tint).not.toBe('rgba(0, 0, 0, 0)')
  // He types over it: the caret follows, still his, and Ines sees the word change.
  await b.page.keyboard.type('light')
  await expect(textA).toContainText('The light was lit.', { timeout: 10000 })
  await expect(selection).toHaveCount(0, { timeout: 10000 })
  await expect(caret).toHaveCount(1)
  // Ines' own caret is never drawn for herself.
  await expect(textA.locator('.peer-caret[data-peer="Ines Marlowe"]')).toHaveCount(0)
  // He closes the scene: his caret goes.
  await b.page.goto('/#/')
  await expect(caret).toHaveCount(0, { timeout: 10000 })
  await a.context.close()
  await b.context.close()
})

test('Show who wrote what colours a co-author’s words in their colour, with their name', async ({
  browser,
}) => {
  const sync = new TestSync()
  const scene = await sync.seed('The keeper climbed the stairs.\n\nThe lamp was lit.\n')
  const a = await sync.open(browser, INES)
  const b = await sync.open(browser, MARC)
  const textA = await openScene(a.page, scene.id)
  const textB = await openScene(b.page, scene.id)
  await textB.getByText('The lamp was lit.').click()
  await b.page.keyboard.press('End')
  await b.page.keyboard.press('ArrowLeft')
  await b.page.keyboard.type(' again')
  await textA.getByText('The keeper climbed the stairs.').click()
  await a.page.keyboard.press('End')
  await a.page.keyboard.press('ArrowLeft')
  await a.page.keyboard.type(' slowly')
  await expect(textA).toContainText('The lamp was lit again.', { timeout: 10000 })
  const marks = textA.locator('.by-peer')
  // Off until the writer asks.
  await expect(marks).toHaveCount(0)
  await a.page.getByTestId('scene-page-toggle').click()
  await openPart(a.page, 'authorship')
  await a.page.getByTestId('who-wrote-others').check()
  // Other marks (spelling) may cut a stretch into several spans: read them together.
  const shown = async () => (await marks.allTextContents()).join('')
  await expect.poll(shown, { timeout: 10000 }).toBe(' again')
  await expect(marks.first()).toHaveAttribute('title', 'Written by Marc Duval')
  await expect(marks.first()).toHaveAttribute('style', /--peer: var\(--peer-2\)/)
  // Ines' own words show no colour, unless she asks for everyone's.
  await a.page.getByTestId('who-wrote-everyone').check()
  await expect.poll(shown, { timeout: 10000 }).toContain(' slowly')
  const hers = textA.locator('.by-peer[title="Written by Ines Marlowe"]')
  await expect(hers.first()).toHaveAttribute('style', /--peer: var\(--peer-1\)/)
  // The choice is this device's: Marc's view shows nothing.
  await expect(textB.locator('.by-peer')).toHaveCount(0)
  await a.context.close()
  await b.context.close()
})

test('what is typed after the open scene is renamed stays, and the two writers still follow each other', async ({
  browser,
}) => {
  const sync = new TestSync()
  const scene = await sync.seed('The keeper climbed the stairs.\n\nThe lamp was lit.\n')
  const a = await sync.open(browser, INES)
  const b = await sync.open(browser, MARC)
  const textA = await openScene(a.page, scene.id)
  const textB = await openScene(b.page, scene.id)
  await expect(textB).toContainText('The lamp was lit.')

  // Ines renames the scene from its title field: its file gets another name, and with it another
  // shared text. Then she types.
  const title = a.page.getByRole('textbox', { name: 'Scene title' })
  await title.fill('Arrival at dusk')
  await title.press('Enter')
  const renamed = scene.path.replace('Arrival', 'Arrival at dusk')
  await expect.poll(() => sync.read(renamed), { timeout: 10000 }).toContain('The lamp was lit.')
  await a.page.locator('.ProseMirror').first().getByText('The keeper climbed the stairs.').click()
  await a.page.keyboard.press('End')
  await a.page.keyboard.press('ArrowLeft')
  await a.page.keyboard.type(' twice')
  // Her words are in the file as it is named now, and stay on her page once they were saved.
  await expect
    .poll(() => sync.read(renamed), { timeout: 10000 })
    .toContain('The keeper climbed the stairs twice.')
  await a.page.waitForTimeout(2500)
  await expect(a.page.locator('.ProseMirror').first()).toContainText('climbed the stairs twice.')
  // Marc's page follows the file to its new name, and each still sees what the other types.
  await expect(textB).toContainText('climbed the stairs twice.', { timeout: 15000 })
  await b.page.locator('.ProseMirror').first().getByText('The lamp was lit.').click()
  await b.page.keyboard.press('End')
  await b.page.keyboard.press('ArrowLeft')
  await b.page.keyboard.type(' again')
  await expect(a.page.locator('.ProseMirror').first()).toContainText('The lamp was lit again.', {
    timeout: 15000,
  })
  expect(textA).toBeTruthy()
  await a.context.close()
  await b.context.close()
})

// Texts in place (docs/sync/formats.md): a rename moves the scene's name and leaves its text, so
// what a co-author types in the scene while it is renamed is never in a text that went away (the
// audit's O-1).
test('a scene renamed while a co-author types in it keeps every word, in one file (texts in place)', async ({
  browser,
}) => {
  const sync = new TestSync()
  const scene = await sync.seed('The keeper climbed the stairs.\n\nThe lamp was lit.\n')
  const a = await sync.open(browser, INES)
  const b = await sync.open(browser, MARC)
  const textA = await openScene(a.page, scene.id)
  const textB = await openScene(b.page, scene.id)
  await expect(textB).toContainText('The lamp was lit.')

  // Marc types at the end of the second paragraph and does not stop.
  await textB.getByText('The lamp was lit.').click()
  await b.page.keyboard.press('End')
  await b.page.keyboard.press('ArrowLeft')
  await b.page.keyboard.type(' again')
  // Ines renames the scene from its title field while he does.
  const title = a.page.getByRole('textbox', { name: 'Scene title' })
  await title.fill('Arrival at dusk')
  const typing = b.page.keyboard.type(' and again, and once more', { delay: 40 })
  await title.press('Enter')
  await typing
  const renamed = scene.path.replace('Arrival', 'Arrival at dusk')
  const all = 'The lamp was lit again and again, and once more.'
  await expect.poll(() => sync.read(renamed), { timeout: 10000 }).toContain(all)
  // Past every autosave and the binder read again on both devices: still one scene, with all of it.
  await b.page.waitForTimeout(4000)
  expect(sync.texts()).toEqual([renamed])
  expect(sync.read(renamed)).toContain(all)
  await expect(textA).toContainText(all, { timeout: 10000 })
  await expect(b.page.locator('.ProseMirror').first()).toContainText(all)
  // He is still in the scene, under its new name, and each sees what the other types.
  await expect(b.page.getByRole('textbox', { name: 'Scene title' })).toHaveValue(
    'Arrival at dusk',
    {
      timeout: 10000,
    },
  )
  await b.page.keyboard.type(' Then the bell')
  await expect(a.page.locator('.ProseMirror').first()).toContainText('once more Then the bell.', {
    timeout: 10000,
  })
  await a.context.close()
  await b.context.close()
})
