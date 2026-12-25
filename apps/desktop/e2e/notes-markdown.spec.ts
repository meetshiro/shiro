import { expect, test } from '@playwright/test'

// An entry's notes are Markdown, as Shiro's agent writes them, edited as they read: headings, bold
// and lists formatted in place, each [[link]] drawn as in Write and opened with Cmd-click. Leaving
// the notes saves them; the file keeps the Markdown.

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('seeded')) {
      localStorage.clear()
      localStorage.setItem(
        'shiro.ui',
        JSON.stringify({
          locale: 'en',
          theme: 'paper',
          shiroOpen: false,
          editor: { view: 'scene', viewChosen: true },
        }),
      )
      sessionStorage.setItem('seeded', '1')
    }
  })
})

const MD = `## Background
- **Mother:** a ferry cook.
- **Home:** [[Rousse|the old keeper's]] house, by [[Nowhere Street]].

She keeps the *north* light.`

test('notes written in Markdown read as styled text, with links into the World', async ({
  page,
}) => {
  await page.goto('/#/p/sample/world?entry=SAMPLEW001')
  const mara = page.getByRole('article', { name: 'Mara Vey', exact: true })
  const notes = mara.getByTestId('notes-source')
  await notes.click()
  await expect(notes).toBeFocused()
  await page.keyboard.press('ControlOrMeta+a')
  // Pasted Markdown (as from a chat reply) comes in formatted.
  await notes.evaluate((el, text) => {
    const data = new DataTransfer()
    data.setData('text/plain', text)
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true }))
  }, MD)
  await expect(notes.getByRole('heading', { level: 2 })).toHaveText('Background')
  await expect(notes.locator('li strong')).toHaveText(['Mother:', 'Home:'])
  await expect(notes.locator('em')).toHaveText('north')
  await expect(notes).not.toContainText('**')
  // A name that matches nothing reads as a dashed name, not a link.
  await expect(
    notes.locator('.wikilink.missing').filter({ hasText: /^Nowhere Street$/ }),
  ).toHaveCount(1)

  // Typed formatting: Cmd+B makes the next words bold.
  await page.keyboard.press('ControlOrMeta+End')
  await page.keyboard.press('Enter')
  await page.keyboard.press('ControlOrMeta+b')
  await page.keyboard.type('Never at sea')
  await page.keyboard.press('ControlOrMeta+b')
  await expect(notes.locator('strong', { hasText: 'Never at sea' })).toHaveCount(1)

  // A [[link]] opens what it names with Cmd-click, and what was just typed is saved first.
  await notes
    .locator('.wikilink:not(.missing)')
    .first()
    .click({ modifiers: ['ControlOrMeta'] })
  await expect(page.getByRole('article', { name: 'Rousse', exact: true })).toBeVisible()
  await page.goto('/#/p/sample/world?entry=SAMPLEW001')
  await expect(notes.getByRole('heading', { level: 2 })).toHaveText('Background')
  await expect(notes.locator('strong', { hasText: 'Never at sea' })).toHaveCount(1)
  await notes.click()
  await page.keyboard.press('Escape')
  await expect(notes).not.toBeFocused()
})

test('notes with a table read formatted and open as Markdown, so nothing in them is lost', async ({
  page,
}) => {
  await page.goto('/#/p/sample/world?entry=SAMPLEW001')
  const mara = page.getByRole('article', { name: 'Mara Vey', exact: true })
  await expect(mara.getByTestId('notes-source')).toBeVisible()
  const TABLE = `Her crossings, as [[Rousse]] logged them:

| Day | Tide |
| --- | --- |
| Monday | low |`
  await page.evaluate(async (body) => {
    const app = (
      document.querySelector('#app') as unknown as {
        __vue_app__: { config: { globalProperties: { $pinia: { _s: Map<string, unknown> } } } }
      }
    ).__vue_app__
    const ws = app.config.globalProperties.$pinia._s.get('workspace') as {
      world: { update: (id: string, patch: object, body: string) => Promise<unknown> }
      touchWorld: () => void
    }
    await ws.world.update('SAMPLEW001', {}, body)
    ws.touchWorld()
  }, TABLE)

  // At rest the table reads as a table, and a plain click on a [[link]] would open it.
  const shown = mara.getByTestId('notes-shown')
  await expect(shown.locator('table td')).toHaveText(['Monday', 'low'])
  await expect(shown).not.toContainText('[[')
  // A click opens the Markdown in a plain box, all of it.
  await shown.getByText('Her crossings').click()
  const source = mara.getByTestId('notes-source')
  await expect(source).toBeFocused()
  await expect(source).toHaveValue(TABLE)
  await page.keyboard.press('ControlOrMeta+End')
  await page.keyboard.type('\n| Tuesday | high |')
  await page.keyboard.press('Escape')
  await expect(shown.locator('table td')).toHaveText(['Monday', 'low', 'Tuesday', 'high'])
  await shown.getByRole('link', { name: 'Rousse' }).click()
  await expect(page.getByRole('article', { name: 'Rousse', exact: true })).toBeVisible()
})
