import { expect, test, type Page } from '@playwright/test'

// The writer keeps their place when the editor is made again under them: the caret at the same
// letter, the keys still going to the text, the page where it was. The editor is made again by
// a scene's first save (a file that came from another app has no id until then), and, in a view
// of several scenes, whenever a scene is added, moved or removed anywhere in the book. Before,
// the next words went to the top of the scene, or of the book.
// The one scene's editor is also made again by a new spelling, and keeps what Mod-Z takes back.

const mod = process.platform === 'darwin' ? 'Meta' : 'Control'
/** The caret to the end of the text: a Mac has no Control+End, which does nothing there. */
async function toEnd(page: Page) {
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+ArrowDown' : 'Control+End')
  // The editor reads the caret a frame after it moves: keys sent sooner are undone to where it was.
  await page.waitForTimeout(200)
}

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

type Outside = { __shiroOutside: (id: string, path: string, text: string) => Promise<void> }

const para = (i: number) =>
  `Rain on morning ${i}, from another editor, and the harbour lay in grey sheets as it always did in spring, while Joss counted the crates twice.`
const LONG = `${Array.from({ length: 60 }, (_x, i) => para(i)).join('\n\n')}\n`

/** A file another app put in the book: `front` is its front matter, none for a file with no id. */
async function addFile(page: Page, path: string, body: string, front = '') {
  await page.goto('/#/')
  await expect(page.getByText('Salt and Silence').first()).toBeVisible({ timeout: 30000 })
  await page.evaluate(
    ({ path, text }) => (window as unknown as Outside).__shiroOutside('sample', path, text),
    { path, text: `${front}${body}` },
  )
}

/** The id the app knows a scene by, from its title. */
async function sceneId(page: Page, title: string): Promise<string> {
  await page.goto('/#/p/sample/write')
  return expect
    .poll(
      () =>
        page.evaluate((title) => {
          const app = document.querySelector('#app') as unknown as {
            __vue_app__: { config: { globalProperties: { $pinia: { _s: Map<string, unknown> } } } }
          }
          const workspace = app.__vue_app__.config.globalProperties.$pinia._s.get('workspace') as {
            vault?: { scenes(): { id: string; title: string }[] }
          }
          return workspace.vault?.scenes().find((s) => s.title === title)?.id ?? null
        }, title),
      { timeout: 20000 },
    )
    .not.toBeNull()
    .then(() =>
      page.evaluate((title) => {
        const app = document.querySelector('#app') as unknown as {
          __vue_app__: { config: { globalProperties: { $pinia: { _s: Map<string, unknown> } } } }
        }
        const workspace = app.__vue_app__.config.globalProperties.$pinia._s.get('workspace') as {
          vault: { scenes(): { id: string; title: string }[] }
        }
        return workspace.vault.scenes().find((s) => s.title === title)!.id
      }, title),
    )
}

/** Whether the text has the keys, its scroll, and how far down the page the caret's line shows. */
const where = (page: Page) =>
  page.evaluate(() => {
    const pm = document.querySelector('.scene-editor .ProseMirror')!
    const scroller = pm.closest('.ms')!
    const node = window.getSelection()?.focusNode
    const line = (node instanceof Element ? node : node?.parentElement)?.closest('p')
    return {
      focused: document.activeElement === pm,
      scroll: Math.round(scroller.scrollTop),
      line: line
        ? Math.round(line.getBoundingClientRect().bottom - scroller.getBoundingClientRect().top)
        : -1,
    }
  })

test('a scene’s first save, in a file that came from another app', async ({ page }) => {
  await addFile(page, 'Manuscript/21 Long/02 Inn.md', LONG)
  const id = await sceneId(page, 'Inn')
  expect(id).toMatch(/^path:/)
  await page.goto(`/#/p/sample/write?scene=${encodeURIComponent(id)}`)
  const text = page.getByRole('textbox', { name: /^Text of/ })
  await expect(text).toContainText('Rain on morning 59')
  await text.click()
  await toEnd(page)
  await page.keyboard.type(' She', { delay: 60 })
  const before = await where(page)
  expect(before.focused).toBe(true)
  expect(before.scroll).toBeGreaterThan(500)
  // The autosave, a second after the last key: the file gets its id, the address follows.
  await expect(page).not.toHaveURL(/scene=path/, { timeout: 10000 })
  // The writer goes straight on.
  await page.keyboard.type(' waited', { delay: 60 })
  await expect(text).toContainText('counted the crates twice. She waited')
  const after = await where(page)
  expect(after.focused).toBe(true)
  expect(Math.abs(after.scroll - before.scroll)).toBeLessThan(120)
  // Nothing went to the top of the scene.
  expect((await text.textContent())!.startsWith('Rain on morning 0,')).toBe(true)
})

test('a scene added elsewhere in the book, while writing in the whole book', async ({ page }) => {
  await addFile(
    page,
    'Manuscript/21 Long/01 Harbour.md',
    LONG,
    '---\nid: LONG0101\ntype: scene\n---\n\n',
  )
  await page.goto('/#/p/sample/write?scope=book&scene=LONG0101')
  const section = page.locator('section.scene-section[data-scene="LONG0101"]')
  await expect(section).toContainText('Rain on morning 59', { timeout: 30000 })
  const last = section.locator('p').last()
  await last.scrollIntoViewIfNeeded()
  await last.click()
  await page.keyboard.press('End')
  await page.keyboard.type(' abc', { delay: 60 })
  const before = await where(page)
  // Another app (or a co-author, or an agent) adds a scene in the first chapter.
  await page.evaluate(() =>
    (window as unknown as Outside).__shiroOutside(
      'sample',
      'Manuscript/01 Arrival/09 Added.md',
      '---\nid: ADDED01\ntype: scene\n---\n\nAdded elsewhere.\n',
    ),
  )
  await expect(page.locator('section.scene-section[data-scene="ADDED01"]')).toBeAttached({
    timeout: 10000,
  })
  // The view was made again with the new scene in it: the writer goes straight on.
  await page.waitForTimeout(300)
  await page.keyboard.type('XYZ', { delay: 60 })
  await expect(section).toContainText('counted the crates twice. abcXYZ')
  const after = await where(page)
  expect(after.focused).toBe(true)
  // The line being written is where it was on the page, with a scene more above it.
  expect(Math.abs(after.line - before.line)).toBeLessThan(60)
})

test('a scene’s first save, while writing in the whole book', async ({ page }) => {
  await addFile(page, 'Manuscript/21 Long/02 Inn.md', LONG)
  const id = await sceneId(page, 'Inn')
  await page.goto(`/#/p/sample/write?scope=book&scene=${encodeURIComponent(id)}`)
  const inn = page.locator('section.scene-section').filter({ hasText: 'Rain on morning 0,' })
  await expect(inn).toContainText('Rain on morning 59', { timeout: 30000 })
  const last = inn.locator('p').last()
  await last.scrollIntoViewIfNeeded()
  await last.click()
  await page.keyboard.press('End')
  await page.keyboard.type(' She', { delay: 60 })
  const before = await where(page)
  // The autosave gives the file its id: the scene is another one to the view, made again.
  await expect(inn).not.toHaveAttribute('data-scene', /^path:/, { timeout: 10000 })
  await page.waitForTimeout(300)
  await page.keyboard.type(' waited', { delay: 60 })
  await expect(inn).toContainText('counted the crates twice. She waited')
  const after = await where(page)
  expect(after.focused).toBe(true)
  expect(Math.abs(after.line - before.line)).toBeLessThan(60)
})

test('a scene’s first save: undo takes back the last words', async ({ page }) => {
  await addFile(page, 'Manuscript/21 Long/02 Inn.md', LONG)
  const id = await sceneId(page, 'Inn')
  await page.goto(`/#/p/sample/write?scene=${encodeURIComponent(id)}`)
  const text = page.getByRole('textbox', { name: /^Text of/ })
  await expect(text).toContainText('Rain on morning 59')
  await text.click()
  await toEnd(page)
  await page.keyboard.type(' She', { delay: 60 })
  // The autosave gives the file its id.
  await expect(page).not.toHaveURL(/scene=path/, { timeout: 10000 })
  await page.keyboard.type(' waited', { delay: 60 })
  await expect(text).toContainText('counted the crates twice. She waited')
  await page.keyboard.press(`${mod}+z`)
  await expect(text).toContainText('counted the crates twice. She')
  await expect(text).not.toContainText('She waited')
  await page.keyboard.press(`${mod}+z`)
  await expect(text).not.toContainText('twice. She')
  expect((await text.textContent())!.endsWith('counted the crates twice.')).toBe(true)
})

test('a new spelling makes the editor again: undo and redo go on as before', async ({ page }) => {
  await addFile(
    page,
    'Manuscript/21 Long/01 Harbour.md',
    LONG,
    '---\nid: LONG0101\ntype: scene\n---\n\n',
  )
  await page.goto('/#/p/sample/write?scene=LONG0101')
  const text = page.getByRole('textbox', { name: /^Text of/ })
  await expect(text).toContainText('Rain on morning 59')
  await text.click()
  await toEnd(page)
  await page.keyboard.type(' She waited.', { delay: 40 })
  // A pause: the next words are another thing to undo.
  await page.waitForTimeout(800)
  await page.keyboard.type(' Nobody came.', { delay: 40 })
  await page.waitForTimeout(800)
  await page.keyboard.type(' Undone.', { delay: 40 })
  await page.keyboard.press(`${mod}+z`)
  await expect(text).not.toContainText('Undone.')
  const before = await where(page)
  // A co-author, or Publish beside the text, gives the book another spelling.
  await page.evaluate(() => {
    const pm = document.querySelector('.scene-editor .ProseMirror') as Element & { old?: boolean }
    pm.old = true
    const app = document.querySelector('#app') as unknown as {
      __vue_app__: { config: { globalProperties: { $pinia: { _s: Map<string, unknown> } } } }
    }
    const workspace = app.__vue_app__.config.globalProperties.$pinia._s.get('workspace') as {
      vault: { project: { spelling?: string } }
      version: number
    }
    workspace.vault.project.spelling = 'en-US'
    workspace.version++
  })
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const pm = document.querySelector('.scene-editor .ProseMirror') as
            (Element & { old?: boolean }) | null
          return !!pm && !pm.old
        }),
      { timeout: 10000 },
    )
    .toBe(true)
  await expect(text).toContainText('twice. She waited. Nobody came.')
  const after = await where(page)
  expect(after.focused).toBe(true)
  expect(Math.abs(after.scroll - before.scroll)).toBeLessThan(120)
  // What was undone before can still be done again, then taken back with the words before it.
  await page.keyboard.press(`${mod}+Shift+z`)
  await expect(text).toContainText('Nobody came. Undone.')
  await page.keyboard.press(`${mod}+z`)
  await page.keyboard.press(`${mod}+z`)
  await expect(text).toContainText('twice. She waited.')
  await expect(text).not.toContainText('Nobody came.')
  await page.keyboard.press(`${mod}+z`)
  expect((await text.textContent())!.endsWith('counted the crates twice.')).toBe(true)
  // And the writer goes straight on.
  await page.keyboard.type(' Then rain.', { delay: 40 })
  await expect(text).toContainText('counted the crates twice. Then rain.')
})
