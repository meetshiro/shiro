import { expect, test, type Page } from '@playwright/test'
import { newInWorld } from './worldNew'

// World › New › Image and Short video (docs/world/create.md): a draft page in the sheet, @mentions
// that bring an entry's picture, one result a try, and Keep. Then a model the writer adds with
// their own Replicate key, with its own settings drawn from its schema. No price anywhere.

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
}
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAwS2OUAAAAABJRU5ErkJggg==',
  'base64',
)
// FLUX Kontext's schema on Replicate, cut to what Shiro reads.
const KONTEXT = {
  owner: 'black-forest-labs',
  name: 'flux-kontext-pro',
  is_official: true,
  latest_version: {
    id: 'v1',
    openapi_schema: {
      components: {
        schemas: {
          Input: {
            type: 'object',
            required: ['prompt'],
            properties: {
              prompt: { type: 'string', 'x-order': 0 },
              input_image: { type: 'string', format: 'uri', 'x-order': 1 },
              aspect_ratio: {
                allOf: [{ $ref: '#/components/schemas/aspect_ratio' }],
                'x-order': 2,
              },
              safety_tolerance: {
                type: 'integer',
                title: 'Safety Tolerance',
                minimum: 0,
                maximum: 6,
                default: 2,
                'x-order': 3,
              },
              output_format: { allOf: [{ $ref: '#/components/schemas/output_format' }] },
            },
          },
          Output: { type: 'string', format: 'uri' },
          aspect_ratio: { type: 'string', enum: ['match_input_image', '1:1', '16:9', '3:4'] },
          output_format: { type: 'string', enum: ['jpg', 'png'] },
        },
      },
    },
  },
}

async function setUp(page: Page, o: { clip?: boolean } = {}) {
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
      sessionStorage.setItem('shiro.secret.replicate', 'r8_test')
      sessionStorage.setItem('seeded', '1')
    }
  })
  const runs: { url: string; input: Record<string, unknown> }[] = []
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
    if (url.endsWith('/models/black-forest-labs/flux-kontext-pro'))
      return r.fulfill({ headers: CORS, json: KONTEXT })
    if (req.method() === 'POST') {
      runs.push({ url, input: (req.postDataJSON() as { input: Record<string, unknown> }).input })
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
          : `https://replicate.delivery/${id}.png`,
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

async function newFromWorld(page: Page, what: 'Image' | 'Short video') {
  await page.goto('/#/p/sample/world')
  await newInWorld(page, what)
  await expect(page.getByTestId('create-page')).toBeVisible()
}

test('New › Image makes a picture from words and a mention, and keeps it as a Picture page', async ({
  page,
}) => {
  const runs = await setUp(page)
  await newFromWorld(page, 'Image')
  await expect(page.getByTestId('world-draft-row')).toHaveText('Untitled picture')
  const words = page.getByTestId('create-words')
  await words.click()
  await words.pressSequentially('@Mara')
  await page.getByRole('option', { name: 'Mara Vey' }).click()
  await words.pressSequentially('on the quay at dusk')
  await expect(page.getByTestId('create-sends')).toHaveText(
    'P-Image doesn’t take pictures, so it gets Mara Vey as words only.',
  )
  await page.getByTestId('create-model').click()
  await page.getByRole('button', { name: /Seedream 5 Pro/ }).click()
  await expect(page.getByTestId('create-sends')).toHaveText(
    'Sends the pictures of Mara Vey so they carry over.',
  )
  await page.getByTestId('create-shape').click()
  await page.getByRole('button', { name: '16:9, Wide' }).click()
  await page.getByRole('button', { name: '1K', exact: true }).click()
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('create-shape')).toHaveText(/16:9 · 1K/)
  await expect(page.getByTestId('create-page')).not.toContainText(/\$|credit/)

  await page.getByTestId('create-go').click()
  await expect(page.getByTestId('create-result')).toBeVisible()
  expect(runs[0]!.url).toBe(
    'https://api.replicate.com/v1/models/bytedance/seedream-5-pro/predictions',
  )
  expect(runs[0]!.input).toMatchObject({ aspect_ratio: '16:9', size: '1K' })
  expect(String(runs[0]!.input.prompt)).toMatch(/^Mara Vey on the quay at dusk\. Mara Vey: /)
  expect((runs[0]!.input.image_input as string[])[0]).toMatch(
    /^data:image\/png;base64,|\/v1\/files\//,
  )

  await page.getByTestId('create-go').click()
  await expect(page.getByRole('button', { name: 'Try 2' })).toBeVisible()
  await page.getByRole('button', { name: 'Try 1' }).click()
  await page.getByTestId('create-keep').click()
  await expect(page.getByTestId('picture-page')).toBeVisible()
  await expect(page.getByTestId('world-draft-row')).toHaveCount(0)
})

test('New › Short video starts from a World picture and lands on the Shorts board', async ({
  page,
}) => {
  const runs = await setUp(page, { clip: true })
  await newFromWorld(page, 'Short video')
  await page.getByTestId('create-choose-start').click()
  await page.getByRole('button', { name: 'Mara Vey', exact: true }).first().click()
  await expect(page.getByTestId('create-page')).toContainText('Starts from Mara Vey')
  await page.getByTestId('create-words').fill('She turns to the sea, slow push in')
  await page.getByTestId('create-model').click()
  await page.getByRole('button', { name: /Seedance 2.5/ }).click()
  await expect(page.getByTestId('create-sound')).toHaveAttribute('aria-pressed', 'true')
  await page.getByTestId('create-sound').click()
  await page.getByTestId('create-shape').click()
  await page.getByRole('button', { name: '10 s', exact: true }).click()
  await page.keyboard.press('Escape')
  await page.getByTestId('create-go').click()
  await expect(page.getByTestId('create-result')).toBeVisible()
  expect(runs[0]!.url).toBe(
    'https://api.replicate.com/v1/models/bytedance/seedance-2.5/predictions',
  )
  expect(runs[0]!.input).toMatchObject({
    duration: 10,
    aspect_ratio: '9:16',
    generate_audio: false,
    watermark: false,
  })
  expect(String(runs[0]!.input.image)).toMatch(/^data:image\/png;base64,|\/v1\/files\//)
  await page.getByTestId('create-keep').click()
  await expect(page.getByRole('region', { name: 'Shorts' })).toBeVisible()
})

test('a Replicate model the writer adds shows in the builder with its own settings', async ({
  page,
}) => {
  const runs = await setUp(page)
  await page.goto('/#/settings/keys')
  const card = page.locator('[data-provider="replicate"]')
  await card.getByTestId('replicate-add-model').click()
  await card
    .getByTestId('replicate-model-input')
    .fill('https://replicate.com/black-forest-labs/flux-kontext-pro')
  await card.getByRole('button', { name: 'Read it' }).click()
  const review = card.getByTestId('replicate-review')
  await expect(review).toContainText('What Shiro understood from flux-kontext-pro')
  await expect(review.locator('[data-control="references"]')).toContainText('input_image')
  await expect(review.locator('[data-control="shape"]')).toContainText('aspect_ratio')
  await expect(review).toContainText('safety_tolerance')
  await card.getByTestId('replicate-model-save').click()
  await expect(card.getByTestId('replicate-added')).toContainText('flux-kontext-pro')

  await newFromWorld(page, 'Image')
  await page.getByTestId('create-words').fill('The Lantern Inn at closing time')
  await page.getByTestId('create-model').click()
  await page.getByRole('button', { name: /flux-kontext-pro/ }).click()
  await page.getByTestId('create-more').click()
  await expect(page.getByText('Safety Tolerance')).toBeVisible()
  await page.keyboard.press('Escape')
  await page.getByTestId('create-go').click()
  await expect(page.getByTestId('create-result')).toBeVisible()
  expect(runs[0]!.url).toBe(
    'https://api.replicate.com/v1/models/black-forest-labs/flux-kontext-pro/predictions',
  )
  expect(runs[0]!.input).toMatchObject({
    prompt: 'The Lantern Inn at closing time',
    aspect_ratio: '3:4',
  })
  expect(runs[0]!.input).not.toHaveProperty('output_format')
})

test('with only a fal key, four picks run on fal, each mode on its own endpoint', async ({
  page,
}) => {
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
      sessionStorage.setItem('shiro.secret.fal', 'fal-key:secret')
      sessionStorage.setItem('seeded', '1')
    }
  })
  const runs: { url: string; input: Record<string, unknown>; auth: string }[] = []
  await page.route('https://queue.fal.run/**', async (r) => {
    const req = r.request()
    if (req.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: CORS })
    const url = req.url()
    if (url.endsWith('/status')) return r.fulfill({ headers: CORS, json: { status: 'COMPLETED' } })
    if (url.includes('/requests/'))
      return r.fulfill({
        headers: CORS,
        json: { images: [{ url: 'https://v3b.fal.media/a.png' }] },
      })
    runs.push({ url, input: req.postDataJSON(), auth: req.headers().authorization ?? '' })
    return r.fulfill({
      headers: CORS,
      json: {
        request_id: 'r1',
        status_url: 'https://queue.fal.run/x/requests/r1/status',
        response_url: 'https://queue.fal.run/x/requests/r1',
      },
    })
  })
  await page.route('https://v3b.fal.media/**', (r) =>
    r.fulfill({ headers: { ...CORS, 'content-type': 'image/png' }, body: PNG }),
  )
  await newFromWorld(page, 'Image')
  await page.getByTestId('create-model').click()
  const list = page.locator('.create-panel.models')
  await expect(list.getByRole('button', { name: /Seedream 5 Pro/ })).toBeVisible()
  await expect(list.getByRole('button', { name: /P-Image/ })).toHaveCount(0)
  await list.getByRole('button', { name: /Seedream 5 Pro/ }).click()
  const words = page.getByTestId('create-words')
  await words.click()
  await words.pressSequentially('@Mara')
  await page.getByRole('option', { name: 'Mara Vey' }).click()
  await words.pressSequentially('on the quay')
  await page.getByTestId('create-go').click()
  await expect(page.getByTestId('create-result')).toBeVisible()
  expect(runs[0]!.url).toBe('https://queue.fal.run/bytedance/seedream/v5/pro/edit')
  expect(runs[0]!.auth).toBe('Key fal-key:secret')
  expect(runs[0]!.input).toMatchObject({ image_size: 'portrait_4_3', num_images: 1 })
  expect((runs[0]!.input.image_urls as string[])[0]).toMatch(/^data:image\/png;base64,/)

  // The same words without a mention go to the endpoint for words alone.
  await words.fill('The quay at dawn')
  await page.getByTestId('create-go').click()
  await expect(page.getByRole('button', { name: 'Try 2' })).toBeVisible()
  expect(runs[1]!.url).toBe('https://queue.fal.run/bytedance/seedream/v5/pro/text-to-image')
  expect(runs[1]!.input).not.toHaveProperty('image_urls')
})

test('a fal model the writer adds is read from fal’s API and offered in the builder', async ({
  page,
}) => {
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
      sessionStorage.setItem('shiro.secret.fal', 'fal-key:secret')
      sessionStorage.setItem('seeded', '1')
    }
  })
  let asked = ''
  await page.route('https://api.fal.ai/**', async (r) => {
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: CORS })
    asked = r.request().url()
    return r.fulfill({
      headers: CORS,
      json: {
        models: [
          {
            endpoint_id: 'fal-ai/flux/dev',
            metadata: { display_name: 'FLUX.1 [dev]', category: 'text-to-image' },
            openapi: {
              paths: {
                '/fal-ai/flux/dev': {
                  post: {
                    requestBody: {
                      content: {
                        'application/json': {
                          schema: { $ref: '#/components/schemas/FluxDevInput' },
                        },
                      },
                    },
                  },
                },
              },
              components: {
                schemas: {
                  FluxDevInput: {
                    type: 'object',
                    required: ['prompt'],
                    properties: {
                      prompt: { type: 'string' },
                      image_size: {
                        anyOf: [
                          { $ref: '#/components/schemas/ImageSize' },
                          { type: 'string', enum: ['square_hd', 'portrait_4_3', 'landscape_16_9'] },
                        ],
                      },
                      guidance_scale: { type: 'number', minimum: 1, maximum: 20, default: 3.5 },
                      sync_mode: { type: 'boolean' },
                    },
                  },
                  ImageSize: { type: 'object' },
                },
              },
            },
          },
        ],
      },
    })
  })
  await page.goto('/#/settings/keys')
  const card = page.locator('[data-provider="fal"]')
  await card.getByTestId('fal-add-model').click()
  await card.getByTestId('fal-model-input').fill('https://fal.ai/models/fal-ai/flux/dev')
  await card.getByRole('button', { name: 'Read it' }).click()
  const review = card.getByTestId('fal-review')
  await expect(review).toContainText('What Shiro understood from FLUX.1 [dev]')
  await expect(review.locator('[data-control="shape"]')).toContainText('image_size')
  await expect(review).toContainText('guidance_scale')
  await expect(review).not.toContainText('sync_mode')
  expect(asked).toBe(
    'https://api.fal.ai/v1/models?endpoint_id=fal-ai%2Fflux%2Fdev&expand=openapi-3.0',
  )
  await card.getByTestId('fal-model-save').click()
  await expect(card.getByTestId('fal-added')).toContainText('FLUX.1 [dev]')

  await newFromWorld(page, 'Image')
  await page.getByTestId('create-model').click()
  await expect(page.locator('.create-panel.models')).toContainText('FLUX.1 [dev]')
})

test('with only a Siray key, three picks run on Siray, the mode’s model named in each run', async ({
  page,
}) => {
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
      sessionStorage.setItem('shiro.secret.siray', 'sk-siray')
      sessionStorage.setItem('seeded', '1')
    }
  })
  const runs: { url: string; input: Record<string, unknown>; auth: string }[] = []
  await page.route('https://api.siray.ai/**', async (r) => {
    const req = r.request()
    if (req.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: CORS })
    const url = req.url()
    if (url.includes('/redirect/'))
      return r.fulfill({ headers: { ...CORS, 'content-type': 'image/png' }, body: PNG })
    if (req.method() === 'POST') {
      runs.push({ url, input: req.postDataJSON(), auth: req.headers().authorization ?? '' })
      return r.fulfill({
        headers: CORS,
        json: { code: 'success', message: '', data: { task_id: 'img_1' } },
      })
    }
    return r.fulfill({
      headers: CORS,
      json: {
        code: 'success',
        message: '',
        data: {
          task_id: 'img_1',
          status: 'SUCCESS',
          outputs: ['https://api.siray.ai/redirect/o.png'],
        },
      },
    })
  })
  await newFromWorld(page, 'Image')
  await page.getByTestId('create-model').click()
  const list = page.locator('.create-panel.models')
  await expect(list.getByRole('button', { name: /GPT Image 2.6 Flare/ })).toBeVisible()
  await expect(list.getByRole('button', { name: /P-Image|Seedream/ })).toHaveCount(0)
  await page.keyboard.press('Escape')
  await page.getByTestId('create-words').fill('A shop sign that reads Marr & Daughters')
  await page.getByTestId('create-go').click()
  await expect(page.getByTestId('create-result')).toBeVisible()
  expect(runs[0]!.url).toBe('https://api.siray.ai/v1/images/generations/async')
  expect(runs[0]!.auth).toBe('Bearer sk-siray')
  expect(runs[0]!.input).toMatchObject({
    model: 'openai/gpt-image-2.6-flare-t2i',
    size: '768x1024',
    quality: 'medium',
    n: 1,
  })
})
