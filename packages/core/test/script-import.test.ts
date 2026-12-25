import { describe, expect, it } from 'vitest'
import {
  fdxToFountain,
  looksLikeScript,
  planImport,
  readScript,
  scriptFromParagraphs,
  scriptElements,
} from '../src'

const enc = (s: string) => new TextEncoder().encode(s)
const one = (name: string, text: string) => ({
  name,
  files: [name],
  read: async () => enc(text),
})

const FOUNTAIN = `Title: The Ferry
Author: Quentin Cot

# ACT ONE

EXT. RIVER LANDING - DAWN
= Aline sets the price.

Fog.

ALINE
Four sous.

INT. FERRY CABIN - NIGHT

THOMAS
Two.

# ACT TWO

EXT. BRIDGE SITE - DAY

Steel in the fog.
`

describe('script imports', () => {
  it('cuts a Fountain file into acts and scenes, kept as Fountain', async () => {
    const plan = await planImport(one('ferry.fountain', FOUNTAIN))
    expect(plan).toMatchObject({
      kind: 'fountain',
      title: 'The Ferry',
      format: 'screenplay',
      author: 'Quentin Cot',
    })
    expect(plan.manuscript.map((c) => [c.title, c.children.map((s) => s.title)])).toEqual([
      ['Act One', ['River Landing', 'Ferry Cabin']],
      ['Act Two', ['Bridge Site']],
    ])
    const first = plan.manuscript[0]!.children[0]!
    expect(first.meta.synopsis).toBe('Aline sets the price.')
    expect(first.body).toBe('EXT. RIVER LANDING - DAWN\n\nFog.\n\nALINE\nFour sous.\n')
    expect(plan.entries.map((e) => [e.kind, e.name])).toEqual([
      ['character', 'Aline'],
      ['character', 'Thomas'],
    ])
  })

  it('makes a screenplay project whose scenes open as scripts', async () => {
    const { applyImport, MemoryFs, bookOf, sceneFormat } = await import('../src')
    const plan = await planImport(one('ferry.fountain', FOUNTAIN))
    const fs = new MemoryFs({})
    const vault = await applyImport(plan, fs, { scanWorld: true })
    expect(bookOf(vault.project).format).toBe('screenplay')
    const scene = vault.scenes()[0]!
    expect(sceneFormat(scene.meta, bookOf(vault.project))).toBe('screenplay')
    expect(vault.bodyOf(scene.id)).toContain('ALINE\nFour sous.')
  })

  it('reads Final Draft paragraphs, styles and dual dialogue', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<FinalDraft DocumentType="Script" Version="5">
  <Content>
    <Paragraph Type="Scene Heading" Number="3"><Text>INT. FERRY CABIN - NIGHT</Text></Paragraph>
    <Paragraph Type="Action"><Text>The lamp </Text><Text Style="Italic">swings</Text><Text>.</Text></Paragraph>
    <Paragraph>
      <DualDialogue>
        <Paragraph Type="Character"><Text>ALINE</Text></Paragraph>
        <Paragraph Type="Dialogue"><Text>Four.</Text></Paragraph>
        <Paragraph Type="Character"><Text>THOMAS</Text></Paragraph>
        <Paragraph Type="Dialogue"><Text>Two &amp; a half.</Text></Paragraph>
      </DualDialogue>
    </Paragraph>
    <Paragraph Type="Transition"><Text>CUT TO:</Text></Paragraph>
  </Content>
  <TitlePage><Content>
    <Paragraph Alignment="Center"><Text>THE FERRY</Text></Paragraph>
    <Paragraph Alignment="Center"><Text>Written by</Text></Paragraph>
    <Paragraph Alignment="Center"><Text>Quentin Cot</Text></Paragraph>
  </Content></TitlePage>
</FinalDraft>`
    const { title, author, text } = fdxToFountain(xml)
    expect(title).toBe('THE FERRY')
    expect(author).toBe('Quentin Cot')
    expect(text).toBe(
      'INT. FERRY CABIN - NIGHT #3#\n\nThe lamp *swings*.\n\nALINE\nFour.\n\nTHOMAS ^\nTwo & a half.\n\nCUT TO:\n',
    )
    expect(scriptElements(readScript(text)).map((e) => e.role)).toEqual([
      'heading',
      'action',
      'character',
      'dialogue',
      'character',
      'dialogue',
      'transition',
    ])
  })

  it('turns Scrivener’s script mode, one element a paragraph, into Fountain', () => {
    const rtf =
      'INT. FERRY CABIN - NIGHT\n\nThe lamp swings.\n\nALINE\n\n(quietly)\n\nFour sous.\n\nTHOMAS\n\nTwo.'
    expect(looksLikeScript(rtf)).toBe(true)
    expect(looksLikeScript('She left.\n\nHe stayed.\n\nTHE END')).toBe(false)
    expect(scriptFromParagraphs(rtf)).toBe(
      'INT. FERRY CABIN - NIGHT\n\nThe lamp swings.\n\nALINE\n(quietly)\nFour sous.\n\nTHOMAS\nTwo.\n',
    )
  })

  it('does not take a scene of prose for a script because it has lines in capitals', () => {
    // The days of a diary, each over its paragraph.
    const diary =
      'MONDAY\n\nShe woke late and the house was empty.\n\nTUESDAY\n\nRain. She stayed in.\n\nWEDNESDAY\n\nThe ferry came back.'
    expect(looksLikeScript(diary)).toBe(false)
    // A stage play has no scene heading, but its people speak more than once.
    const play = 'ALINE\n\nFour sous.\n\nTHOMAS\n\nTwo.\n\nALINE\n\nThree, and you carry the bags.'
    expect(looksLikeScript(play)).toBe(true)
  })

  it('keeps "FADE IN:" at the top of a Fountain file that has no title page', async () => {
    const text =
      'FADE IN:\n\nINT. WHEELHOUSE - NIGHT\n\nRousse keeps his eyes on the channel.\n\nMARA\nWe are late.\n'
    const plan = await planImport(one('ferry.fountain', text))
    expect(JSON.stringify(plan.manuscript)).toContain('FADE IN')
    // A file that has a title page is read as before.
    const titled = await planImport(one('ferry.fountain', FOUNTAIN))
    expect(titled.title).toBe('The Ferry')
  })
})
