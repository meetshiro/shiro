import { expect, test, type Page } from '@playwright/test'
import { textsOf } from '@shiro/core'
import { openScene, TestSync, type Writer } from './sync'

// Typing forward never takes a letter back. Every state the text on screen goes through is
// recorded while a writer types across the moments where the app works on the scene behind
// them: the autosave a second after a pause, the batch sent to Shiro Cloud two seconds after,
// the session being named by the server, a change from elsewhere. A letter that leaves the
// screen and comes back (a save or a reload putting older text over newer, then newer again)
// shows as a state shorter than the one before it.

const INES: Writer = { id: 'u1', name: 'Ines Marlowe', email: 'ines@example.com', role: 'owner' }

async function record(page: Page) {
  await page.evaluate(() => {
    const el = document.querySelector('.ProseMirror')!
    const log: string[] = [el.textContent ?? '']
    ;(window as unknown as { __typed: string[] }).__typed = log
    new MutationObserver(() => {
      const text = el.textContent ?? ''
      if (text !== log[log.length - 1]) log.push(text)
    }).observe(el, { childList: true, characterData: true, subtree: true })
  })
}

/** The states in which the text got shorter, and the text as it ended. */
const recorded = (page: Page) =>
  page.evaluate(() => {
    const log = (window as unknown as { __typed: string[] }).__typed
    const shorter: { before: string; after: string }[] = []
    for (let i = 1; i < log.length; i++)
      if (log[i]!.length < log[i - 1]!.length)
        shorter.push({ before: log[i - 1]!.slice(-40), after: log[i]!.slice(-40) })
    return { shorter, last: log[log.length - 1]! }
  })

const WORDS = ['rain', 'the', 'night', 'Maya', 'door', 'light', 'cold']

/** Words typed at a writer's pace, with pauses around the autosave and the sync batch. */
async function typeAway(page: Page, n: number, each?: (i: number) => Promise<void> | void) {
  let typed = ''
  for (let i = 0; i < n; i++) {
    const w = ` ${WORDS[i % WORDS.length]}`
    await page.keyboard.type(w, { delay: 25 + (i % 5) * 12 })
    typed += w
    await each?.(i)
    // Just under and over the autosave (1 s), then the batch (2 s); most words follow at once.
    if (i % 6 === 2) await page.waitForTimeout(950 + (i % 4) * 60)
    else if (i % 6 === 5) await page.waitForTimeout(1950 + (i % 3) * 80)
  }
  return typed
}

async function expectSteady(page: Page, typed: string) {
  // Past the last autosave and the last batch.
  await page.waitForTimeout(2600)
  const got = await recorded(page)
  expect(got.shorter).toEqual([])
  expect(got.last).toContain(typed)
}

test('alone in a live cloud scene, across autosaves and sync batches', async ({ browser }) => {
  test.setTimeout(90_000)
  const sync = new TestSync()
  const scene = await sync.seed('The keeper climbed the stairs.\n\nThe lamp was lit.\n')
  const a = await sync.open(browser, INES)
  const text = await openScene(a.page, scene.id)
  await text.getByText('The lamp was lit.').click()
  await a.page.keyboard.press('End')
  await record(a.page)
  const typed = await typeAway(a.page, 18)
  await expectSteady(a.page, typed)
  await expect
    .poll(() => sync.read(scene.path), { timeout: 10000 })
    .toContain(`The lamp was lit.${typed}`)
  await a.context.close()
})

test('while an agent changes the scene elsewhere, and its details', async ({ browser }) => {
  test.setTimeout(90_000)
  const sync = new TestSync()
  const scene = await sync.seed('The keeper climbed the stairs.\n\nThe lamp was lit.\n')
  const a = await sync.open(browser, INES)
  const text = await openScene(a.page, scene.id)
  await text.getByText('The lamp was lit.').click()
  await a.page.keyboard.press('End')
  await record(a.page)
  const file = textsOf(sync.doc).get(scene.path)!
  const typed = await typeAway(a.page, 18, (i) => {
    // On the server, as an agent over MCP writes: a word in the other paragraph, or a detail.
    const now = file.toString()
    if (i % 3 === 0) file.insert(now.indexOf(' keeper'), ' old')
    else if (i % 5 === 0) file.insert(now.indexOf('\n---', 3), `\nnote${i}: x`)
  })
  await expectSteady(a.page, typed)
  await expect(text).toContainText('old keeper')
  await a.context.close()
})

test('accents typed with dead keys, in a live cloud scene', async ({ browser }) => {
  test.setTimeout(90_000)
  const sync = new TestSync()
  const scene = await sync.seed('The keeper climbed the stairs.\n\nThe lamp was lit.\n')
  const a = await sync.open(browser, INES)
  const text = await openScene(a.page, scene.id)
  await text.getByText('The lamp was lit.').click()
  await a.page.keyboard.press('End')
  await record(a.page)
  const cdp = await a.context.newCDPSession(a.page)
  /** A letter typed with a dead key: the accent composes, then the letter takes its place. */
  const dead = async (accent: string, letter: string, wait: number) => {
    await cdp.send('Input.imeSetComposition', { text: accent, selectionStart: 1, selectionEnd: 1 })
    await a.page.waitForTimeout(wait)
    await cdp.send('Input.insertText', { text: letter })
  }
  let typed = ''
  for (let i = 0; i < 12; i++) {
    await a.page.keyboard.type(' ', { delay: 30 })
    await dead('^', 'ê', 40 + (i % 4) * 60)
    await a.page.keyboard.type('tre o', { delay: 30 })
    await dead('`', 'ù', 40 + (i % 3) * 90)
    typed += ' être où'
    if (i % 4 === 1) await a.page.waitForTimeout(1000)
    else if (i % 4 === 3) await a.page.waitForTimeout(2000)
  }
  await expectSteady(a.page, typed)
  // The composed letters reached the shared text, the last one included.
  await expect
    .poll(() => sync.read(scene.path), { timeout: 10000 })
    .toContain(`The lamp was lit.${typed}`)
  await a.context.close()
})

test('in a project on this device', async ({ page }) => {
  test.setTimeout(90_000)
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
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await expect(page.getByRole('textbox', { name: /^Text of/ })).toBeFocused()
  await page.keyboard.press('Control+End')
  await record(page)
  const typed = await typeAway(page, 18)
  await expectSteady(page, typed)
})

/** Connects an outside agent in Settings, as its client would be: the key it calls with. */
async function connectAgent(page: Page): Promise<string> {
  await page.goto('/#/settings/agents')
  await page.getByTestId('local-api').click()
  await page.getByTestId('mcp-where').getByRole('radio', { name: 'On this computer' }).click()
  await page.locator('#agent-head-cursor').click()
  await page.getByTestId('agent-make-key').click()
  const address = page
    .getByTestId('agent-connect-card')
    .getByTestId('agent-field')
    .filter({ hasText: 'mcp.json' })
  await address.getByRole('button', { name: 'Show the key' }).click()
  return /shiro_[a-z0-9]{20,}/.exec((await address.textContent()) ?? '')![0]
}

/** One tool call by the agent, over the app's local server. */
function agentCall(page: Page, token: string, name: string, args: Record<string, unknown>) {
  return page.evaluate(
    ({ token, name, args }) =>
      (
        window as unknown as {
          __shiroLocalApi: {
            request(t: string, r: unknown): Promise<{ status: number; body: string }>
          }
        }
      ).__shiroLocalApi.request(token, {
        kind: 'mcp',
        method: 'POST',
        path: '/mcp',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json, text/event-stream',
          'mcp-protocol-version': '2025-06-18',
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'tools/call',
          params: { name, arguments: args },
        }),
      }),
    { token, name, args },
  )
}

test('while an agent sets the open scene’s details, on this device', async ({ page }) => {
  // What was seen: a letter typed left the page a moment after it was typed, and came back a
  // second or two later. The agent's change had the scene shown again from its file, which did
  // not hold the letter yet; the autosave then wrote it, and the next change showed it again.
  test.setTimeout(90_000)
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
  const token = await connectAgent(page)
  await page.goto('/#/p/sample/write?scene=SAMPLE0301')
  const text = page.getByRole('textbox', { name: /^Text of/ })
  await expect(text).toBeFocused()
  await page.keyboard.press('Control+End')
  await record(page)
  let typed = ''
  for (let i = 0; i < 6; i++) {
    const w = ` ${WORDS[i % WORDS.length]}`
    await page.keyboard.type(w, { delay: 30 })
    typed += w
    // The agent's call lands while the letters wait for their autosave.
    const set = await agentCall(page, token, 'structure', {
      action: 'set',
      scene: 'SAMPLE0301',
      fields: { status: i % 2 ? 'Draft' : 'Revised' },
    })
    expect(set.status).toBe(200)
    // Sometimes the writer goes straight on, sometimes the autosave runs first.
    await page.waitForTimeout(i % 2 ? 150 : 1300)
  }
  await expectSteady(page, typed)
  // The file holds every word, and the agent's detail.
  const file = await page.evaluate(async () => {
    const fs = await (
      window as unknown as {
        __shiroFs: (id: string) => Promise<{ read(p: string): Promise<string> }>
      }
    ).__shiroFs('sample')
    const v = (
      document.querySelector('#app') as unknown as {
        __vue_app__: { config: { globalProperties: { $pinia: { _s: Map<string, unknown> } } } }
      }
    ).__vue_app__.config.globalProperties.$pinia._s.get('workspace') as {
      vault: { node(id: string): { path: string } }
    }
    return fs.read(v.vault.node('SAMPLE0301').path)
  })
  expect(file).toContain(typed)
  expect(file).toMatch(/status: (Draft|Revised)/)
})
