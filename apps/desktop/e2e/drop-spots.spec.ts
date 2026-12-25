import { expect, test, type Locator, type Page } from '@playwright/test'

// While a file is dragged over the window, the places that take it show themselves: the rest of
// the app goes under a paper mist, each spot gets a dashed edge and a label, the spot under the
// file a veil, and a spot that cannot take the file greys and says why.
const SHOTS = process.env.DROP_SHOTS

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

/** A picture for the PR, once the spots have faded in. */
async function shot(page: Page, name: string) {
  if (!SHOTS) return
  await page.waitForTimeout(500)
  await page.screenshot({ path: `${SHOTS}/${name}` })
}

const PNG =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII='

/** A drag of these files, as the webview hands it to the page. */
function files(page: Page, list: { name: string; type: string }[]) {
  return page.evaluateHandle(
    ({ list, png }) => {
      const dt = new DataTransfer()
      for (const f of list) {
        const body =
          f.type === 'image/png' ? Uint8Array.from(atob(png), (c) => c.charCodeAt(0)) : 'x'
        dt.items.add(new File([body], f.name, { type: f.type }))
      }
      return dt
    },
    { list, png: PNG },
  )
}
/** The file comes into the window and rests over `target`. */
async function hold(target: Locator, data: Awaited<ReturnType<typeof files>>) {
  await target.dispatchEvent('dragenter', { dataTransfer: data })
  await target.dispatchEvent('dragover', { dataTransfer: data })
}

test('a dragged image shows where it can go, and a drop anywhere on the chat lands', async ({
  page,
}) => {
  await seed(page)
  await page.goto('/#/p/sample/write')
  const panel = page.getByTestId('shiro-panel')
  await expect(panel).toBeVisible()
  const dt = await files(page, [{ name: 'lighthouse.png', type: 'image/png' }])

  await hold(panel.locator('.messages, .empty, [data-testid="shiro-start"], header').first(), dt)
  await expect(page.getByTestId('drop-mist')).toBeVisible()
  await expect(panel.getByText('Drop to show Shiro')).toBeVisible()
  // The Inbox on the rail takes files too.
  await expect(page.getByTestId('inbox-button').locator('.drop-spot.shown')).toHaveCount(1)
  await shot(page, 'en-paper-1-chat.png')

  // Dropped on the panel, away from the message box, the image joins the message.
  await panel.dispatchEvent('drop', { dataTransfer: dt })
  await expect(page.getByTestId('drop-mist')).toHaveCount(0)
  await expect(panel).toContainText('lighthouse.png')
})

test('files dropped on the Inbox button are kept, one item each', async ({ page }) => {
  await seed(page)
  await page.goto('/#/p/sample/write')
  const button = page.getByTestId('inbox-button')
  await expect(button).toHaveAttribute('aria-label', 'Inbox')
  const dt = await files(page, [{ name: 'map.png', type: 'image/png' }])
  await hold(button, dt)
  await expect(page.getByText('Keep in the Inbox')).toBeVisible()
  await shot(page, 'en-paper-2-inbox.png')
  await button.dispatchEvent('drop', { dataTransfer: dt })
  await expect(button).toHaveAttribute('aria-label', /1/)
})

test('the closed chat takes a file and opens with it', async ({ page }) => {
  await seed(page)
  await page.goto('/#/p/sample/write')
  await page
    .getByTestId('shiro-panel')
    .getByRole('button', { name: /^Hide Shiro/ })
    .click()
  const seal = page.getByTestId('shiro-toggle')
  const dt = await files(page, [{ name: 'harbour.png', type: 'image/png' }])
  await hold(seal, dt)
  await expect(page.getByText('Show Shiro')).toBeVisible()
  await seal.dispatchEvent('drop', { dataTransfer: dt })
  await expect(page.getByTestId('shiro-panel')).toContainText('harbour.png')
})

test('a World entry shows itself as a drop spot', async ({ page }) => {
  await seed(page, 'fr', 'ink')
  await page.goto('/#/p/sample/world?entry=SAMPLEW001')
  const entry = page.locator('article.entry')
  await expect(entry).toBeVisible()
  await hold(entry, await files(page, [{ name: 'phare.png', type: 'image/png' }]))
  await expect(entry.locator('.drop-spot.hot')).toHaveCount(1)
  await expect(page.getByTestId('drop-mist')).toBeVisible()
  await shot(page, 'fr-ink-3-entry.png')
})

test('a PDF is turned away from the cover, with the reason, while still in the air', async ({
  page,
}) => {
  await seed(page)
  await page.goto('/#/p/sample/publish')
  const cover = page.getByTestId('cover-drop').first()
  await expect(cover).toBeVisible()
  await hold(cover, await files(page, [{ name: 'map.pdf', type: 'application/pdf' }]))
  await expect(cover.getByText('JPEG or PNG only')).toBeVisible()
  await expect(cover.locator('.drop-spot.refuse')).toHaveCount(1)
  await shot(page, 'en-paper-4-cover-refused.png')
})
