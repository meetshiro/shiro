import { expect, test, type Page } from '@playwright/test'
import { openPart } from './drawer'

// What an agent or a co-author who may only suggest proposes waits in Comments, as a comment with
// Apply and Reject, never in the Ask Shiro chat; the outline dots the scene meanwhile.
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

/** A proposal file arriving in the project, as one synced from a co-author's agent would. */
function propose(page: Page, id: string, client: string, old: string, next: string) {
  const at = new Date().toISOString()
  const proposal = {
    client,
    at,
    change: {
      id,
      title: `${client}: The Harbour`,
      ops: [
        { kind: 'text', scene: 'SAMPLE0301', title: 'The Harbour', old, new: next, origin: 'ai' },
      ],
      opState: ['waiting'],
      state: 'proposed',
      model: client,
      skills: [],
      at,
      findings: [],
      snapshots: [],
      source: 'agent',
    },
  }
  return page.evaluate(
    ([path, text]) =>
      (
        window as unknown as {
          __shiroOutside: (id: string, p: string, t: string) => Promise<void>
        }
      ).__shiroOutside('sample', path, text),
    [`.shiro/proposals/${id}.json`, JSON.stringify(proposal)] as const,
  )
}

test('a proposal waits in Comments with Apply and Reject, not in the chat', async ({ page }) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0301')
  await expect(page.locator('.ProseMirror')).toContainText('as the storm broke')
  await propose(page, 'p1', 'Claude', 'as the storm broke', 'as the first storm broke')

  // The outline dots the scene, and says who suggests what.
  const dot = page
    .getByRole('link', { name: /The Harbour, Chapter 3/ })
    .getByTestId('agent-news-dot')
  await expect(dot).toHaveAttribute('title', /Claude suggests a change/)

  await page.getByTestId('scene-page-toggle').click()
  await expect(page.getByTestId('section-comments')).toContainText('1 open')
  await openPart(page, 'comments')
  const card = page.getByTestId('proposal-comment')
  await expect(card).toHaveCount(1)
  await expect(card).toContainText('Claude')
  await expect(card).toContainText('suggests a change')
  await expect(card.locator('ins')).toHaveText(/first/)
  await page.screenshot({ path: 'test-results/proposal-comment.png' })

  // Nothing about it in the Ask Shiro chat.
  await page.keyboard.press('ControlOrMeta+j')
  await expect(page.getByTestId('agent-proposals')).toHaveCount(0)
  await expect(page.getByTestId('proposals-pill')).toHaveCount(0)
  await page.keyboard.press('Escape')

  await card.getByTestId('proposal-apply').click()
  await expect(card).toHaveCount(0)
  await expect(page.locator('.ProseMirror')).toContainText('as the first storm broke')
  await expect(dot).toHaveCount(0)
})

test('a rejected proposal leaves the text as it was', async ({ page }) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0301')
  await expect(page.locator('.ProseMirror')).toContainText('as the storm broke')
  await propose(page, 'p2', 'ChatGPT', 'as the storm broke', 'as the gale broke')
  await page.getByTestId('scene-page-toggle').click()
  await openPart(page, 'comments')
  const card = page.getByTestId('proposal-comment')
  await expect(card).toContainText('ChatGPT')
  await card.getByTestId('proposal-reject').click()
  await expect(card).toHaveCount(0)
  await expect(page.locator('.ProseMirror')).toContainText('as the storm broke')
  await expect(page.locator('.ProseMirror')).not.toContainText('gale')
})

test('the Comments part opens without an error', async ({ page }) => {
  // Its first look at the list once ran before the memory of the last look existed: the part
  // threw as it opened, and the crash card came up.
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') errors.push(m.text())
  })
  await page.goto('/#/p/sample/write?scene=SAMPLE0301')
  await page.getByTestId('scene-page-toggle').click()
  await openPart(page, 'comments')
  await expect(page.getByTestId('comments')).toBeVisible()
  await expect(page.getByTestId('crash-card')).toHaveCount(0)
  expect(errors.filter((e) => /before initialization/.test(e))).toEqual([])
})
