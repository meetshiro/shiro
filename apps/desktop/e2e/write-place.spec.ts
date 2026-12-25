import { expect, test, type Page } from '@playwright/test'

// Write closes while another lens shows (World, the Board) and opens again on the rail's Write:
// the writer is where they left it, the caret and the page, in the whole book and in a scene on
// its own (2026-12-21). Before, the whole book opened at its first scene and a scene at
// its top, the caret at its end.

function seed(page: Page, view?: 'scene') {
  return page.addInitScript((v) => {
    if (!sessionStorage.getItem('seeded')) {
      localStorage.clear()
      localStorage.setItem(
        'shiro.ui',
        JSON.stringify({
          locale: 'en',
          theme: 'paper',
          ...(v ? { editor: { view: v, viewChosen: true } } : {}),
        }),
      )
      sessionStorage.setItem('seeded', '1')
    }
  }, view)
}

const sheet = (page: Page) => page.locator('.ms', { has: page.locator('.ProseMirror') }).first()

/** The paragraph with the caret, the first words on the sheet and how far down they show. */
function place(page: Page) {
  return sheet(page).evaluate((ms) => {
    const sel = window.getSelection()
    const n = sel?.anchorNode
    const el = n ? (n.nodeType === 1 ? (n as Element) : n.parentElement) : null
    const b = ms.getBoundingClientRect()
    const words = (e: Element) =>
      (e instanceof HTMLInputElement ? e.value : (e.textContent ?? '')).trim()
    const top = [...ms.querySelectorAll('p, input.scene-heading')].find((p) => {
      const r = p.getBoundingClientRect()
      return !!words(p) && r.height > 0 && r.bottom > b.top + 1
    })
    return {
      caret: el?.closest('p')?.textContent?.slice(0, 40) ?? null,
      typing: !!document.activeElement?.closest('.ProseMirror'),
      top: top
        ? `${words(top).slice(0, 40)}@${Math.round(top.getBoundingClientRect().top - b.top)}`
        : null,
    }
  })
}

async function away(page: Page, lens: 'World' | 'Board') {
  if (lens === 'World') await page.getByRole('button', { name: 'World', exact: true }).click()
  else
    await page
      .getByRole('navigation', { name: 'Lens' })
      .getByRole('button', { name: 'Board' })
      .click()
  await expect(page).not.toHaveURL(/\/write/)
  await page
    .getByRole('navigation', { name: 'Lens' })
    .getByRole('button', { name: 'Write' })
    .click()
  await expect(page).toHaveURL(/\/write/)
}

for (const lens of ['World', 'Board'] as const) {
  test(`the whole book opens again on the page read, the caret where it was (${lens})`, async ({
    page,
  }) => {
    await seed(page)
    await page.setViewportSize({ width: 1200, height: 520 })
    await page.goto('/#/p/sample/write')
    await expect(page).toHaveURL(/scope=book/, { timeout: 15_000 })
    // The caret in the first chapter, then on through the book without it.
    const para = page.locator('.ProseMirror p').filter({ hasText: /\w{4}/ }).nth(1)
    await para.scrollIntoViewIfNeeded()
    await para.click()
    for (let i = 0; i < 6; i++) {
      await sheet(page).evaluate((el) => (el.scrollTop += 500))
      await page.waitForTimeout(150)
    }
    // Noted once the page is at rest.
    await page.waitForTimeout(600)
    const before = await place(page)
    expect(before.top).not.toBeNull()
    expect(before.top).not.toMatch(/^Salt Flats/)

    await away(page, lens)
    await expect(page).toHaveURL(/scope=book/)
    await expect.poll(() => place(page)).toEqual({ ...before, typing: true })
  })

  test(`a scene on its own opens again where it was, caret and page (${lens})`, async ({
    page,
  }) => {
    await seed(page, 'scene')
    await page.setViewportSize({ width: 1200, height: 520 })
    await page.goto('/#/p/sample/write')
    const para = page.locator('.ProseMirror p').filter({ hasText: /\w{4}/ }).nth(1)
    await para.scrollIntoViewIfNeeded()
    await para.click()
    await sheet(page).evaluate((el) => (el.scrollTop += 60))
    await page.waitForTimeout(300)
    const before = await place(page)
    expect(before.caret).toMatch(/^Rousse/)

    await away(page, lens)
    await expect.poll(() => place(page)).toEqual({ ...before, typing: true })
  })
}

test('a link to a scene still opens on it, whatever page the book kept', async ({ page }) => {
  await seed(page)
  await page.goto('/#/p/sample/write')
  await expect(page).toHaveURL(/scope=book/)
  await page.locator('.ProseMirror p').filter({ hasText: /\w{4}/ }).nth(1).click()
  await page.goto('/#/')
  await page.goto('/#/p/sample/write?scene=SAMPLE0302')
  await expect(page).toHaveURL(/scope=book/)
  await expect
    .poll(() =>
      page.evaluate(() =>
        window
          .getSelection()
          ?.anchorNode?.parentElement?.closest('[data-scene]')
          ?.getAttribute('data-scene'),
      ),
    )
    .toBe('SAMPLE0302')
})
