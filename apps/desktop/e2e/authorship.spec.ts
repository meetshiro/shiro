import { expect, test, type Page } from '@playwright/test'
import { openPart } from './drawer'

// The authorship record: what the writer types and pastes is recorded per scene, shown over the
// text, replayed, and summed up in Publish with a signed process report.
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
const saved = (page: Page) =>
  expect(page.locator('[data-save]')).toHaveAttribute('data-save', 'saved', { timeout: 5000 })

/** A paste as the system clipboard would deliver it, with the HTML Google Docs puts there. */
function paste(page: Page, plain: string, html: string) {
  return page.evaluate(
    ({ plain, html }) => {
      const data = new DataTransfer()
      data.setData('text/plain', plain)
      data.setData('text/html', html)
      document.activeElement?.dispatchEvent(
        new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }),
      )
    },
    { plain, html },
  )
}

test('records typed and pasted text, shows it, replays it and reports it', async ({ page }) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await expect(text(page)).toBeFocused()
  await page.keyboard.press('Control+End')
  await page.keyboard.press('Enter')
  await page.keyboard.type('Mara walked to the quay. ')
  await paste(
    page,
    'The ferry was already gone.',
    '<meta charset="utf-8"><b id="docs-internal-guid-1">The ferry was already gone.</b>',
  )
  await saved(page)

  // The overlay: pasted text is marked, the writer's own is not, and the legend sums it up.
  await page.getByTestId('scene-page-toggle').click()
  await openPart(page, 'authorship')
  const pasted = text(page).locator('.au[data-o="pasted"]')
  await expect(pasted).toHaveText('The ferry was already gone.')
  await expect(text(page).locator('.au[data-o="typed"]').last()).toContainText('Mara walked')
  const dock = page.getByTestId('authorship-panel')
  await expect(dock).toContainText('Pasted')
  await expect(dock).toContainText('Not recorded')

  await pasted.hover()
  await expect(page.getByTestId('authorship-card')).toContainText('From Google Docs')

  // A chip brings one origin forward.
  await dock.locator('[data-kind="pasted"]').click()
  await expect(page.locator('.scene-editor[data-au-focus="pasted"]')).toHaveCount(1)
  await dock.locator('[data-kind="pasted"]').click()

  // Replay plays the scene's writing back from its log.
  await page.getByTestId('authorship-replay').click()
  const replay = page.getByTestId('authorship-replay-dialog')
  await expect(replay).toBeVisible()
  await expect(page.getByTestId('replay-intact')).toHaveText(/Log verified/)
  await expect(page.getByTestId('replay-text')).toContainText('The ferry was already gone.')
  await page.getByTestId('replay-play').click()
  await expect(page.getByTestId('replay-text')).not.toContainText('The ferry was already gone.')
  await page.keyboard.press('Escape')

  // Publish: the book's share of each origin, every scene, and the signed report.
  await page.goto('/#/p/sample/publish?section=authorship')
  await expect(page.getByTestId('authorship-hero')).toContainText('manually written')
  await expect(page.getByTestId('authorship-chain')).toContainText('Log verified')
  const download = page.waitForEvent('download')
  await page.getByTestId('authorship-save-json').click()
  const file = await download
  const report = JSON.parse(
    await new Promise<string>((resolve) => {
      void file.createReadStream().then((s) => {
        let out = ''
        s.on('data', (c) => (out += c))
        s.on('end', () => resolve(out))
      })
    }),
  )
  expect(report.format).toBe('shiro.process-report/1')
  expect(report.tally.pasted).toBe(5)
  expect(report.tally.typed).toBeGreaterThanOrEqual(5)
  expect(report.signature.alg).toBe('ECDSA-P256-SHA256')
})

test('the record can be turned off, which hides the overlay', async ({ page }) => {
  await page.goto('/#/p/sample/publish?section=authorship')
  const record = page.getByTestId('authorship-record')
  await expect(record).toHaveAttribute('aria-checked', 'true')
  await record.click()
  await expect(record).toHaveAttribute('aria-checked', 'false')
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await expect(text(page)).toBeVisible()
  await page.getByTestId('scene-page-toggle').click()
  await expect(page.getByTestId('section-authorship')).toHaveCount(0)
})
