import { expect, test, type Page } from '@playwright/test'

const mod = process.platform === 'darwin' ? 'Meta' : 'Control'

// A stand-in for the system's voices: one English and one French voice on the device, and a
// network voice that must never be offered. Each word takes `__wordMs`; what is spoken is logged.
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
    type U = {
      text: string
      voice: { name: string } | null
      rate: number
      onboundary?: (e: object) => void
      onend?: (e: object) => void
      onerror?: (e: object) => void
    }
    const w = window as unknown as Record<string, unknown>
    w.__wordMs = 80
    const spoken: { text: string; voice?: string; rate: number }[] = []
    w.__spoken = spoken
    w.SpeechSynthesisUtterance = class {
      voice = null
      lang = ''
      rate = 1
      constructor(public text: string) {}
    }
    const voices = [
      { voiceURI: 'ava', name: 'Ava', lang: 'en-US', localService: true, default: true },
      { voiceURI: 'g', name: 'Google US English', lang: 'en-US', localService: false },
      { voiceURI: 'thomas', name: 'Thomas', lang: 'fr-FR', localService: true },
    ]
    let timers: ReturnType<typeof setTimeout>[] = []
    let current: U | null = null
    const synth = {
      getVoices: () => voices,
      addEventListener() {},
      removeEventListener() {},
      speak(u: U) {
        current = u
        spoken.push({ text: u.text, voice: u.voice?.name, rate: u.rate })
        const ms = w.__wordMs as number
        const words = [...u.text.matchAll(/\S+/g)]
        words.forEach((m, i) =>
          timers.push(
            setTimeout(
              () => u.onboundary?.({ name: 'word', charIndex: m.index, charLength: m[0].length }),
              i * ms,
            ),
          ),
        )
        timers.push(
          setTimeout(() => {
            if (current !== u) return
            current = null
            u.onend?.({})
          }, words.length * ms),
        )
      },
      cancel() {
        timers.forEach(clearTimeout)
        timers = []
        const u = current
        current = null
        u?.onerror?.({ error: 'interrupted' })
      },
    }
    Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true })
  })
})

const text = (page: Page) => page.getByRole('textbox', { name: /^Text of/ })
const player = (page: Page) => page.getByRole('toolbar', { name: 'Read aloud' })
const spoken = (page: Page) =>
  page.evaluate(
    () => (window as unknown as { __spoken: { text: string; voice?: string }[] }).__spoken,
  )

test('reads the scene sentence by sentence, following along with the word', async ({ page }) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await expect(text(page)).toContainText('The flats ran white')
  await page.getByRole('textbox', { name: 'Scene title' }).hover()
  await page.getByRole('button', { name: 'Scene options' }).click()
  await page.getByRole('menuitem', { name: 'Read scene aloud' }).click()

  await expect(player(page)).toBeVisible()
  await expect(player(page)).toContainText('Scene')
  await expect(page.locator('.read-sentence').first()).toContainText('The flats ran white')
  await expect(page.locator('.read-word')).toHaveCount(1)
  const first = (await spoken(page))[0]!
  // The device's own voice, never the network one.
  expect(first.voice).toBe('Ava')
  expect(first.text).toMatch(/^The flats ran white to the edge of the world/)
  // The scene's second paragraph is read next.
  await expect
    .poll(async () => (await spoken(page)).map((s) => s.text))
    .toContainEqual(
      "Rousse raised one hand from the wheel when he saw her, the way you'd wave at weather.",
    )

  await page.keyboard.press('Escape')
  await expect(player(page)).toBeHidden()
  await expect(page.locator('.read-sentence, .read-word')).toHaveCount(0)
})

test('clicking in the text pauses; playing again resumes from the caret', async ({ page }) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0301')
  await page.evaluate(() => ((window as unknown as { __wordMs: number }).__wordMs = 400))
  await expect(text(page)).toContainText('Mara reached the harbour')
  await text(page).press(`${mod}+Home`)
  await page.keyboard.press(`${mod}+Shift+L`)
  await expect(player(page).getByRole('button', { name: 'Pause' })).toBeVisible()
  expect((await spoken(page))[0]!.text).toBe('Mara reached the harbour as the storm broke.')

  // At the start of the paragraph, in its first sentence.
  await text(page)
    .locator('p', { hasText: 'She ran the length of the pier.' })
    // Held as a finger holds it: a 3 ms click races the editor reading its new selection.
    .click({ position: { x: 4, y: 8 }, delay: 100 })
  await expect(player(page).getByRole('button', { name: 'Play' })).toBeVisible()

  const before = (await spoken(page)).length
  await page.keyboard.press(`${mod}+Shift+L`)
  await expect(player(page).getByRole('button', { name: 'Pause' })).toBeVisible()
  await expect
    .poll(async () => (await spoken(page))[before]?.text)
    .toBe('She ran the length of the pier.')
  await expect(page.locator('.read-sentence').first()).toContainText('She ran the length')
  await player(page).getByRole('button', { name: 'Stop reading' }).click()
  await expect(player(page)).toBeHidden()
})

test('Listen on a selection reads just the selection', async ({ page }) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await expect(text(page)).toContainText('Rousse raised one hand')
  await text(page).locator('p', { hasText: 'Rousse raised one hand' }).click({ clickCount: 3 })
  await page.getByTestId('selection-more').click()
  await page.getByRole('menuitem', { name: 'Read the selection aloud' }).click()
  await expect(player(page)).toContainText('Selection')
  await expect
    .poll(async () => (await spoken(page)).map((s) => s.text))
    .toEqual([
      "Rousse raised one hand from the wheel when he saw her, the way you'd wave at weather.",
    ])
  await expect(player(page)).toBeHidden()
})

test('Listen on a selection works in the book view too', async ({ page }) => {
  await page.addInitScript(() => {
    const ui = JSON.parse(localStorage.getItem('shiro.ui') ?? '{}')
    localStorage.setItem(
      'shiro.ui',
      JSON.stringify({ ...ui, editor: { view: 'book', viewChosen: true } }),
    )
  })
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await expect(page).toHaveURL(/scope=book/)
  const para = page.locator('.scene-editor .ProseMirror p', { hasText: 'Rousse raised one hand' })
  await para.click({ clickCount: 3 })
  await page.getByTestId('selection-more').click()
  await page.getByRole('menuitem', { name: 'Read the selection aloud' }).click()
  await expect(player(page)).toContainText('Selection')
  await expect
    .poll(async () => (await spoken(page)).map((s) => s.text))
    .toEqual([
      "Rousse raised one hand from the wheel when he saw her, the way you'd wave at weather.",
    ])
})

test('Read chapter carries on into the next scene of the chapter', async ({ page }) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await page.evaluate(() => ((window as unknown as { __wordMs: number }).__wordMs = 5))
  await expect(text(page)).toContainText('The flats ran white')
  await page.getByRole('textbox', { name: 'Scene title' }).hover()
  await page.getByRole('button', { name: 'Scene options' }).click()
  await page.getByRole('menuitem', { name: 'Read chapter aloud' }).click()
  await expect(page).toHaveURL(/scene=SAMPLE0102/)
  await expect(player(page)).toContainText('scene 2 of 2')
  await expect
    .poll(async () => (await spoken(page)).map((s) => s.text))
    .toContainEqual('The ferry smelled of tar and wet rope.')
})

test('Settings lists a voice per book language, each voice heard before choosing', async ({
  page,
}) => {
  await page.goto('/#/settings/editor?from=sample')
  const en = page.getByTestId('voice-en')
  await expect(en).toContainText('English')
  await en.getByRole('button', { name: 'English voices' }).click()
  const list = page.getByTestId('voices-en')
  // The network voice is never offered.
  await expect(list.getByRole('radio')).toHaveText(['System defaultAva', 'Ava'])
  await list.getByRole('button', { name: 'Listen to Ava' }).click()
  await expect.poll(async () => (await spoken(page)).at(-1)?.voice).toBe('Ava')
  await list.getByRole('radio', { name: 'Ava', exact: true }).click()
  const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('shiro.ui')!).speech)
  await expect.poll(async () => (await saved()).voices.en).toBe('web:ava')

  // A language no book uses yet: added from the list, with the voices this device has for it.
  await page.getByTestId('voice-add').click()
  await page.getByRole('searchbox', { name: 'Search languages' }).fill('fren')
  await page.getByRole('option', { name: /French/ }).click()
  await expect(page.getByTestId('voice-fr')).toContainText('Added by you')
  await expect(page.getByTestId('voices-fr').getByRole('radio')).toHaveCount(2)
  expect((await saved()).langs).toEqual(['fr'])
})

test('a translation is read aloud in its own language, with that language’s voice', async ({
  page,
}) => {
  await page.goto('/#/p/sample/publish?section=translate')
  const section = page.getByTestId('translate')
  await section.getByTestId('add-language').click()
  await page.getByRole('option', { name: 'French' }).click()
  await section
    .getByTestId('language-fr')
    .getByRole('button', { name: 'Open side by side' })
    .click()
  const view = page.getByTestId('translation-view')
  const tr = view.locator('.cell.tr textarea').first()
  await tr.fill('Le vent venait de la mer. Il portait le sel.')
  await view.getByTestId('translation-listen').click()
  await expect(player(page)).toContainText('French · paragraph 1 of 1')
  await expect
    .poll(async () => (await spoken(page)).map((s) => [s.text, s.voice]))
    .toContainEqual(['Le vent venait de la mer.', 'Thomas'])
  await expect(view.locator('.line.reading')).toHaveCount(1)
})
