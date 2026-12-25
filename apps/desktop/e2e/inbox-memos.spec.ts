import { expect, test, type Page } from '@playwright/test'

// A microphone that plays a tone (Chromium's fake device), and a stand-in for the shell's
// recogniser that says what it was given and hears one sentence.
test.use({
  launchOptions: {
    args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'],
  },
  permissions: ['microphone'],
})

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
          dictation: { model: 'ggml-base.bin' },
        }),
      )
      sessionStorage.setItem('seeded', '1')
    }
    const w = window as unknown as Record<string, unknown>
    const asked: { lang: string; model: string | null; seconds: number; prompt: string }[] = []
    w.__asked = asked
    w.__shiroTranscribe = async (o: {
      lang: string
      model: string | null
      prompt: string
      pcm: Int16Array
    }) => {
      asked.push({ lang: o.lang, model: o.model, seconds: o.pcm.length / 16000, prompt: o.prompt })
      return 'The keeper rang the bell at dusk.'
    }
  })
})

const sheet = (page: Page) => page.getByTestId('inbox-sheet')

/** The captures in a project's Inbox, as their files read. */
const inboxOf = (page: Page, id: string) =>
  page.evaluate(async (id) => {
    const fs = await (
      window as unknown as {
        __shiroFs(id: string): Promise<{
          list(dir: string): Promise<{ name: string; kind: string }[]>
          read(path: string): Promise<string>
        }>
      }
    ).__shiroFs(id)
    const files = await fs.list('Inbox').catch(() => [])
    return Promise.all(
      files.filter((f) => f.name.endsWith('.md')).map((f) => fs.read(`Inbox/${f.name}`)),
    )
  }, id)
const items = (page: Page) => sheet(page).getByTestId('inbox-item')

test('a voice memo is recorded, kept with its recording, and its words written out', async ({
  page,
}) => {
  await page.goto('/#/p/sample/write')
  await page.getByTestId('inbox-button').click()
  await page.getByTestId('inbox-record').click()
  await expect(page.getByTestId('inbox-recording')).toContainText('Recording 0:0')
  await expect(page.getByTestId('inbox-recording')).toContainText('Recording 0:02', {
    timeout: 5000,
  })
  await page.getByTestId('inbox-stop').click()
  await expect(items(page)).toHaveCount(1)
  const memo = items(page).first()
  // Written out on this device, with the book's names as the prompt.
  await expect(memo).toContainText('The keeper rang the bell at dusk.')
  await expect(sheet(page)).toContainText('The memo’s words are written under it.')
  const asked = await page.evaluate(
    () =>
      (window as unknown as { __asked: { lang: string; seconds: number; prompt: string }[] })
        .__asked,
  )
  expect(asked).toHaveLength(1)
  expect(asked[0]!.lang).toBe('en')
  expect(asked[0]!.seconds).toBeGreaterThan(1.5)
  expect(asked[0]!.prompt).toContain('Rousse')
  await expect(memo.getByTestId('inbox-play')).toBeVisible()
  await expect(memo.getByTestId('inbox-transcribe')).toHaveCount(0)
})

test.describe('on a tablet', () => {
  test.use({ hasTouch: true, viewport: { width: 1180, height: 820 } })

  test('a photo goes into the Inbox from the camera', async ({ page }) => {
    await page.goto('/#/p/sample/write')
    await page.getByTestId('inbox-button').click()
    await expect(page.getByTestId('inbox-photo')).toBeVisible()
    await page.getByTestId('inbox-camera').setInputFiles({
      name: 'harbour wall.jpg',
      mimeType: 'image/jpeg',
      buffer: Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
    })
    await expect(items(page)).toHaveCount(1)
    await expect(items(page).first().getByTestId('inbox-picture')).toHaveAttribute(
      'alt',
      'harbour wall.jpg',
    )
  })
})

test('what another app shares lands in the Inbox, which opens on it', async ({ page }) => {
  await page.addInitScript(() => {
    ;(window as unknown as Record<string, unknown>).__shiroShared = [
      {
        subject: 'Lighthouse keepers of Brittany',
        url: 'https://example.org/keepers',
        files: [],
        at: '2026-11-05T07:00:00Z',
      },
      { text: 'A quote from the harbour master', files: [] },
    ]
  })
  await page.goto('/#/p/sample/write')
  await expect(sheet(page)).toBeVisible()
  await expect(sheet(page)).toContainText('2 things shared into your Inbox.')
  await expect(items(page)).toHaveCount(2)
  await expect(sheet(page)).toContainText('Lighthouse keepers of Brittany')
  await expect(sheet(page)).toContainText('A quote from the harbour master')
  await expect(items(page).first()).toContainText('Shared')
})

test('a widget’s voice memo link opens the Inbox recording, its memo marked as the widget’s', async ({
  page,
}) => {
  await page.addInitScript(() => {
    ;(window as unknown as { __shiroLinks: boolean }).__shiroLinks = true
  })
  await page.goto('/#/p/sample/write')
  await expect(page.getByTestId('inbox-button')).toBeVisible()
  await page.evaluate(() =>
    (window as unknown as { __shiroLink(url: string): void }).__shiroLink(
      'shiro://capture?voice=1&from=widget',
    ),
  )
  // Recording at once, with no tap on the microphone.
  await expect(page.getByTestId('inbox-recording')).toContainText('Recording 0:0')
  await expect(page.getByTestId('inbox-recording')).toContainText('Recording 0:01', {
    timeout: 5000,
  })
  await page.getByTestId('inbox-stop').click()
  await expect(items(page)).toHaveCount(1)
  await expect(items(page).first()).toContainText('The keeper rang the bell at dusk.')
  const [memo] = await inboxOf(page, 'sample')
  expect(memo).toMatch(/source: widget/)
})
