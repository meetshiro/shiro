import { expect, test, type Page, type Route } from '@playwright/test'

// Settings › Actions (1A 2B 3A 4C 5A): tabs by where actions come from, sections by what they do with
// the model named once, details that unfold under each row, and a new action described to Shiro.

const MODEL = 'gemma-4-26b-a4b'
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
}
const FILE = `---
id: stronger-verbs
kind: rewrite
title: Stronger verbs
title_fr: Verbes forts
description: Swaps a weak verb and its adverb for one strong verb.
description_fr: Remplace un verbe faible et son adverbe par un verbe fort.
surfaces: [selection, command]
input:
  selection: required
  scope: selection
---

Rewrite the passage with one strong verb for each weak verb and its adverb. Write in {{language}}.

<<<
{{selection}}
>>>
`

function sse(text: string): string {
  const chunk = (delta: object, finish: string | null = null) =>
    `data: ${JSON.stringify({
      id: 'x',
      object: 'chat.completion.chunk',
      created: 0,
      model: MODEL,
      choices: [{ index: 0, delta, finish_reason: finish }],
    })}\n\n`
  const parts = text.match(/[\s\S]{1,24}/g) ?? ['']
  return `${parts.map((p) => chunk({ content: p })).join('')}${chunk({}, 'stop')}data: [DONE]\n\n`
}

async function setup(page: Page, asked: string[] = []) {
  await page.addInitScript(
    ([model]) => {
      if (sessionStorage.getItem('seeded')) return
      localStorage.clear()
      localStorage.setItem('shiro.ui', JSON.stringify({ locale: 'en', theme: 'paper' }))
      localStorage.setItem(
        'shiro.ai',
        JSON.stringify({
          setups: [
            {
              id: 'balanced',
              kind: 'balanced',
              chains: {},
              leads: {
                write: { route: 'local', provider: 'ollama', modelId: model },
                ask: { route: 'local', provider: 'ollama', modelId: model },
              },
            },
          ],
          mode: 'manual',
        }),
      )
      sessionStorage.setItem('seeded', '1')
    },
    [MODEL],
  )
  await page.route(/127\.0\.0\.1:(8737|1234)\//, (r) => r.abort())
  await page.route('http://127.0.0.1:11434/v1/**', async (r: Route) => {
    const req = r.request()
    if (req.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: CORS })
    if (req.url().endsWith('/models'))
      return r.fulfill({ headers: CORS, json: { object: 'list', data: [{ id: MODEL }] } })
    const body = JSON.stringify(req.postDataJSON())
    const action = body.includes('Write one Shiro action file')
    if (action) asked.push(body)
    return r.fulfill({
      status: 200,
      headers: { ...CORS, 'content-type': 'text/event-stream' },
      body: sse(action ? FILE : ''),
    })
  })
}

test('actions sit in their AI category, filtered by where they come from, with details that unfold under the row', async ({
  page,
}) => {
  await setup(page)
  await page.goto('/#/settings/actions?from=sample')
  // Actions live on the AI page now, each in its category; the old address leads there.
  await expect(page).toHaveURL(/settings\/tasks/)
  await expect(page.getByRole('tab', { name: /All/ })).toHaveAttribute('aria-selected', 'true')
  const write = page.getByTestId('actions-write')
  await expect(write.getByTestId('action-row').first()).toBeVisible()
  // A long list folds after six.
  await expect(write.getByTestId('show-all-write')).toBeVisible()
  // The background analyzers sit behind the scenes.
  await page.getByTestId('show-all-behind').click()
  await expect(page.getByTestId('actions-behind')).toContainText('Description')

  // The search narrows every category.
  await page.getByRole('searchbox', { name: 'Search actions' }).fill('tighten')
  await expect(page.locator('[data-action]')).toHaveCount(1)
  await page.getByRole('searchbox', { name: 'Search actions' }).fill('')

  // The details unfold under the row: what it reads, where it shows, the prompt; and fold again.
  await page.getByTestId('show-all-write').click()
  const row = page.locator('[data-action="com.meetshiro.core/tighter"]')
  const opener = row.getByRole('button', { name: 'About Tighten' })
  await opener.click()
  await expect(opener).toHaveAttribute('aria-expanded', 'true')
  const details = row.getByTestId('action-details')
  await expect(details).toContainText('The selection')
  await expect(details).toContainText('A rewrite you keep or discard')
  await details.locator('[data-surface="command"]').click()
  await expect(details.locator('[data-surface="command"]')).toHaveAttribute('aria-pressed', 'false')
  await details.locator('[data-part="prompt"]').click()
  await expect(details.getByTestId('action-prompt')).toContainText('Make it tighter')
  await details.locator('[data-part="prompt"]').click()
  await expect(details.getByTestId('action-prompt')).toHaveCount(0)
  await opener.click()
  await expect(details).toHaveCount(0)
  await expect(opener).toHaveAttribute('aria-expanded', 'false')

  await page.getByRole('tab', { name: /Mine/ }).click()
  await expect(page.getByText('None yet. Describe one to Shiro')).toBeVisible()
})

test('an action described to Shiro is written, then added to the writer’s own', async ({
  page,
}) => {
  const asked: string[] = []
  await setup(page, asked)
  await page.goto('/#/settings/actions?from=sample')
  await page.getByTestId('new-action').click()
  await page.getByRole('menuitem', { name: 'Describe it to Shiro' }).click()
  const describe = page.getByTestId('action-describe')
  await describe
    .getByRole('textbox', { name: 'A new action' })
    .fill('Replace a weak verb and its adverb with one strong verb')
  await describe.getByTestId('describe-write').click()
  const draft = describe.getByTestId('action-draft')
  await expect(draft).toContainText('Stronger verbs')
  await expect(draft).toContainText('Selection toolbar · Command palette')
  expect(asked[0]).toContain('Replace a weak verb and its adverb with one strong verb')
  await draft.getByTestId('draft-add').click()

  await expect(page.getByRole('tab', { name: /Mine/ })).toHaveAttribute('aria-selected', 'true')
  await expect(page.locator('[data-action="project/stronger-verbs"]')).toContainText('This project')
  await expect(
    page.locator('[data-action="project/stronger-verbs"]').getByTestId('action-details'),
  ).toBeVisible()
})
