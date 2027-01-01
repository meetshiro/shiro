import { expect, test, type Page } from '@playwright/test'
import { newInWorld } from './worldNew'

const mod = process.platform === 'darwin' ? 'Meta' : 'Control'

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

const PAGE = `<!doctype html><html lang="en"><head>
<title>The lamplighters’ strike | Harbour Notes</title>
<meta property="og:site_name" content="Harbour Notes">
<meta name="citation_author" content="Harlow, Ada">
<meta property="article:published_time" content="2019-03-09">
<link rel="stylesheet" href="/site.css">
</head><body><nav>Home · News</nav><article>
<h1>The lamplighters’ strike</h1>
<p>On the night of 9 March, not one lamp was lit between the river and the hill.</p>
<p><img src="/lamp.png" alt="The last lamp"></p>
<p>The strike lasted eleven days, and the council gave way on the twelfth.</p>
</article><footer>Harbour Notes</footer></body></html>`

// A 1×1 picture.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
)

/** The web, as the clipper sees it: one site, answering with CORS so the preview can read it. */
async function web(page: Page) {
  const cors = { 'access-control-allow-origin': '*' }
  await page.route('https://notes.example/**', (route) => {
    const u = new URL(route.request().url())
    if (u.pathname === '/strike')
      return route.fulfill({ contentType: 'text/html; charset=utf-8', headers: cors, body: PAGE })
    if (u.pathname === '/site.css')
      return route.fulfill({ contentType: 'text/css', headers: cors, body: 'body{color:#222}' })
    if (u.pathname === '/lamp.png')
      return route.fulfill({ contentType: 'image/png', headers: cors, body: PNG })
    return route.fulfill({ status: 404, headers: cors, body: '' })
  })
}

const entry = (page: Page, name: string) => page.getByRole('article', { name, exact: true })

/** Drags across words in the article, as a reader does. */
async function selectIn(page: Page, words: string) {
  const p = page.getByTestId('clip-article').locator('p', { hasText: words }).first()
  const r = await p.evaluate((el, w) => {
    const node = [...el.childNodes].find((n) => n.textContent?.includes(w))!
    const at = node.textContent!.indexOf(w)
    const range = document.createRange()
    range.setStart(node, at)
    range.setEnd(node, at + w.length)
    const b = range.getBoundingClientRect()
    return { x: b.left, y: b.top + b.height / 2, right: b.right }
  }, words)
  await page.mouse.move(r.x + 1, r.y)
  await page.mouse.down()
  await page.mouse.move(r.right - 1, r.y, { steps: 6 })
  await page.mouse.up()
}

test('a web page becomes a source with its article, read and cited beside the text', async ({
  page,
}) => {
  await web(page)
  await page.goto('/#/p/long-shift/research')
  await newInWorld(page, 'Source')
  const dialog = page.getByRole('dialog', { name: 'Add a source' })
  await dialog
    .getByRole('textbox', { name: /DOI, ISBN or URL/ })
    .fill('https://notes.example/strike')
  await dialog.getByRole('button', { name: 'Look up' }).click()
  await expect(dialog.getByRole('textbox', { name: 'Title' })).toHaveValue(
    'The lamplighters’ strike',
  )
  await expect(dialog.getByRole('textbox', { name: 'Journal, book or site' })).toHaveValue(
    'Harbour Notes',
  )
  await expect(dialog.getByTestId('source-keep-clip')).toContainText(
    '3 files, kept with the source',
  )
  await dialog.getByRole('button', { name: 'Save' }).click()

  const source = entry(page, 'The lamplighters’ strike')
  await expect(source).toContainText('Harlow')
  await expect(source).toContainText(/Copy of the page taken on/)
  await source.getByTestId('source-open-clip').click()

  await expect(page).toHaveURL(/\/write/)
  const pane = page.getByTestId('beside-pane')
  await expect(pane).toContainText('Source · Web page')
  const article = pane.getByTestId('clip-article')
  await expect(article).toContainText('not one lamp was lit between the river and the hill')
  await expect(article.locator('img')).toHaveAttribute('src', /^blob:/)

  const text = page.getByRole('textbox', { name: 'Text of Night Work' })
  await text.click()
  await page.keyboard.press(`${mod}+End`)

  await selectIn(page, 'eleven days')
  await page.getByTestId('pdf-toolbar').getByTestId('pdf-highlight-evidence').click()
  const mark = pane.getByTestId('clip-mark')
  await expect(mark).toHaveCount(1)
  await expect(mark).toHaveText('eleven days')
  await mark.click()
  await page.getByTestId('pdf-mark-cite').click()
  await expect(text).toContainText('[@harlow2019]')

  // The copy of the page, shown with nothing in it allowed to run.
  await pane.getByTestId('clip-view-page').click()
  const frame = pane.getByTestId('clip-page')
  await expect(frame).toHaveAttribute('sandbox', '')
  await expect(frame.contentFrame().locator('article')).toContainText('not one lamp was lit')
})

test('a link in the Inbox is clipped, then filed as a source', async ({ page }) => {
  await web(page)
  await page.goto('/#/p/long-shift/write')
  await page.getByTestId('inbox-button').click()
  const sheet = page.getByTestId('inbox-sheet')
  const field = page.getByTestId('inbox-field')
  await field.fill('https://notes.example/strike')
  await field.press('Enter')
  const item = sheet.getByTestId('inbox-item')
  await item.getByTestId('inbox-more').click()
  await page.getByTestId('inbox-clip').click()
  await expect(sheet).toContainText('Clipped “The lamplighters’ strike”.')
  await expect(item).toContainText('The lamplighters’ strike')
  await expect(item).toContainText(`page ${new Date().getFullYear()}`)

  await item.getByTestId('inbox-move').click()
  await page.getByTestId('inbox-to-entry').hover({ position: { x: 4, y: 8 } })
  await page.getByRole('menuitem', { name: 'Source', exact: true }).press('Enter')
  await expect(sheet).toContainText('Filed as “The lamplighters’ strike”.')
  // The sheet stays open over the page until it is closed.
  await page.getByTestId('inbox-button').click()
  await expect(sheet).toBeHidden()
  await page.goto('/#/p/long-shift/research')
  await page
    .getByRole('navigation', { name: 'Entries' })
    .getByRole('link', { name: 'The lamplighters’ strike' })
    .click()
  const source = entry(page, 'The lamplighters’ strike')
  await expect(source.getByTestId('source-open-clip')).toBeVisible()
  await expect(source).toContainText('Harbour Notes')
})
