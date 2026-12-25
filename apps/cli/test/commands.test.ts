import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { captureCommand, captureLauncher, captureLink } from '../src/desk'
import { run } from '../src/run'

let dir = ''
let project = ''

function capture() {
  const out: string[] = []
  const err: string[] = []
  return { io: { out: (l: string) => out.push(l), err: (l: string) => err.push(l) }, out, err }
}

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'shiro-cli-'))
  project = join(dir, 'Salt and Silence')
  const ch = join(project, 'Manuscript', '01 Arrival')
  await mkdir(ch, { recursive: true })
  await mkdir(join(project, 'World', 'Characters'), { recursive: true })
  await writeFile(
    join(ch, '01 The Harbour.md'),
    '---\nstatus: First draft\npov: "[[Mara Vey]]"\nlocation: "[[Port Laurent]]"\n---\nMara reached the harbour as the storm broke.\n',
  )
  await writeFile(
    join(ch, '02 The Wheelhouse.md'),
    'Rousse kept his eyes on the channel markers.\n',
  )
  await writeFile(
    join(project, 'World', 'Characters', 'Mara Vey.md'),
    '---\ntype: character\n---\n',
  )
})

afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

describe('a project.json that cannot be read', () => {
  it('stops every command with an error, and is left as it is', async () => {
    await mkdir(join(project, '.shiro'))
    const broken =
      '{\n  "id": "p_keepme",\n<<<<<<< HEAD\n  "title": "Salt and Silence",\n=======\n' +
      '  "title": "Sel et silence",\n>>>>>>> theirs\n  "language": "fr"\n}\n'
    const file = join(project, '.shiro', 'project.json')
    await writeFile(file, broken)
    for (const command of ['validate', 'stats']) {
      const c = capture()
      expect(await run([command, project], c.io)).toBe(1)
      expect(c.out).toEqual([])
      expect(c.err.join('\n')).toContain('project.json cannot be read')
    }
    expect(await readFile(file, 'utf8')).toBe(broken)
    expect(await readdir(join(project, '.shiro'))).toEqual(['project.json'])
  })
})

describe('shiro on a Markdown folder', () => {
  it('counts words, chapters, scenes and statuses', async () => {
    const c = capture()
    expect(await run(['stats', project, '--json'], c.io)).toBe(0)
    const s = JSON.parse(c.out[0]!)
    expect(s).toMatchObject({ title: 'Salt and Silence', words: 16, chapters: 1, scenes: 2 })
    expect(s.status['First draft']).toBe(1)
    expect(s.status.none).toBe(1)
  })

  it('validates: warnings alone pass, unreadable front matter fails', async () => {
    let c = capture()
    expect(await run(['validate', project], c.io)).toBe(0)
    expect(c.out.join('\n')).toContain('"Port Laurent" has no World entry')
    await writeFile(
      join(project, 'Manuscript', '01 Arrival', '03 Broken.md'),
      '---\nbad: [open\n---\nText.\n',
    )
    c = capture()
    expect(await run(['validate', project, '--json'], c.io)).toBe(1)
    const problems = JSON.parse(c.out[0]!) as { level: string; path: string }[]
    expect(problems.find((p) => p.level === 'error')?.path).toBe(
      'Manuscript/01 Arrival/03 Broken.md',
    )
  })

  it('compiles to Markdown with a preset', async () => {
    const c = capture()
    expect(await run(['compile', project, '--format', 'md', '--out', `${dir}/`], c.io)).toBe(0)
    const md = await readFile(join(dir, 'Salt and Silence.md'), 'utf8')
    expect(md).toContain('Mara reached the harbour')
    expect(md).toContain('Rousse kept his eyes')
  })

  it('compiles an edition once per store, in a style with fonts from the library', async () => {
    await mkdir(join(project, '.shiro', 'compile'), { recursive: true })
    await writeFile(
      join(project, '.shiro', 'editions.json'),
      JSON.stringify({
        editions: [{ id: 'wide', kind: 'book', from: 'ebook', stores: ['kobo', 'apple'] }],
      }),
    )
    await writeFile(
      join(project, '.shiro', 'compile', 'wide.json'),
      JSON.stringify({ style: 'fantasy' }),
    )
    const c = capture()
    expect(await run(['compile', project, '--edition', 'wide', '--out', `${dir}/`], c.io)).toBe(0)
    const kobo = await readFile(join(dir, 'Salt and Silence (Kobo).epub'))
    expect(kobo.subarray(30, 58).toString()).toBe('mimetypeapplication/epub+zip')
    // The style's fonts travel in the EPUB.
    expect(kobo.includes('OEBPS/fonts/')).toBe(true)
    await readFile(join(dir, 'Salt and Silence (Apple Books).epub'))
    // One store only.
    const one = capture()
    expect(
      await run(
        ['compile', project, '--edition', 'wide', '--store', 'kobo', '--out', join(dir, 'k') + '/'],
        one.io,
      ),
    ).toBe(0)
    expect(one.out.join('\n')).toContain('Salt and Silence (Kobo).epub')
    expect(one.out.join('\n')).not.toContain('Apple')
    const bad = capture()
    expect(await run(['compile', project, '--edition', 'nope'], bad.io)).toBe(1)
    expect(bad.err[0]).toContain('No edition "nope"')
  })

  it('exports the project as a zip and the outline as CSV', async () => {
    const c = capture()
    expect(await run(['export', project, '--out', `${dir}/`], c.io)).toBe(0)
    const zip = await readFile(join(dir, 'Salt and Silence.zip'))
    expect(zip.subarray(0, 2).toString()).toBe('PK')
    expect(
      await run(['export', project, '--what', 'outline-csv', '--out', join(dir, 'o.csv')], c.io),
    ).toBe(0)
    expect(await readFile(join(dir, 'o.csv'), 'utf8')).toContain('The Harbour')
  })

  it('explains a bad option or a missing folder', async () => {
    let c = capture()
    expect(await run(['compile', project, '--preset', 'scroll'], c.io)).toBe(2)
    expect(c.err[0]).toContain('Unknown preset')
    c = capture()
    expect(await run(['stats', join(dir, 'nope')], c.io)).toBe(1)
    expect(c.err[0]).toContain('Not a folder')
  })
})

describe('shiro verify', () => {
  it('checks a process report’s signature', async () => {
    const { makeSigningKey, signReport, emptyTally, REPORT_FORMAT } = await import('@shiro/core')
    const signed = await signReport(
      {
        format: REPORT_FORMAT,
        made: '2026-10-31T10:00:00.000Z',
        app: 'Shiro',
        book: { title: 'Salt and Silence', author: '', language: 'en' },
        words: 4,
        tally: { ...emptyTally(), typed: 3, pasted: 1 },
        process: { sessions: 1, activeMinutes: 2, first: null, last: null, changes: 3 },
        ai: { aiUse: 'none', models: [] },
        scenes: [],
      },
      await makeSigningKey(),
    )
    const file = join(dir, 'report.json')
    await writeFile(file, JSON.stringify(signed))
    let c = capture()
    expect(await run(['verify', file], c.io)).toBe(0)
    expect(c.out[0]).toBe('Signature valid.')
    expect(c.out.join('\n')).toContain('typed: 3 (75%)')

    await writeFile(file, JSON.stringify({ ...signed, words: 400 }))
    c = capture()
    expect(await run(['verify', file], c.io)).toBe(1)
    expect(c.out[0]).toContain('does not match')
  })
})

describe('shiro alternatives', () => {
  it('makes, lists, shows, uses, renames and settles a scene’s alternatives', async () => {
    const step = async (...args: string[]) => {
      const c = capture()
      const code = await run(['alternatives', project, 'The Harbour', ...args], c.io)
      return { code, out: c.out.join('\n'), err: c.err.join('\n') }
    }
    expect((await step()).out).toBe('The Harbour has no alternatives')
    expect((await step('new', 'Dark', '--note', 'No one comes')).out).toBe(
      'Made Dark, not in the book',
    )
    expect((await step()).out).toMatch(
      /^\* Original {2}8 words\n {2}Dark {2}8 words {2}No one comes$/,
    )
    expect((await step('show', 'dark')).out).toBe('Mara reached the harbour as the storm broke.')
    expect((await step('use', 'Dark')).out).toBe('Dark is in the book')
    const file = await readFile(
      join(project, 'Manuscript', '01 Arrival', '01 The Harbour.md'),
      'utf8',
    )
    expect(file).toContain('alternative: Dark')
    expect((await step('rename', 'Dark', 'Dark ending')).out).toBe('Renamed Dark to Dark ending')
    expect((await step('settle', 'Original')).out).toBe(
      'The Harbour is settled on Original; 1 kept as snapshots',
    )
    expect((await step('use', 'Nope')).err).toBe('The Harbour has no alternative "Nope"')
    const json = await step('--json')
    expect(JSON.parse(json.out)).toEqual([])
  })
})

describe('shiro inbox', () => {
  it('keeps a thought, a link and a file, and lists what waits', async () => {
    const c = capture()
    expect(await run(['inbox', project], c.io)).toBe(0)
    expect(c.out).toEqual(['The Inbox is empty'])

    const photo = join(dir, 'quay.jpg')
    await writeFile(photo, new Uint8Array([0xff, 0xd8, 0xff]))
    const kept = capture()
    expect(
      await run(
        ['inbox', project, '--add', 'The ferry ran twice a week', '--url', 'https://example.org/f'],
        kept.io,
      ),
    ).toBe(0)
    expect(kept.out[0]).toMatch(
      /^Kept in the Inbox: Inbox\/\d{4}-\d\d-\d\d \d{4} The ferry ran twice a week\.md$/,
    )
    expect(await run(['inbox', project, '--file', photo], capture().io)).toBe(0)

    const list = capture()
    expect(await run(['inbox', project, '--json'], list.io)).toBe(0)
    const items = JSON.parse(list.out[0]!) as { kind: string; source: string; url?: string }[]
    expect(items.map((i) => [i.kind, i.source]).sort()).toEqual([
      ['photo', 'cli'],
      ['text', 'cli'],
    ])
    expect(items.find((i) => i.kind === 'text')!.url).toBe('https://example.org/f')
    expect(await readFile(join(project, 'Inbox', 'assets', 'quay.jpg'))).toEqual(
      Buffer.from([0xff, 0xd8, 0xff]),
    )

    const none = capture()
    expect(await run(['inbox', project, '--add', ' '], none.io)).toBe(2)
    expect(none.err).toEqual(['Nothing to keep: give --add <text>, --url or --file.'])
  })
})

describe('--out', () => {
  it('takes a folder that is there as a folder, with or without a slash', async () => {
    const out = join(dir, 'exports')
    await mkdir(out)
    const c = capture()
    expect(await run(['export', project, '--what', 'outline-csv', '--out', out], c.io)).toBe(0)
    expect(c.err).toEqual([])
    expect(await readdir(out)).toHaveLength(1)
    const md = capture()
    expect(await run(['compile', project, '--format', 'md', '--out', out], md.io)).toBe(0)
    expect(await readdir(out)).toHaveLength(2)
  })

  it('writes an edition into the current folder when no --out is given', async () => {
    await mkdir(join(project, '.shiro'), { recursive: true })
    await writeFile(
      join(project, '.shiro', 'editions.json'),
      JSON.stringify({ editions: [{ id: 'wide', kind: 'book', from: 'markdown' }] }),
    )
    const work = join(dir, 'work')
    await mkdir(work)
    const cwd = process.cwd()
    process.chdir(work)
    try {
      const c = capture()
      expect(await run(['compile', project, '--edition', 'wide'], c.io)).toBe(0)
      expect(c.err).toEqual([])
      expect(await readdir(work)).toHaveLength(1)
    } finally {
      process.chdir(cwd)
    }
  })
})

describe('shiro capture', () => {
  it('writes the link the desktop app reads', () => {
    expect(captureLink()).toBe('shiro://capture')
    expect(captureLink('  ')).toBe('shiro://capture')
    expect(captureLink('', true)).toBe('shiro://capture?voice=1')
    expect(captureLink('Tide tables & a ferry?', true)).toBe(
      'shiro://capture?voice=1&text=Tide%20tables%20%26%20a%20ferry%3F',
    )
  })

  it('opens the link with the system, or starts the app itself when told where it is', () => {
    const link = captureLink('a line')
    expect(captureLauncher(link, 'darwin')).toEqual({ command: 'open', args: [link] })
    expect(captureLauncher(link, 'linux')).toEqual({ command: 'xdg-open', args: [link] })
    // Never through the command shell, which would cut the link at its `&`.
    expect(captureLauncher(link, 'win32')).toEqual({
      command: 'rundll32',
      args: ['url.dll,FileProtocolHandler', link],
    })
    expect(captureLauncher(link, 'linux', '/opt/Shiro/Shiro')).toEqual({
      command: '/opt/Shiro/Shiro',
      args: [link],
    })
  })

  it('reaches the running app, and says so when it cannot', async () => {
    const ran: { command: string; args: string[] }[] = []
    const launch = async (command: string, args: string[]) => void ran.push({ command, args })
    const c = capture()
    expect(
      await captureCommand(['The', 'ferry', 'ran', 'twice'], c.io, launch, { platform: 'linux' }),
    ).toBe(0)
    expect(await captureCommand(['--voice'], c.io, launch, { platform: 'darwin' })).toBe(0)
    expect(ran).toEqual([
      { command: 'xdg-open', args: ['shiro://capture?text=The%20ferry%20ran%20twice'] },
      { command: 'open', args: ['shiro://capture?voice=1'] },
    ])
    expect(c.out).toEqual([])

    const failing = async () => {
      throw new Error('ENOENT')
    }
    const none = capture()
    expect(await captureCommand([], none.io, failing, { platform: 'linux' })).toBe(1)
    expect(none.err[0]).toContain('Is the Shiro desktop app installed?')
    const wrong = capture()
    expect(await captureCommand([], wrong.io, failing, { platform: 'linux', app: '/nope' })).toBe(1)
    expect(wrong.err[0]).toContain('Could not start /nope')
    expect(await captureCommand(['--nope'], capture().io, launch, { platform: 'linux' })).toBe(2)
  })

  it('is in the help', async () => {
    const c = capture()
    expect(await run(['help'], c.io)).toBe(0)
    expect(c.out.join('\n')).toContain('capture [text]')
  })
})

describe('shiro on a folder of notes (a Carnet)', () => {
  it('reads an Obsidian vault as a Carnet: counts its pages, says so, and compiles nothing', async () => {
    const vault = join(dir, 'Garden')
    await mkdir(join(vault, '.obsidian'), { recursive: true })
    await mkdir(join(vault, 'Ideas'), { recursive: true })
    await writeFile(join(vault, 'Welcome.md'), 'Three words here.\n')
    await writeFile(join(vault, 'Ideas', 'Plan.md'), 'Sow beans.\n')
    let c = capture()
    expect(await run(['stats', vault, '--json'], c.io)).toBe(0)
    expect(JSON.parse(c.out[0]!)).toMatchObject({ pages: 2, words: 5, scenes: 0 })
    expect(c.err.join('\n')).toContain('read as a Carnet')
    c = capture()
    expect(await run(['compile', vault], c.io)).toBe(1)
    expect(c.err.join('\n')).toContain('is a Carnet, not a book')
    // Reading leaves the folder as it was: nothing says yet what it is for good.
    expect((await readdir(vault)).sort()).toEqual(['.obsidian', 'Ideas', 'Welcome.md'])
    // A command that writes there keeps that it is a Carnet, in Shiro's own folder.
    c = capture()
    expect(await run(['inbox', vault, '--add', 'A thought'], c.io)).toBe(0)
    expect((await readdir(vault)).sort()).toEqual([
      '.obsidian',
      '.shiro',
      'Ideas',
      'Inbox',
      'Welcome.md',
    ])
    const p = JSON.parse(await readFile(join(vault, '.shiro', 'project.json'), 'utf8'))
    expect(p.kind).toBe('carnet')
    c = capture()
    expect(await run(['stats', vault], c.io)).toBe(0)
    expect(c.err).toEqual([])
    expect(c.out).toEqual(['Garden: 5 words', '2 pages'])
  })
})
