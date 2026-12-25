import { expect, test, type Page } from '@playwright/test'
import { pickOption } from './select'

// Create with Shiro (docs/world/create.md): a portrait from the entry's fields on the writer's
// Replicate key, one image a try, the chosen one as the main image, and the AI use report. No
// price is shown anywhere.

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
}
// A 1 × 1 PNG.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAwS2OUAAAAABJRU5ErkJggg==',
  'base64',
)

function seed(page: Page, replicateKey: boolean) {
  return page.addInitScript((replicateKey) => {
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
      if (replicateKey) sessionStorage.setItem('shiro.secret.replicate', 'r8_test')
      sessionStorage.setItem('seeded', '1')
    }
  }, replicateKey)
}

/**
 * Replicate's predictions: each one started is done at its first check, with an image, or a clip
 * when `clip` is set. Returns the runs started, by URL and body.
 */
async function replicate(page: Page, o: { clip?: boolean } = {}) {
  const runs: { url: string; body: { input: Record<string, unknown> }; auth: string }[] = []
  await page.route('https://api.replicate.com/**', async (r) => {
    const req = r.request()
    if (req.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: CORS })
    const url = req.url()
    // A picture over 256 KB goes up through the files API first.
    if (url.endsWith('/files'))
      return r.fulfill({
        headers: CORS,
        json: { urls: { get: 'https://api.replicate.com/v1/files/f1' } },
      })
    if (req.method() === 'POST') {
      runs.push({ url, body: req.postDataJSON(), auth: req.headers().authorization ?? '' })
      return r.fulfill({ headers: CORS, json: { id: `p${runs.length}`, status: 'starting' } })
    }
    const id = url.split('/').pop()
    return r.fulfill({
      headers: CORS,
      json: {
        id,
        status: 'succeeded',
        output: o.clip
          ? `https://replicate.delivery/${id}.mp4`
          : [`https://replicate.delivery/${id}.png`],
      },
    })
  })
  await page.route('https://replicate.delivery/**', (r) =>
    o.clip
      ? r.fulfill({ headers: { ...CORS, 'content-type': 'video/mp4' }, body: Buffer.from('clip') })
      : r.fulfill({ headers: { ...CORS, 'content-type': 'image/png' }, body: PNG }),
  )
  return runs
}

const entry = (page: Page, name: string) => page.getByRole('article', { name, exact: true })
async function openEntry(page: Page, name: string) {
  await page.goto('/#/p/sample/world')
  await page
    .getByRole('navigation', { name: 'Entries' })
    .getByRole('link', { name, exact: true })
    .click()
  await expect(entry(page, name)).toBeVisible()
}

test('without pictures on the plan, Make a picture opens the plans', async ({ page }) => {
  await seed(page, false)
  await openEntry(page, 'Rousse')
  await entry(page, 'Rousse').getByTestId('media-slot').click()
  await page.getByRole('menuitem', { name: 'Make a picture' }).click()
  const dialog = page.getByRole('dialog', { name: 'Make a picture of Rousse' })
  await expect(dialog).toContainText('Pictures use the extra credits of a Shiro plan.')
  await expect(dialog).not.toContainText('key')
  await dialog.getByRole('button', { name: 'See plans' }).click()
  await expect(page.getByRole('dialog', { name: 'Make a picture of Rousse' })).toHaveCount(0)
  await expect(page.getByTestId('plans-sheet')).toBeVisible()
})

test('a portrait from the entry’s fields becomes its main image and joins the AI report', async ({
  page,
}) => {
  await seed(page, true)
  const runs = await replicate(page)
  await openEntry(page, 'Rousse')
  await entry(page, 'Rousse').getByTestId('media-slot').click()
  await page.getByRole('menuitem', { name: 'Make a picture' }).click()
  const dialog = page.getByRole('dialog', { name: 'Make a picture of Rousse' })
  await expect(dialog.getByRole('textbox', { name: 'Prompt' })).toHaveValue(
    /^Portrait of Rousse, age 58\. Role: Ferry captain\./,
  )
  await expect(dialog.getByRole('combobox', { name: 'Image model' })).toContainText('P-Image')
  await expect(dialog).not.toContainText(/\$|credit/)
  await pickOption(dialog.getByRole('combobox', { name: 'Style' }), 'ink')
  await dialog.getByRole('button', { name: 'Make', exact: true }).click()

  const variants = dialog.getByRole('radiogroup', { name: 'Variants' }).getByRole('radio')
  await expect(variants).toHaveCount(1)
  await dialog.getByRole('button', { name: 'Another' }).click()
  await expect(variants).toHaveCount(2)
  expect(runs[0]!.url).toBe('https://api.replicate.com/v1/models/prunaai/p-image/predictions')
  expect(runs[0]!.auth).toBe('Bearer r8_test')
  expect(runs[0]!.body.input).toMatchObject({ aspect_ratio: '3:4' })
  expect(String(runs[0]!.body.input.prompt)).toContain('ink drawing')
  await variants.nth(0).click()
  await expect(variants.nth(0)).toHaveAttribute('aria-checked', 'true')
  await dialog.getByRole('button', { name: 'Use this image' }).click()
  await expect(dialog).toBeHidden()
  await expect(
    entry(page, 'Rousse').getByRole('img', { name: 'Main image of Rousse' }),
  ).toBeVisible()

  await page.goto('/#/p/sample/publish?section=aiReport')
  await expect(page.getByTestId('ai-images')).toHaveText('AI-generated: 1 image')
  await expect(page.getByText('Rousse portrait.png')).toBeVisible()
})

test('a later image keeps the face from the main image', async ({ page }) => {
  await seed(page, true)
  const runs = await replicate(page)
  await openEntry(page, 'Mara Vey')
  const mara = entry(page, 'Mara Vey')
  await mara.getByRole('button', { name: 'Add an image, a clip or a file' }).click()
  await page.getByRole('menuitem', { name: 'Make a picture' }).click()
  const dialog = page.getByRole('dialog', { name: 'Make a picture of Mara Vey' })
  // A model that takes pictures is chosen, since there is a face to keep.
  await expect(dialog.getByRole('combobox', { name: 'Image model' })).toContainText(
    'Seedream 5 Pro',
  )
  await expect(
    dialog.getByRole('checkbox', { name: 'Keep the face from the main image' }),
  ).toBeChecked()
  await dialog.getByRole('button', { name: 'Make', exact: true }).click()
  await expect(dialog.getByRole('radio')).toHaveCount(1)
  expect(runs[0]!.url).toBe(
    'https://api.replicate.com/v1/models/bytedance/seedream-5-pro/predictions',
  )
  // The sample's portrait is a drawing: it goes as a PNG.
  const refs = runs[0]!.body.input.image_input as string[]
  expect(refs[0]).toMatch(/^data:image\/png;base64,|\/v1\/files\//)
})

test('a clip from an image on a board, kept on the board with its length', async ({ page }) => {
  await seed(page, true)
  const runs = await replicate(page, { clip: true })
  await page.goto('/#/p/sample/world')
  await page
    .getByRole('navigation', { name: 'Entries' })
    .getByRole('link', { name: 'Port Laurent mood' })
    .click()
  const board = page.getByRole('region', { name: 'Port Laurent mood' })
  const count = board.getByText(/^\d+ items/)
  const before = Number((await count.textContent())?.match(/\d+/)?.[0])
  await board
    .locator('input[type=file]')
    .setInputFiles({ name: 'quay.png', mimeType: 'image/png', buffer: PNG })
  await expect(count).toHaveText(new RegExp(`^${before + 1} items`))

  await board.getByRole('button', { name: 'Make a clip from quay', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Make a clip' })
  await dialog.getByRole('textbox', { name: 'How it moves' }).fill('Fog rolls over the quay')
  await pickOption(dialog.getByRole('combobox', { name: 'Length' }), '10')
  await pickOption(dialog.getByRole('combobox', { name: 'Model' }), { label: 'Seedance 2.5' })
  await expect(dialog).not.toContainText(/\$|credit/)
  await dialog.getByRole('button', { name: 'Make the clip' }).click()
  await dialog.getByRole('button', { name: 'Keep' }).click()
  await expect(dialog).toBeHidden()

  expect(runs[0]!.url).toBe(
    'https://api.replicate.com/v1/models/bytedance/seedance-2.5/predictions',
  )
  expect(runs[0]!.body.input).toMatchObject({
    duration: 10,
    aspect_ratio: '16:9',
    watermark: false,
  })
  expect(String(runs[0]!.body.input.prompt)).toContain('Fog rolls over the quay')
  expect(String(runs[0]!.body.input.image)).toMatch(/^data:image\/png;base64,|\/v1\/files\//)
  await expect(count).toHaveText(new RegExp(`^${before + 2} items`))
  await expect(board.getByRole('button', { name: 'Play quay clip', exact: true })).toBeVisible()
  await expect(board).toContainText('0:10')
})
