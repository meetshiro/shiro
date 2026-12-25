import { expect, test, type Page } from '@playwright/test'

const SHOTS = process.env.SHIRO_SHOTS

/** A few calls on this computer, the newest with its prompt in parts and a reply. */
function calls(fr: boolean) {
  const at = (min: number) => new Date(Date.now() - min * 60_000).toISOString()
  const prompt = [
    '## system · instructions',
    fr
      ? 'Tu es Shiro, un assistant d’écriture. Réponds dans la langue du texte.'
      : 'You are Shiro, a writing assistant. Answer in the language of the text.',
    '## system · project',
    fr ? 'Projet : Les Marées basses. Roman, 38 scènes.' : 'Project: Low Tides. Novel, 38 scenes.',
    '## user',
    fr
      ? 'Écris le résumé de cette scène en deux phrases, au présent.\n\n¶1 Mara descend au port avant l’aube.'
      : 'Write this scene’s summary in two sentences, present tense.\n\n¶1 Mara walks down to the harbour before dawn.',
  ].join('\n')
  const one = (id: string, min: number, extra = {}) => ({
    call: {
      id,
      at: at(min),
      source: 'local',
      provider: 'llamacpp',
      kind: 'chat',
      model: 'gemma-4-E2B-it-Q4_0.gguf',
      task: 'background',
      input: 262,
      output: 120,
      status: 'ok',
      ms: 5800,
      ref: id,
      ...extra,
    },
    prompt,
    result: fr
      ? 'Mara descend au port avant l’aube et attend le bateau de son frère. Il n’arrive pas.'
      : 'Mara walks down to the harbour before dawn and waits for her brother’s boat. It does not come.',
    about: fr ? 'Le port' : 'The harbour',
  })
  return [one('c1', 2), one('c2', 5), one('c3', 9)]
}

async function seed(
  page: Page,
  locale: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja',
  theme: 'paper' | 'ink',
) {
  await page.addInitScript(
    ([locale, theme, list]) => {
      if (!sessionStorage.getItem('seeded')) {
        localStorage.clear()
        localStorage.setItem('shiro.ui', JSON.stringify({ locale, theme }))
        localStorage.setItem('shiro.aiHistory', list)
        sessionStorage.setItem('seeded', '1')
      }
    },
    [locale, theme, JSON.stringify(calls(locale === 'fr'))] as const,
  )
  await page.route(/127\.0\.0\.1:(8737|11434|1234)\//, (r) => r.abort())
}

test('a request opens in Write’s drawer: facts, parts, and a page per part', async ({ page }) => {
  await seed(page, 'en', 'paper')
  await page.goto('/#/settings/history')
  await page.locator('[data-call="c2"]').click()
  const drawer = page.getByTestId('ai-call-drawer')
  await expect(drawer).toBeVisible()
  // The shared shell: Write's drawer, flush on the window's edge, with its grip.
  await expect(page.getByTestId('drawer-grip')).toBeAttached()
  await expect(drawer.locator('.head h2')).toHaveText('Background')
  await expect(drawer.locator('.parts .part')).toHaveCount(4)
  await page.waitForTimeout(600)
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/en-paper-1-request.png` })

  await drawer.locator('.part[data-part="conversation"]').click()
  await expect(drawer.getByTestId('tool-name')).toHaveText(/Messages/)
  await expect(drawer.getByTestId('ai-call-text')).toContainText('Mara walks down')
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/en-paper-2-part.png` })

  // Stepping keeps the part open; back returns to the request.
  await drawer.getByTestId('ai-call-next').click()
  await expect(drawer.getByTestId('tool-name')).toHaveText(/Messages/)
  await drawer.getByTestId('part-back').click()
  await expect(drawer.locator('.parts')).toBeVisible()
  await drawer.locator('.bar button').last().click()
  await expect(drawer.getByTestId('tool-name')).toHaveText(/Reply/)
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/en-paper-3-reply.png` })
})

test('the drawer in French on ink', async ({ page }) => {
  await seed(page, 'fr', 'ink')
  await page.goto('/#/settings/history')
  await page.locator('[data-call="c2"]').click()
  const drawer = page.getByTestId('ai-call-drawer')
  await expect(drawer.locator('.parts .part')).toHaveCount(4)
  await page.waitForTimeout(600)
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/fr-ink-1-request.png` })
  await drawer.locator('.part[data-part="reply"]').click()
  await expect(drawer.getByTestId('ai-call-text')).toContainText('Mara descend')
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/fr-ink-2-reply.png` })
})
