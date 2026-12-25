import { expect, test, type Page } from '@playwright/test'

// The writing desk (docs/desk): the capture window, the sprint pill, its settings and what the
// app's windows tell the tray. The desktop shell is stood in for by `__shiroDesk`: it answers as
// the shell would and writes down what it is told. Each view is a page of the app, as each is
// in its own small window on the desktop.

// A microphone that plays a tone (Chromium's fake device), for the voice memo.
test.use({
  launchOptions: {
    args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'],
  },
  permissions: ['microphone'],
})

interface Stand {
  /** The book open in the app window last in front, as the shell would say. */
  project?: string | null
  /** How the window was asked to open. */
  shown?: { voice?: boolean; text?: string | null; hold?: boolean }
  clipboard?: string | null
  /** No project on this device. */
  empty?: boolean
  /** Dictation is running in a book for this many questions, then stops. */
  live?: number
  os?: 'macos' | 'windows' | 'linux'
  wayland?: boolean
  /** The capture keys are held by another app. */
  taken?: boolean
  action?: { kind: 'sprint'; minutes: number | null }
}

async function stand(page: Page, o: Stand = {}) {
  await page.addInitScript((o: Stand) => {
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
    if (o.empty) w.__shiroNoProjects = true
    w.__shiroTranscribe = async () => 'The keeper rang the bell at dusk.'
    const told = {
      hidden: 0,
      set: [] as unknown[],
      tray: [] as { status: string; title: string; sprints: { id: string; text: string }[] }[],
      sprint: [] as unknown[],
      project: [] as (string | null)[],
      open: [] as unknown[],
    }
    w.__desk = told
    const heard: Record<string, ((payload?: unknown) => void)[]> = {}
    w.__deskSay = (name: string, payload?: unknown) =>
      (heard[name] ?? []).forEach((cb) => cb(payload))
    const on = (name: string) => (cb: (payload?: unknown) => void) => {
      ;(heard[name] ??= []).push(cb)
      return Promise.resolve(() => {})
    }
    const os = o.os ?? 'linux'
    const state = {
      settings: {
        captureKey: 'Shift+Super+KeyI' as string | null,
        voiceKey: null as string | null,
        voiceHold: false,
        keepReady: null as boolean | null,
        pill: true,
        clipboard: false,
        browserUrl: false,
      },
      os,
      ready: true,
      tray: true,
      gnome: false,
      wayland: !!o.wayland,
      portal: false,
      portalKeys: {},
      paused: false,
      problems: (o.taken ? { capture: 'taken' } : {}) as Record<string, string>,
      suggested: ['Shift+Super+KeyI', 'Shift+Super+KeyJ', 'Shift+Super+KeyK'],
      command: '/opt/Shiro/Shiro --capture',
      autostart: false,
    }
    let shown: unknown = { voice: false, text: null, hold: false, ...o.shown }
    let live = o.live ?? 0
    let action: unknown = o.action ?? null
    w.__shiroDesk = {
      get: async () => structuredClone(state),
      async set(patch: Record<string, unknown>) {
        told.set.push(patch)
        // What the shell refuses, it refuses with a code.
        if (patch.captureKey === 'Control+Space') throw new Error('reserved')
        const { autostart, ...rest } = patch
        Object.assign(state.settings, rest)
        if (typeof autostart === 'boolean') state.autostart = autostart
        if ('keepReady' in patch) state.ready = !!patch.keepReady
        // The suggestion is free; other keys stay taken on this stand-in computer.
        if ('captureKey' in patch)
          state.problems =
            o.taken && patch.captureKey && patch.captureKey !== 'Shift+Super+KeyJ'
              ? { capture: 'taken' }
              : {}
        return structuredClone(state)
      },
      onChange: on('changed'),
      showCapture: async () => {},
      hideCapture: async () => void told.hidden++,
      async takeCapture() {
        const now = shown
        shown = null
        return {
          shown: now,
          project: o.project ?? null,
          clipboard: o.clipboard ?? null,
          appOpen: true,
        }
      },
      onCapture: on('capture'),
      onCaptureHidden: on('capture-hidden'),
      onVoice: on('voice'),
      onCaptureUrl: on('capture-url'),
      dictationLive: async () => live-- > 0,
      project: (id: string | null) => void told.project.push(id),
      tray: (text: (typeof told.tray)[number]) => void told.tray.push(text),
      sprint: (s: unknown) => void told.sprint.push(s),
      sprintNow: async () => null,
      onSprint: on('sprint'),
      async takeAction() {
        const a = action
        action = null
        return a
      },
      onAction: on('action'),
      open: async (a: unknown) => void told.open.push(a ?? null),
    }
  }, o)
}

const told = (page: Page) =>
  page.evaluate(
    () =>
      (window as unknown as { __desk: Record<string, unknown> }).__desk as {
        hidden: number
        set: Record<string, unknown>[]
        tray: { status: string; title: string; sprints: { id: string; text: string }[] }[]
        sprint: ({ phase: string; endsAt: number | null; words: number } | null)[]
        project: (string | null)[]
        open: unknown[]
      },
  )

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

const field = (page: Page) => page.getByTestId('inbox-field')
const said = (page: Page) => page.getByTestId('capture-said')

test('a thought goes to the Inbox of the book open in the app, and the window gives way', async ({
  page,
}) => {
  await stand(page, { project: 'low-water' })
  await page.goto('/#/capture')
  // The app's shell is not there: one small window, one thing in it.
  await expect(page.getByTestId('capture')).toBeVisible()
  await expect(page.locator('.inbox-button')).toHaveCount(0)
  await expect(field(page)).toBeFocused()
  await expect(page.getByTestId('capture-to')).toContainText('To Low Water')

  await field(page).fill('The ferry stops running at the first frost.')
  await field(page).press('Shift+Enter')
  await field(page).pressSequentially('Ask who decides.')
  // Shift+Enter starts a new paragraph; Enter keeps the thought.
  await expect(field(page).locator('p')).toHaveText([
    'The ferry stops running at the first frost.',
    'Ask who decides.',
  ])
  await field(page).press('Enter')
  await expect(said(page)).toHaveText('Kept in Low Water.')
  await expect(field(page)).toHaveText('')
  expect((await told(page)).hidden).toBe(1)

  // In that book's Inbox, tagged as caught with the shortcut, and nowhere else.
  const kept = await inboxOf(page, 'low-water')
  expect(kept).toHaveLength(1)
  expect(kept[0]).toContain('source: shortcut')
  expect(kept[0]).toContain('The ferry stops running at the first frost.\n\nAsk who decides.')
  expect(await inboxOf(page, 'sample')).toHaveLength(0)

  // The book shows it once opened: the same Inbox the writer knows.
  await page.evaluate(() => (location.hash = '#/p/low-water/write'))
  await page.getByTestId('inbox-button').click()
  await expect(page.getByTestId('inbox-sheet').getByTestId('inbox-item')).toContainText(
    'The ferry stops running at the first frost.',
  )
})

test('with no book open it goes to the book worked on last, and the writer can pick another', async ({
  page,
}) => {
  await stand(page)
  await page.goto('/#/capture')
  const to = page.getByTestId('capture-to')
  // No book is open in the app: the first of the writer's books, as Home lists them.
  const first = (await to.innerText()).replace(/^To /, '').trim()
  expect(first.length).toBeGreaterThan(0)

  // The list: every book on this computer, each with its key.
  await to.click()
  const choices = page.getByTestId('capture-destination')
  await expect(choices.first()).toContainText(first)
  await expect(choices.first()).toContainText('1')
  const second = (await choices.nth(1).locator('.to-title').innerText()).trim()
  expect(second).not.toBe(first)
  await choices.nth(1).click()
  await expect(to).toContainText(`To ${second}`)
  await expect(field(page)).toBeFocused()

  // Ctrl+1 (Cmd on a Mac) goes back to the first; the keys work from the field.
  await field(page).fill('A line for the first book.')
  await field(page).press('ControlOrMeta+Digit1')
  await expect(to).toContainText(`To ${first}`)
  await field(page).press('ControlOrMeta+Digit2')
  await expect(to).toContainText(`To ${second}`)
  await field(page).press('Enter')
  await expect(said(page)).toHaveText(`Kept in ${second}.`)

  // The choice held for that capture only: shown again, the rule picks again.
  await page.evaluate(() => {
    const w = window as unknown as { __deskSay(name: string): void }
    w.__deskSay('capture')
  })
  await expect(field(page)).toBeFocused()
})

test('Esc hides the window and the draft is there next time', async ({ page }) => {
  await stand(page, { project: 'sample' })
  await page.goto('/#/capture')
  await field(page).fill('Half a thought about the lighthouse')
  await page.keyboard.press('Escape')
  await expect.poll(async () => (await told(page)).hidden).toBe(1)
  // Nothing was kept, and nothing was lost.
  expect(await inboxOf(page, 'sample')).toHaveLength(0)
  await expect(field(page)).toHaveText('Half a thought about the lighthouse')

  // The app quit and started again: the draft is still the field's.
  await page.reload()
  await expect(field(page)).toHaveText('Half a thought about the lighthouse')
  await field(page).press('Enter')
  await expect(said(page)).toHaveText('Kept in Salt and Silence.')
  await page.reload()
  await expect(field(page)).toHaveText('')
})

test('a writer with no project is told, and their text is not thrown away', async ({ page }) => {
  await stand(page, { empty: true })
  await page.goto('/#/capture')
  await expect(page.getByTestId('capture-guest')).toContainText(
    'Create a project to keep this. Your text stays here.',
  )
  await expect(page.getByTestId('capture-to')).toHaveCount(0)
  await field(page).fill('An idea before there is a book')
  await field(page).press('Enter')
  // Not kept anywhere, still in the field, and still there after the window comes back.
  await expect(field(page)).toHaveText('An idea before there is a book')
  expect((await told(page)).hidden).toBe(0)
  await page.getByRole('button', { name: 'Create a project' }).click()
  expect((await told(page)).open).toEqual([{ kind: 'new-project' }])
  await page.reload()
  await expect(field(page)).toHaveText('An idea before there is a book')
})

test('a voice memo is recorded, kept and written out on this computer', async ({ page }) => {
  await stand(page, { project: 'sample' })
  await page.goto('/#/capture')
  await page.getByTestId('inbox-record').click()
  await expect(page.getByTestId('inbox-recording')).toContainText('Recording 0:02', {
    timeout: 6000,
  })
  await page.getByTestId('inbox-stop').click()
  // The memo is kept at once; its words follow, and then the window gives way.
  await expect.poll(async () => (await inboxOf(page, 'sample')).length).toBe(1)
  await expect.poll(async () => (await told(page)).hidden).toBe(1)
  const [memo] = await inboxOf(page, 'sample')
  expect(memo).toContain('kind: voice')
  expect(memo).toContain('source: shortcut')
  expect(memo).toContain('The keeper rang the bell at dusk.')
  expect(memo).toMatch(/Inbox\/assets\/Voice memo \d{4}\.webm/)
})

test('the voice shortcut opens the window already recording, and Esc keeps the memo', async ({
  page,
}) => {
  await stand(page, { project: 'sample', shown: { voice: true } })
  await page.goto('/#/capture')
  await expect(page.getByTestId('inbox-recording')).toContainText('Recording 0:01', {
    timeout: 6000,
  })
  // Esc is "I am done", not "throw it away".
  await page.keyboard.press('Escape')
  await expect.poll(async () => (await inboxOf(page, 'sample')).length).toBe(1)
  expect((await inboxOf(page, 'sample'))[0]).toContain('kind: voice')
})

test('a memo does not cut dictation off: it is written out once dictation stops', async ({
  page,
}) => {
  await stand(page, { project: 'sample', live: 2 })
  await page.goto('/#/capture')
  await page.getByTestId('inbox-record').click()
  await expect(page.getByTestId('inbox-recording')).toContainText('Recording 0:01', {
    timeout: 6000,
  })
  await page.getByTestId('inbox-stop').click()
  await expect(said(page)).toHaveText(
    'Dictation is running in Shiro. The memo is kept, and written out when it stops.',
  )
  // Kept already, without its words; they come when dictation has stopped.
  await expect.poll(async () => (await inboxOf(page, 'sample')).length).toBe(1)
  expect((await inboxOf(page, 'sample'))[0]).not.toContain('The keeper rang the bell')
  await expect
    .poll(async () => (await inboxOf(page, 'sample'))[0], { timeout: 10_000 })
    .toContain('The keeper rang the bell at dusk.')
})

test('a file dropped in is kept, text sent with a link is added, the clipboard starts the field', async ({
  page,
}) => {
  await stand(page, { project: 'sample', shown: { text: 'From the terminal' } })
  await page.goto('/#/capture')
  // `shiro capture "…"` and shiro://capture?text=… put their text in the field; Enter keeps it.
  await expect(field(page)).toHaveText('From the terminal')
  await page.getByTestId('inbox-file').setInputFiles({
    name: 'tide table.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('%PDF-1.4'),
  })
  await expect.poll(async () => (await inboxOf(page, 'sample')).length).toBe(1)
  expect((await inboxOf(page, 'sample'))[0]).toContain('tide table.pdf')

  const other = await page.context().newPage()
  await stand(other, { project: 'sample', clipboard: 'Copied in another app' })
  await other.goto('/#/capture')
  // The clipboard's text, selected: typing replaces it.
  await expect(field(other)).toHaveText('Copied in another app')
  await other.keyboard.type('My own words')
  await expect(field(other)).toHaveText('My own words')
})

test('the pill shows the sprint it is sent, then one calm line', async ({ page }) => {
  await stand(page)
  await page.goto('/#/pill')
  const pill = page.getByTestId('pill')
  await expect(pill).toBeVisible()
  const say = (s: unknown) =>
    page.evaluate((s) => {
      const w = window as unknown as { __deskSay(name: string, payload: unknown): void }
      w.__deskSay('sprint', s)
    }, s)

  await say({ phase: 'sprint', endsAt: Date.now() + 24 * 60_000 + 30_000, left: 0, words: 412 })
  await expect(page.getByTestId('pill-time')).toHaveText(/^24:[0-3]\d$/)
  await expect(page.getByTestId('pill-words')).toHaveText('412 words')
  // It counts down by itself between what it is sent.
  const before = await page.getByTestId('pill-time').innerText()
  await expect(page.getByTestId('pill-time')).not.toHaveText(before, { timeout: 4000 })
  await expect(pill).toHaveAttribute('aria-label', /^Sprint, 24:\d\d left, 412 words$/)

  await say({ phase: 'sprint', endsAt: null, left: 600_000, words: 500, target: 1000 })
  await expect(page.getByTestId('pill-time')).toHaveText('10:00')
  await expect(page.getByTestId('pill-words')).toHaveText('Paused · 500 / 1,000 words')

  await say({ phase: 'break', endsAt: Date.now() + 5 * 60_000, left: 0, words: 0 })
  await expect(pill).toContainText('Break')

  await say({ phase: 'done', endsAt: null, left: 0, words: 612, run: 9, mode: 'daily' })
  await expect(page.getByTestId('pill-done')).toHaveText('+612 words · day 9')
  // No run to speak of (a first day, a day off): the words alone, never a loss.
  await say({ phase: 'done', endsAt: null, left: 0, words: 40, run: 0, mode: 'daily' })
  await expect(page.getByTestId('pill-done')).toHaveText('+40 words')
  await say({ phase: 'done', endsAt: null, left: 0, words: 1, run: 4, mode: 'weekly' })
  await expect(page.getByTestId('pill-done')).toHaveText('+1 word · week 4')
})

test('an app window tells the desk its book, the tray what Home says, and the pill its sprint', async ({
  page,
}) => {
  await stand(page)
  await page.goto('/')
  // Home's own numbers, then the tray's line: the same count, written the same way.
  await expect.poll(async () => (await told(page)).tray.length).toBeGreaterThan(0)
  const tray = (await told(page)).tray.at(-1)!
  expect(tray.status).toMatch(/words/)
  expect(tray.sprints.map((s) => s.text)).toEqual([
    '10 min',
    '15 min',
    '25 min',
    '45 min',
    '60 min',
  ])
  const today = page.getByTestId('home-today')
  const words = (await today.locator('.count .big').innerText()).trim()
  const of = (await today.getByTestId('home-today-of').innerText()).trim()
  const goal = /^of ([\d,]+) words$/.exec(of)?.[1]
  expect(tray.status.split(' · ')[0]).toBe(
    goal ? `${words} / ${goal} words` : `${words} ${words === '1' ? 'word' : 'words'} today`,
  )
  expect(tray.title).toBe(goal ? `${words}/${goal}` : words)
  expect((await told(page)).project.at(-1)).toBe(null)

  await page.goto('/#/p/sample/write')
  await expect.poll(async () => (await told(page)).project.at(-1)).toBe('sample')
})

test('Start sprint from the tray starts it in the book, and the pill is told', async ({ page }) => {
  await stand(page, { action: { kind: 'sprint', minutes: 10 } })
  await page.goto('/#/p/sample/write')
  await expect
    .poll(async () => (await told(page)).sprint.at(-1)?.phase, { timeout: 15_000 })
    .toBe('sprint')
  const sprint = (await told(page)).sprint.at(-1)!
  // Ten minutes, as picked in the tray's menu.
  const left = sprint.endsAt! - Date.now()
  expect(left).toBeGreaterThan(9 * 60_000)
  expect(left).toBeLessThanOrEqual(10 * 60_000)
  // The plan is now the writer's last: the tray offers it first.
  await expect
    .poll(async () => (await told(page)).tray.at(-1)?.sprints[0])
    .toEqual({ id: 'last', text: 'Like last time (10 min)' })
})

test('Settings: the keys are recorded, a clash is said with a way out, and the switches hold', async ({
  page,
}) => {
  await stand(page, { taken: true, os: 'windows' })
  await page.goto('/#/settings/shortcuts')
  const desk = page.getByTestId('desk-settings')
  await expect(desk).toContainText('From any app')
  await expect(desk).toContainText('These settings stay on this computer.')
  const keys = page.getByTestId('desk-keys-capture')
  await expect(keys).toHaveText('Win Shift I')
  // Another app holds them: said beside the keys, with the next suggestion one click away.
  await expect(desk).toContainText('Win Shift I is used by another app.')
  await page.getByTestId('desk-suggest-capture').click()
  await expect(keys).toHaveText('Win Shift J')
  await expect(desk).not.toContainText('is used by another app')
  expect((await told(page)).set.at(-1)).toEqual({ captureKey: 'Shift+Super+KeyJ' })

  // New keys by pressing them; the shell refuses the ones an input method uses, and says why.
  await keys.click()
  await expect(keys).toHaveText('Press the new keys')
  await page.keyboard.press('Control+Space')
  await expect(desk).toContainText(
    'Ctrl Space is used by the system or by keyboards for other languages.',
  )
  await page.keyboard.press('Control+Alt+F9')
  await expect(page.getByTestId('desk-said')).toHaveText('Ctrl Alt F9 is used by another app.')
  await expect(keys).toHaveText('Ctrl Alt F9')
  await expect(keys).toBeFocused()
  // Esc leaves the keys as they were.
  await keys.press('Enter')
  await page.keyboard.press('Escape')
  await expect(keys).toHaveText('Ctrl Alt F9')

  // Every control is a named switch, reached and flipped by keyboard.
  const ready = page.getByRole('switch', { name: 'Keep Shiro ready for the shortcut' })
  await expect(ready).toHaveAttribute('aria-checked', 'true')
  await ready.focus()
  await page.keyboard.press('Space')
  await expect(ready).toHaveAttribute('aria-checked', 'false')
  await page.getByRole('switch', { name: 'Show the sprint pill' }).click()
  await page.getByRole('switch', { name: 'Open Shiro when the computer starts' }).click()
  await page.getByRole('switch', { name: 'Start with the clipboard' }).click()
  const set = (await told(page)).set
  expect(set.slice(-4)).toEqual([
    { keepReady: false },
    { pill: false },
    { autostart: true },
    { clipboard: true },
  ])
  // The browser's page is a Mac's switch only.
  await expect(page.getByRole('switch', { name: 'Add the page open in the browser' })).toHaveCount(
    0,
  )
})

test('Settings on Wayland give the command to bind, in French too', async ({ page }) => {
  await stand(page, { wayland: true })
  await page.goto('/#/settings/shortcuts')
  const wayland = page.getByTestId('desk-wayland')
  await expect(wayland).toContainText('On Wayland, the desktop holds the shortcuts')
  await expect(page.getByTestId('desk-command')).toHaveText('/opt/Shiro/Shiro --capture')
  await expect(wayland).toContainText('GNOME: Settings, Keyboard')
  await expect(wayland).toContainText('KDE Plasma: System Settings')
  await expect(wayland).toContainText('shiro capture')
  await expect(wayland).toContainText('shiro://capture')

  await page.evaluate(() => {
    const ui = JSON.parse(localStorage.getItem('shiro.ui') ?? '{}')
    localStorage.setItem('shiro.ui', JSON.stringify({ ...ui, locale: 'fr', theme: 'ink' }))
  })
  await page.reload()
  await expect(page.getByTestId('desk-wayland')).toContainText(
    'Sous Wayland, c’est le bureau qui tient les raccourcis',
  )
  await expect(page.getByTestId('desk-settings')).toContainText(
    'Garder Shiro prêt pour le raccourci',
  )
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'ink')
})
