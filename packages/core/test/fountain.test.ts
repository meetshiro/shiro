import { describe, expect, it } from 'vitest'
import {
  eighthsLabel,
  readScript,
  scriptElements,
  scriptPages,
  scriptRuns,
  writeFountain,
} from '../src/script/fountain'

const SCENE = `EXT. RIVER LANDING - DAWN #3#

Fog. A flat ferry noses into the *reeds*.

ALINE
(not looking up)
Crossing's four sous.

THOMAS ^
It was two yesterday.

CUT TO:

# ACT TWO

= Aline doubles the price.

[[Thomas is the engineer.]]

~Row, row the ferry

.FLASHBACK

!BOOM.

@McCLANE
Yippee.

> FADE OUT.

>THE END<

===

/* cut
this */`

const roles = (body: string, open?: number) =>
  readScript(body, open === undefined ? {} : { open }).map((l) => l.role)

describe('readScript', () => {
  it('reads every Fountain element', () => {
    const lines = readScript(SCENE)
    const by = (text: string) => lines.find((l) => l.text === text)
    expect(by('EXT. RIVER LANDING - DAWN')).toMatchObject({ role: 'heading', number: '3' })
    expect(by('Fog. A flat ferry noses into the *reeds*.')?.role).toBe('action')
    expect(by('ALINE')).toMatchObject({ role: 'character', dual: 'left', speaker: 'ALINE' })
    expect(by('(not looking up)')).toMatchObject({ role: 'parenthetical', dual: 'left' })
    expect(by("Crossing's four sous.")).toMatchObject({ role: 'dialogue', speaker: 'ALINE' })
    expect(by('THOMAS')).toMatchObject({ role: 'character', dual: 'right' })
    expect(by('It was two yesterday.')).toMatchObject({ role: 'dialogue', dual: 'right' })
    expect(by('CUT TO:')?.role).toBe('transition')
    expect(by('ACT TWO')).toMatchObject({ role: 'section', depth: 1 })
    expect(by('Aline doubles the price.')?.role).toBe('synopsis')
    expect(by('Thomas is the engineer.')?.role).toBe('note')
    expect(by('Row, row the ferry')?.role).toBe('lyric')
    expect(by('FLASHBACK')?.role).toBe('heading')
    expect(by('BOOM.')?.role).toBe('action')
    expect(by('McCLANE')?.role).toBe('character')
    expect(by('FADE OUT.')?.role).toBe('transition')
    expect(by('THE END')?.role).toBe('centered')
    expect(lines.filter((l) => l.role === 'break')).toHaveLength(1)
    expect(lines.filter((l) => l.role === 'boneyard')).toHaveLength(2)
  })

  it('keeps one role per line, blank lines included', () => {
    expect(readScript(SCENE)).toHaveLength(SCENE.split('\n').length)
  })

  it('reads capitals followed by a blank line as action', () => {
    expect(roles('Before.\n\nBOOM.\n\nAfter.')).toEqual([
      'action',
      'blank',
      'action',
      'blank',
      'action',
    ])
  })

  it('reads a name being typed on the last line as a cue', () => {
    expect(roles('Fog.\n\nALINE', 2)).toEqual(['action', 'blank', 'character'])
    expect(roles('Fog.\n\nALINE')).toEqual(['action', 'blank', 'action'])
    // Enter pressed after the name: the empty line being written doesn't end it.
    expect(roles('Fog.\n\nALINE\n\nMore.', 3)).toEqual([
      'action',
      'blank',
      'character',
      'blank',
      'action',
    ])
  })

  it('reads French headings and names with accents', () => {
    expect(roles('INT. CUISINE - JOUR\n\nÉLODIE\nBonjour.')).toEqual([
      'heading',
      'blank',
      'character',
      'dialogue',
    ])
  })

  it('needs a blank line before a heading', () => {
    expect(roles('She walks.\nINT. HOUSE')).toEqual(['action', 'action'])
  })

  it('drops a dual mark with no speech before it', () => {
    const l = readScript('Fog.\n\nTHOMAS ^\nHi.')
    expect(l[2]!.dual).toBeUndefined()
    expect(l[3]!.dual).toBeUndefined()
  })
})

describe('scriptElements and writeFountain', () => {
  it('gathers lines into elements', () => {
    const els = scriptElements(readScript('Fog.\nMore fog.\n\nALINE\nOne.\nTwo.'))
    expect(els.map((e) => [e.role, e.lines])).toEqual([
      ['action', ['Fog.', 'More fog.']],
      ['character', ['ALINE']],
      ['dialogue', ['One.', 'Two.']],
    ])
  })

  it('writes elements back so they read the same', () => {
    const els = scriptElements(readScript(SCENE))
    const again = scriptElements(readScript(writeFountain(els)))
    expect(again).toEqual(els)
  })

  it('adds forcing marks only where needed', () => {
    const text = writeFountain([
      { role: 'heading', lines: ['FLASHBACK'] },
      { role: 'action', lines: ['BOOM.'] },
      { role: 'action', lines: ['BANG.', 'She runs.'] },
      { role: 'character', lines: ['McCLANE'] },
      { role: 'dialogue', lines: ['Yippee.'] },
      { role: 'heading', lines: ['INT. HOUSE - DAY'] },
    ])
    expect(text).toBe(
      '.FLASHBACK\n\nBOOM.\n\n!BANG.\nShe runs.\n\n@McCLANE\nYippee.\n\nINT. HOUSE - DAY\n',
    )
  })
})

describe('pages', () => {
  it('counts a page of script as about a minute', () => {
    const speech = 'ALINE\nCrossing is four sous today and every day after.\n\n'
    const body = `INT. FERRY - DAY\n\n${speech.repeat(20)}`
    const p = scriptPages(body)
    // 20 speeches of a cue, two lines and a blank, plus the heading.
    expect(p.lines).toBe(1 + 20 * 3 + 19 + 1)
    expect(p.eighths).toBe(Math.round((p.lines / 55) * 8))
  })

  it('gives any scene at least an eighth', () => {
    expect(scriptPages('INT. HOUSE - DAY').eighths).toBe(1)
    expect(scriptPages('').eighths).toBe(0)
  })

  it('writes eighths as productions do', () => {
    expect(eighthsLabel(5)).toBe('5/8')
    expect(eighthsLabel(11)).toBe('1 3/8')
    expect(eighthsLabel(16)).toBe('2')
  })
})

describe('scriptRuns', () => {
  it('reads Fountain emphasis', () => {
    expect(scriptRuns('a *b* **c** _d_ \\*e')).toEqual([
      { text: 'a ' },
      { text: 'b', em: true },
      { text: ' ' },
      { text: 'c', strong: true },
      { text: ' ' },
      { text: 'd', u: true },
      { text: ' *e' },
    ])
  })

  it('leaves a lone star alone', () => {
    expect(scriptRuns('5 * 3')).toEqual([{ text: '5 * 3' }])
  })
})

describe('a script scene in a prose book', () => {
  it('compiles as one script block, in every format', async () => {
    const { sampleVault } = await import('./fixtures/book')
    const { buildBook, presetSettings, toHtml, toMarkdown, toPlainText, toTypst, toDocx } =
      await import('../src')
    const v = await sampleVault()
    const all = (n: import('../src').BinderNode): import('../src').BinderNode[] => [
      n,
      ...n.children.flatMap(all),
    ]
    const scene = all(v.manuscript).find((n) => n.title === 'Ferry')!
    await v.saveScene(
      scene.id,
      'INT. RADIO STUDIO - NIGHT\n\nANNOUNCER\n(warm)\nGood evening, *river towns*.\n\n[[cut?]]\n\nCUT TO:',
      { format: 'screenplay' },
    )
    const s = presetSettings('kdp-paperback', 'en')
    const book = buildBook({ vault: v, settings: s, publish: {} })
    const block = book.sections.flatMap((x) => x.blocks).find((b) => b.t === 'script') as Extract<
      import('../src').Block,
      { t: 'script' }
    >
    expect(block.els.map((e) => e.role)).toEqual([
      'heading',
      'character',
      'parenthetical',
      'dialogue',
      'transition',
    ])
    expect(block.els[3]!.runs.find((r) => r.em)?.text).toBe('river towns')
    expect(toHtml(book, s)).toContain('<p class="sc-character">ANNOUNCER</p>')
    expect(toMarkdown(book, s)).toContain('> [!script]\n> INT. RADIO STUDIO - NIGHT')
    expect(toPlainText(book, s)).toContain('                    ANNOUNCER')
    expect(toTypst(book, s, 1)).toContain('#smallcaps[ANNOUNCER]')
    expect((await toDocx(book, s)).byteLength).toBeGreaterThan(1000)
  })
})

describe('stage plays', () => {
  it('reads acts and scenes as headings, in English and French', async () => {
    const { readScript, scriptStyle, scriptPages, SCREENPLAY_PAGE, STAGE_PAGE } =
      await import('../src')
    const play = 'ACT ONE\n\nA landing. Fog.\n\nALINE\nFour sous.\n\nSCÈNE 2\nALINE, THOMAS\n'
    expect(readScript(play, { stage: true }).map((l) => l.role)).toEqual([
      'heading',
      'blank',
      'action',
      'blank',
      'character',
      'dialogue',
      'blank',
      'heading',
      'action',
      'blank',
    ])
    expect(readScript(play)[0]!.role).toBe('action')
    expect(scriptStyle('stage-play', 'fr')).toBe('theatre')
    expect(scriptStyle('stage-play', 'en')).toBe('stage')
    expect(scriptStyle('screenplay', 'fr')).toBe('screenplay')
    expect(scriptPages(play, STAGE_PAGE).lines).toBeGreaterThan(0)
    expect(scriptPages(play, SCREENPLAY_PAGE).lines).toBeGreaterThan(0)
  })

  it('sets a play in a prose book with centred acts and directions in italics', async () => {
    const { scriptBlocks } = await import('../src/compile/markdown')
    const { scriptHtml } = await import('../src/compile/script')
    const [b] = scriptBlocks('ACT ONE\n\nA landing.\n\nALINE\nFour sous.', 'stage')
    expect(b).toMatchObject({ t: 'script', style: 'stage' })
    const html = scriptHtml(b?.t === 'script' ? b.els : [], () => 'x', 'stage')
    expect(html).toContain('class="script stage"')
  })
})

describe('script reports', () => {
  it('reads headings, cast and places across scenes', async () => {
    const { readHeading, scriptReport } = await import('../src')
    expect(readHeading('INT. RIVER LANDING - DAWN')).toEqual({
      setting: 'int',
      place: 'RIVER LANDING',
      time: 'DAWN',
    })
    expect(readHeading('INT./EXT. FERRY - CONTINUOUS').setting).toBe('int-ext')
    expect(readHeading('EXT. ROAD – NUIT')).toMatchObject({
      setting: 'ext',
      place: 'ROAD',
      time: 'NUIT',
    })
    const r = scriptReport([
      {
        id: 'a',
        style: 'screenplay',
        body: 'EXT. RIVER LANDING - DAWN\n\nALINE\nFour sous.\n\nTHOMAS\nIt was two.\n\nALINE\nFour.',
      },
      { id: 'b', style: 'screenplay', body: 'INT. FERRY - NIGHT\n\nTHOMAS (V.O.)\nStill four.' },
      { id: 'c', style: 'screenplay', body: 'EXT. RIVER LANDING - NIGHT\n\nFog.' },
    ])
    expect(r.cast.map((c) => [c.name, c.speeches, c.scenes.length])).toEqual([
      ['THOMAS', 2, 2],
      ['ALINE', 2, 1],
    ])
    expect(r.places[0]).toMatchObject({
      place: 'RIVER LANDING',
      settings: ['ext'],
      scenes: ['a', 'c'],
    })
    expect(r.times.map((t) => t.time)).toEqual(['NIGHT', 'DAWN'])
    expect(r.eighths).toBeGreaterThan(0)
  })
})

describe('a script passage in prose', () => {
  it('reads a > [!script] quote as Fountain, never as Markdown', async () => {
    const { proseAndScripts } = await import('../src')
    const text =
      'The radio crackled.\n\n> [!script]\n> # ACT ONE\n>\n> ANNOUNCER\n> Good evening.\n\nShe turned it off.'
    expect(proseAndScripts(text)).toEqual([
      { prose: 'The radio crackled.\n' },
      { script: '# ACT ONE\n\nANNOUNCER\nGood evening.', kind: 'script' },
      { prose: '\nShe turned it off.' },
    ])
    expect(proseAndScripts('No passage.')).toEqual([{ prose: 'No passage.' }])
    const { parseBody } = await import('../src/compile/markdown')
    const blocks = parseBody(text, { notes: [], noteCount: 0 } as never)
    expect(blocks.map((b) => b.t)).toEqual(['p', 'script', 'p'])
    const script = blocks[1] as Extract<(typeof blocks)[number], { t: 'script' }>
    expect(script.els.map((e) => e.role)).toEqual(['character', 'dialogue'])
  })
})
