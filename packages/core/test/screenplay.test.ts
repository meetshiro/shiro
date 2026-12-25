import { describe, expect, it } from 'vitest'
import {
  breakScriptPages,
  buildBook,
  presetSettings,
  readScript,
  scriptElements,
  toFdx,
  toFountain,
  toScriptDocx,
  toScriptTypst,
  type BinderNode,
  type Book,
  type ScriptEl,
} from '../src'
import { scriptBlocks } from '../src/compile/markdown'

const SCENE = `EXT. RIVER LANDING - DAWN #1#

Fog. A flat ferry noses into the *reeds*.

ALINE
(not looking up)
Crossing's four sous.

THOMAS ^
It was two yesterday.

CUT TO:`

const els = (text: string) => (scriptBlocks(text)[0] as { els: ScriptEl[] }).els

async function screenplayBook(body = SCENE): Promise<Book> {
  const { sampleVault } = await import('./fixtures/book')
  const v = await sampleVault()
  const all = (n: BinderNode): BinderNode[] => [n, ...n.children.flatMap(all)]
  const scenes = all(v.manuscript).filter((n) => n.kind === 'scene')
  for (const sc of scenes)
    await v.saveScene(sc.id, sc === scenes[0] ? body : '', { format: 'screenplay' })
  return buildBook({ vault: v, settings: presetSettings('script-pdf', 'en'), publish: {} })
}

describe('industry pages', () => {
  it('sets each element at its place on the page', () => {
    const [page] = breakScriptPages(els(SCENE))
    const at = (text: string) =>
      page!.find((l) =>
        l.some((s) =>
          s.runs
            .map((r) => r.text)
            .join('')
            .includes(text),
        ),
      )!
    expect(at('EXT. RIVER LANDING')[0]).toMatchObject({ x: 0, bold: true, number: '1' })
    expect(at('ALINE')[0]!.x).toBe(7)
    // Dual: Thomas beside Aline, on the same line.
    expect(at('ALINE').length).toBe(2)
    expect(at('ALINE')[1]!.x).toBeGreaterThan(30)
    expect(at('CUT TO:')[0]!.x).toBe(60 - 'CUT TO:'.length)
  })

  it('breaks a long speech with (MORE) and the cue again, (CONT’D)', () => {
    const speech = Array.from(
      { length: 40 },
      (_, i) => `Line ${i} of the speech goes on here.`,
    ).join(' ')
    const action = Array.from({ length: 20 }, () => 'Fog on the water.').join('\n\n')
    const pages = breakScriptPages(els(`${action}\n\nALINE\n${speech}`))
    expect(pages.length).toBe(2)
    const text = (l: (typeof pages)[number][number]) =>
      l.flatMap((s) => s.runs.map((r) => r.text)).join('')
    expect(text(pages[0]!.at(-1)!)).toBe('(MORE)')
    expect(text(pages[1]![0]!)).toBe("ALINE (CONT'D)")
    expect(pages[0]!.length).toBeLessThanOrEqual(55)
    // Never a heading at the foot of a page.
    const many = Array.from({ length: 26 }, (_, i) => `Beat ${i}.`).join('\n\n')
    const p2 = breakScriptPages(els(`${many}\n\nINT. CABIN - NIGHT\n\nFog.`))
    expect(text(p2[0]!.at(-1)!)).not.toContain('CABIN')
  })

  it('writes a Typst source with the pages already broken', async () => {
    const book = await screenplayBook()
    const src = toScriptTypst(book)
    expect(src).toContain('"Courier Prime"')
    expect(src).toContain('ALINE')
    expect(src).toContain('#pagebreak()')
  })
})

describe('script files', () => {
  it('writes Fountain that reads back as the same script', async () => {
    const book = await screenplayBook()
    const f = toFountain(book)
    expect(f).toMatch(/^Title: /)
    const body = f.slice(f.indexOf('\n\n') + 2)
    const roles = scriptElements(readScript(body)).map((e) => e.role)
    expect(roles).toEqual([
      'heading',
      'action',
      'character',
      'parenthetical',
      'dialogue',
      'character',
      'dialogue',
      'transition',
    ])
    expect(body).toContain('THOMAS ^')
    expect(body).toContain('*reeds*')
  })

  it('writes Final Draft paragraphs, dual dialogue paired', async () => {
    const book = await screenplayBook()
    const x = toFdx(book)
    expect(x).toContain(
      '<Paragraph Type="Scene Heading" Number="1"><Text>EXT. RIVER LANDING - DAWN</Text></Paragraph>',
    )
    expect(x).toContain('<Text Style="Italic">reeds</Text>')
    expect(x).toMatch(/<DualDialogue>[\s\S]*ALINE[\s\S]*THOMAS[\s\S]*<\/DualDialogue>/)
    expect(x).toContain('<Paragraph Type="Transition"><Text>CUT TO:</Text></Paragraph>')
  })

  it('writes Word with script styles', async () => {
    const book = await screenplayBook()
    const bytes = await toScriptDocx(book)
    const { unzipSync, strFromU8 } = await import('fflate')
    const files = unzipSync(bytes)
    const styles = strFromU8(files['word/styles.xml']!)
    expect(styles).toContain('Scene Heading')
    expect(styles).toContain('Courier Prime')
    expect(strFromU8(files['word/document.xml']!)).toContain('w:pStyle w:val="Character"')
  })
})
