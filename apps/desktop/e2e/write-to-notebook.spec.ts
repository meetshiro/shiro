import { expect, test, type JSHandle, type Locator, type Page } from '@playwright/test'

// A scene, a chapter or a passage dragged out of Write (docs/design, "Dragging into the
// Notebook"): only the places that take it stay clear of the mist, resting on the Notebook's icon
// opens it, letting go there asks for a folder, drops move unless Alt is held, and every drop can
// be undone.
const SHOTS = process.env.DRAG_SHOTS

async function shot(page: Page, name: string) {
  if (!SHOTS) return
  await page.waitForTimeout(450)
  await page.screenshot({ path: `${SHOTS}/${name}` })
}

function seed(
  page: Page,
  locale: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja' = 'en',
  theme: 'paper' | 'ink' = 'paper',
) {
  return page.addInitScript(
    ({ locale, theme }) => {
      if (!sessionStorage.getItem('seeded')) {
        localStorage.clear()
        localStorage.setItem(
          'shiro.ui',
          JSON.stringify({ locale, theme, editor: { view: 'scene', viewChosen: true } }),
        )
        sessionStorage.setItem('seeded', '1')
      }
    },
    { locale, theme },
  )
}

async function tree(page: Page) {
  await page.getByRole('navigation', { name: 'Outline' }).hover()
  const asTree = page.getByRole('button', { name: 'Show as a tree' })
  const t = page.getByTestId('outline-tree')
  // The outline opens under the pointer, as a tree already or with the button that makes it one.
  await expect(asTree.or(t).first()).toBeVisible()
  if (await asTree.isVisible()) await asTree.click()
  await expect(t).toBeVisible()
  return t
}

/** The Notebook on the rail: the lens pill's, or the series' own beside the books. */
const notebookIcon = (page: Page) =>
  page.locator('[data-lens="world"], [data-testid="rail-notebook"]').first()

type Dt = JSHandle<DataTransfer>
/**
 * A drag's data, and the dragover a browser keeps sending while the pointer rests (on the window
 * only, so no spot takes it): without it, the app ends a drag it no longer hears from.
 */
const transfer = (page: Page, alt = false): Promise<Dt> =>
  page.evaluateHandle((alt) => {
    const dt = new DataTransfer()
    const w = window as unknown as { hum?: number; at?: { x: number; y: number } }
    clearInterval(w.hum)
    w.hum = window.setInterval(() => {
      const at = w.at ?? { x: 0, y: 0 }
      window.dispatchEvent(
        new DragEvent('dragover', { dataTransfer: dt, altKey: alt, clientX: at.x, clientY: at.y }),
      )
    }, 200)
    return dt
  }, alt)

/** The pointer over the middle of `target` (or `y` of its height), holding the drag. */
async function over(target: Locator, dt: Dt, opts: { y?: number; alt?: boolean } = {}) {
  const box = (await target.boundingBox())!
  const at = {
    dataTransfer: dt,
    clientX: box.x + box.width / 2,
    clientY: box.y + box.height * (opts.y ?? 0.5),
    altKey: !!opts.alt,
  }
  await target
    .page()
    .evaluate((p) => ((window as unknown as { at?: { x: number; y: number } }).at = p), {
      x: at.clientX,
      y: at.clientY,
    })
  await target.dispatchEvent('dragenter', at)
  await target.dispatchEvent('dragover', at)
  return at
}
async function letGo(target: Locator, dt: Dt, opts: { y?: number; alt?: boolean } = {}) {
  const at = await over(target, dt, opts)
  await target.dispatchEvent('drop', at)
  await target.page().evaluate(() => {
    clearInterval((window as unknown as { hum?: number }).hum)
    window.dispatchEvent(new DragEvent('dragend'))
  })
}

test('a scene rests on the Notebook, which opens, and moves into a folder with Undo', async ({
  page,
}) => {
  await seed(page)
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  const outline = await tree(page)
  const dt = await transfer(page)

  await outline.getByRole('link', { name: /^The Ferry,/ }).dispatchEvent('dragstart', {
    dataTransfer: dt,
  })
  // The window goes under the mist; the outline and the Notebook's icon stay clear.
  await expect(page.getByTestId('drop-mist')).toBeVisible()
  const icon = notebookIcon(page)
  await over(icon, dt)
  await expect(page.getByTestId('drag-hint')).toContainText('Hold to open')
  await expect(icon).toHaveAttribute('data-holding', '')
  await shot(page, 'en-paper-1-hold.png')

  // Held, the Notebook opens under the drag; Write and its outline go.
  await expect(page).toHaveURL(/\/world/, { timeout: 3000 })
  const places = page.locator('.head[data-dir="Places"]')
  await expect(places).toBeVisible()
  await over(places, dt)
  await expect(page.getByTestId('drag-hint')).toContainText('Move to Places')
  await shot(page, 'en-paper-2-folder.png')
  await letGo(places, dt)

  const note = page.getByTestId('world-note')
  await expect(note).toContainText('as The Ferry')
  await expect(page.getByTestId('world-outline')).toContainText('The Ferry')
  await expect(page.getByTestId('drop-mist')).toHaveCount(0)

  // It left Write.
  await page.locator('[data-lens="write"]').click()
  const back = await tree(page)
  await expect(back.getByRole('link', { name: /^The Ferry,/ })).toHaveCount(0)

  // Undo, from the note at the foot of the Notebook's outline, puts a scene back.
  const dt2 = await transfer(page)
  await back.getByRole('link', { name: /^Low Tide,/ }).dispatchEvent('dragstart', {
    dataTransfer: dt2,
  })
  await over(notebookIcon(page), dt2)
  await expect(page).toHaveURL(/\/world/, { timeout: 3000 })
  await letGo(page.locator('.head[data-dir="Places"]'), dt2)
  await expect(note).toContainText('as Low Tide')
  await page.getByTestId('world-note-undo').click()
  await expect(page.getByTestId('world-outline')).not.toContainText('Low Tide')
  await page.locator('[data-lens="write"]').click()
  await expect((await tree(page)).getByRole('link', { name: /^Low Tide,/ })).toHaveCount(1)
})

test('let go on the icon, the folder menu waits over a blur; Alt copies', async ({ page }) => {
  await seed(page)
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  const outline = await tree(page)
  const icon = notebookIcon(page)

  // Let go at once: the menu asks for a folder; outside it nothing can be clicked.
  let dt = await transfer(page)
  await outline.getByRole('link', { name: /^Salt Flats,/ }).dispatchEvent('dragstart', {
    dataTransfer: dt,
  })
  await letGo(icon, dt)
  const menu = page.getByTestId('notebook-menu')
  await expect(menu).toBeVisible()
  await expect(menu).toContainText('Move')
  await expect(menu).toContainText('Salt Flats')
  await shot(page, 'en-paper-3-menu.png')
  await page.mouse.click(900, 700)
  await expect(menu).toHaveClass(/shaking/)
  await page.keyboard.press('Escape')
  await expect(menu).toHaveCount(0)
  await expect(outline.getByRole('link', { name: /^Salt Flats,/ })).toHaveCount(1)

  // With Alt, the scene is copied: it stays in Write.
  dt = await transfer(page, true)
  await outline.getByRole('link', { name: /^Salt Flats,/ }).dispatchEvent('dragstart', {
    dataTransfer: dt,
    altKey: true,
  })
  await expect(page.getByTestId('drag-copy')).toBeVisible()
  await letGo(icon, dt, { alt: true })
  await expect(menu).toContainText('Copy')
  await menu.getByTestId('notebook-menu-row').filter({ hasText: 'Lore' }).click()
  const notice = page.getByTestId('notice')
  await expect(notice).toContainText('Copied to')
  await expect(notice).toContainText('Salt Flats')
  await expect(outline.getByRole('link', { name: /^Salt Flats,/ })).toHaveCount(1)
  await shot(page, 'en-paper-4-copied.png')

  // Open goes to the entry, which says it was copied from the book.
  await page.getByTestId('notice-also').click()
  await expect(page).toHaveURL(/\/world.*entry=/)
  await expect(page.getByTestId('entry-came-from')).toHaveText('Copied from the book')
})

test('a scene on a character adds them to its cast; a chapter goes to the chat', async ({
  page,
}) => {
  await seed(page)
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  const outline = await tree(page)

  // The chat takes a chapter as a pin, and nothing moves.
  let dt = await transfer(page)
  await outline.getByRole('link', { name: 'Chapter 2', exact: true }).dispatchEvent('dragstart', {
    dataTransfer: dt,
  })
  const panel = page.getByTestId('shiro-panel')
  if (await panel.isVisible()) {
    await letGo(panel.locator('form.composer'), dt)
    await expect(panel.locator('.pins')).toContainText('Chapter 2')
  } else {
    await letGo(page.getByTestId('shiro-toggle'), dt)
    await expect(page.getByTestId('shiro-panel').locator('.pins')).toContainText('Chapter 2')
  }
  await expect(outline.getByRole('link', { name: 'Chapter 2', exact: true })).toHaveCount(1)

  // Rested on the Notebook, then let go on Joss: Salt Flats takes Joss in its cast.
  dt = await transfer(page)
  await outline.getByRole('link', { name: /^Salt Flats,/ }).dispatchEvent('dragstart', {
    dataTransfer: dt,
  })
  await over(notebookIcon(page), dt)
  await expect(page).toHaveURL(/\/world/, { timeout: 3000 })
  const joss = page.locator('.row.entry').filter({ hasText: 'Joss' }).first()
  await expect(joss).toBeVisible()
  await over(joss, dt)
  await expect(page.getByTestId('drag-hint')).toContainText('Add Joss Tamberlane to the cast')
  await letGo(joss, dt)
  await expect(page.getByTestId('world-note')).toContainText(
    'Joss Tamberlane is now in the cast of Salt Flats',
  )
})

test('a selected passage moves into the Notebook as an entry', async ({ page }) => {
  await seed(page)
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  const text = page.locator('.scene-editor .ProseMirror')
  await expect(text).toBeVisible()
  const para = text.locator('p').first()
  const words = (await para.innerText()).trim()
  await para.click({ clickCount: 3 })

  const dt = await transfer(page)
  const box = (await para.boundingBox())!
  await para.dispatchEvent('dragstart', {
    dataTransfer: dt,
    clientX: box.x + 20,
    clientY: box.y + Math.min(10, box.height / 2),
  })
  await expect(page.getByTestId('drop-mist')).toBeVisible()
  await letGo(notebookIcon(page), dt)
  const menu = page.getByTestId('notebook-menu')
  await expect(menu).toBeVisible()
  await menu.getByTestId('notebook-menu-root').click()
  await expect(page.getByTestId('notice')).toContainText('Moved to')
  await expect(text).not.toContainText(words.slice(0, 30))
})

test('French, ink: the folder menu in the book’s language', async ({ page }) => {
  await seed(page, 'fr', 'ink')
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await page
    .getByRole('navigation', { name: 'Plan' })
    .hover()
    .catch(() => undefined)
  const t = page.getByTestId('outline-tree')
  const asTree = page.getByRole('button', { name: 'Afficher en arborescence' })
  if (await asTree.isVisible().catch(() => false)) await asTree.click()
  await expect(t).toBeVisible()
  const dt = await transfer(page)
  await t.locator('a[data-scene]').first().dispatchEvent('dragstart', { dataTransfer: dt })
  await letGo(notebookIcon(page), dt)
  const menu = page.getByTestId('notebook-menu')
  await expect(menu).toContainText('Déplacer')
  await expect(menu.getByTestId('notebook-menu-cancel')).toHaveText('Annuler')
  await shot(page, 'fr-ink-menu.png')
})
