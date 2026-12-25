import { describe, expect, it } from 'vitest'
import {
  applyImport,
  importNotes,
  MemoryFs,
  openingLine,
  parseBody,
  planImport,
  ownTemplates,
  readLinkedNotes,
  rtfToMarkdown,
  World,
  type EntryTemplate,
  type ImportSource,
} from '../src'

const enc = new TextEncoder()

function source(name: string, files: Record<string, string | Uint8Array>): ImportSource {
  return {
    name,
    files: Object.keys(files),
    read: async (p) => {
      const f = files[p]
      if (f === undefined) throw new Error(`missing ${p}`)
      return typeof f === 'string' ? enc.encode(f) : f
    },
  }
}

const rtf = (body: string) =>
  `{\\rtf1\\ansi\\ansicpg1252\\cocoartf2639{\\fonttbl\\f0\\fnil\\fcharset0 Palatino-Roman;}{\\colortbl;\\red255\\green255\\blue255;}\\pard\\tx560\\fi360\\sl264\\slmult1\\pardirnatural\\f0\\fs26 \\cf0 ${body}}`

describe('imported paragraphs that start like Markdown', () => {
  const kinds = (body: string) => parseBody(body, { noteCount: 0, notes: [] }).map((b) => b.t)

  it('stay paragraphs from a text file: dialogue with a dash, a year, a "#", an indent', async () => {
    const txt =
      'Chapter 1\n\n- Tu viens ? demanda-t-elle.\n\n- Non.\n\n1984. The year it began.\n\n# of items: 3\n\n\tAn indented paragraph.\n\n    Another one.\n\n> not a quote\n\n+ not a list\n\n---\n'
    const plan = await planImport(source('roman.txt', { 'roman.txt': txt }))
    const body = plan.manuscript[0]!.children[0]!.body!
    expect(kinds(body)).toEqual(Array.from({ length: 9 }, () => 'p'))
    const text = parseBody(body, { noteCount: 0, notes: [] })
      .map((b) => ('runs' in b ? b.runs.map((r) => r.text).join('') : ''))
      .join('|')
    expect(text).toBe(
      '- Tu viens ? demanda-t-elle.|- Non.|1984. The year it began.|# of items: 3|An indented paragraph.|Another one.|> not a quote|+ not a list|---',
    )
  })

  it('stay paragraphs from RTF, on each line of a paragraph', () => {
    const md = rtfToMarkdown(
      rtf('- Tu viens ?\\line - Non.\\par 1984. The year it began.\\par # of items: 3'),
    ).markdown
    expect(kinds(md)).toEqual(['p', 'p', 'p'])
    expect(md).toContain('1984\\.')
  })

  it('still marks a scene break written with stars or a lone "#"', async () => {
    const plan = await planImport(
      source('a.txt', { 'a.txt': 'One.\n\n* * *\n\nTwo.\n\n#\n\nThree.\n' }),
    )
    expect(plan.manuscript.map((n) => n.body)).toEqual(['One.', 'Two.', 'Three.'])
  })
})

describe('rtf from Scrivener, with marks made in the text', () => {
  it('reads an inline annotation as a comment and an inline footnote as a footnote', () => {
    const md = rtfToMarkdown(
      rtf(
        "The lamps went out.{\\Scrv_annot \\color=\\{\\\\R=0.99\\\\G=0.0\\\\B=0.0\\} \\text=check this, caf\\'e9\\end_Scrv_annot} Nobody came.{\\Scrv_fn=A footnote.\\end_Scrv_fn}",
      ),
    ).markdown
    expect(md).not.toMatch(/annot|Scrv|color/)
    expect(md).toBe(
      'The lamps went out.{>>check this, café<<} Nobody came.[^1]\n\n[^1]: A footnote.',
    )
  })
})

describe('rtf, the rarer parts', () => {
  it('keeps the cells of a table apart, and the paragraph after it', () => {
    const md = rtfToMarkdown(
      rtf(
        'Before.\\par \\trowd\\cellx3000\\cellx6000\\intbl Port\\cell Fare\\cell\\row \\pard After the table.\\par',
      ),
    ).markdown
    expect(md).not.toContain('PortFare')
    expect(md).not.toContain('FareAfter')
    expect(md.split('\n\n').map((p) => p.trim())).toEqual([
      'Before.',
      'Port\tFare',
      'After the table.',
    ])
  })

  it('reads Korean written with two fallback bytes a character', () => {
    const korean = `{\\rtf1\\ansi\\ansicpg949 \\uc2\\u-10916\\'c7\\'d1\\u-20992\\'b1\\'db ok}`
    expect(rtfToMarkdown(korean).markdown).toBe('한글 ok')
    // One fallback byte a character, as before.
    expect(rtfToMarkdown(rtf("Caf\\u233\\'e9 au lait")).markdown).toBe('Café au lait')
  })

  it('reads Japanese that has no Unicode beside its bytes', () => {
    const japanese = `{\\rtf1\\ansi\\ansicpg932 \\'93\\'fa\\'96\\'7b}`
    expect(rtfToMarkdown(japanese).markdown).toBe('日本')
  })
})

describe('rtf', () => {
  it('keeps paragraphs, marks, accents, unicode and footnotes', () => {
    const r = rtfToMarkdown(
      rtf(
        'She walked to the \\i harbour\\i0  and \\b waited\\b0 .\\par Caf\\\'e9 \\u8212\\\'5c done{\\super\\chftn}{\\footnote\\pard\\plain A note.}\\par {\\field{\\*\\fldinst{HYPERLINK "https://example.com"}}{\\fldrslt link}}',
      ),
    )
    expect(r.markdown).toBe(
      'She walked to the *harbour* and **waited**.\n\nCafé — done[^1]\n\n[link](https://example.com)\n\n[^1]: A note.',
    )
  })

  it('keeps Scrivener linked comments as notes in the text, and linked footnotes as footnotes', () => {
    const linked = readLinkedNotes(`<?xml version="1.0" encoding="UTF-8"?>
<Comments Version="1.0">
 <Comment ID="C-1" Footnote="No" Color="1.0 0.98 0.68"><![CDATA[${rtf('Too \\i slow\\i0 ?')}]]></Comment>
 <Comment ID="F-1" Footnote="Yes"><![CDATA[${rtf('See the ferry log.')}]]></Comment>
</Comments>`)
    const r = rtfToMarkdown(
      rtf(
        'The {\\field{\\*\\fldinst{HYPERLINK "scrivcmt://C-1"}}{\\fldrslt lamps went out}}. The {\\field{\\*\\fldinst{HYPERLINK "scrivcmt://F-1"}}{\\fldrslt ferry}} left.',
      ),
      { linked },
    )
    expect(r.markdown).toBe(
      'The {==lamps went out==}{>>Too *slow*?<<}. The ferry[^1] left.\n\n[^1]: See the ferry log.',
    )
    expect(r.comments).toBe(1)
  })

  it('keeps inline comment destinations as notes where they sat', () => {
    const r = rtfToMarkdown(
      rtf(
        'Dawn came{\\*\\atnid E}{\\*\\atnauthor Ed}\\chatn{\\*\\annotation{\\*\\atnref 0}\\pard\\plain Earlier?}.',
      ),
    )
    expect(r.markdown).toBe('Dawn came{>>Earlier?<<}.')
    expect(r.comments).toBe(1)
  })
})

const SCRIVX = `<?xml version="1.0" encoding="UTF-8"?>
<ScrivenerProject Identifier="X" Version="2.0" Creator="SCRMAC-3.3">
<Binder>
 <BinderItem UUID="D" Type="DraftFolder"><Title>Draft</Title>
  <Children>
   <BinderItem UUID="C1" Type="Folder"><Title>Arrival</Title>
    <Children>
     <BinderItem UUID="S1" Type="Text"><Title>The Harbour</Title>
      <MetaData><LabelID>1</LabelID><StatusID>2</StatusID><IncludeInCompile>Yes</IncludeInCompile>
       <CustomMetaData><MetaDataItem><FieldID>pov</FieldID><Value>Mara</Value></MetaDataItem><MetaDataItem><FieldID>goal</FieldID><Value>Find the ferry</Value></MetaDataItem><MetaDataItem><FieldID>climax</FieldID><Value>Yes</Value></MetaDataItem><MetaDataItem><FieldID>mood</FieldID><Value>m2</Value></MetaDataItem><MetaDataItem><FieldID>status2</FieldID><Value>Odd</Value></MetaDataItem></CustomMetaData>
      </MetaData>
      <Keywords><KeywordID>0</KeywordID></Keywords>
     </BinderItem>
     <BinderItem UUID="S2" Type="Text"><Title>Cut scene</Title>
      <MetaData><IncludeInCompile>No</IncludeInCompile></MetaData>
     </BinderItem>
    </Children>
   </BinderItem>
   <BinderItem UUID="C2" Type="Folder"><Title>The Storm</Title>
    <Children><BinderItem UUID="S3" Type="Text"><Title>Night</Title></BinderItem></Children>
   </BinderItem>
  </Children>
 </BinderItem>
 <BinderItem UUID="R" Type="ResearchFolder"><Title>Research</Title>
  <Children><BinderItem UUID="P1" Type="PDF"><Title>Tide tables</Title></BinderItem></Children>
 </BinderItem>
 <BinderItem UUID="CH" Type="Folder"><Title>Characters</Title>
  <Children><BinderItem UUID="M" Type="Text"><Title>Mara Vey</Title></BinderItem></Children>
 </BinderItem>
 <BinderItem UUID="TS" Type="Folder"><Title>Template Sheets</Title>
  <Children>
   <BinderItem UUID="TC" Type="Text"><Title>Character Sketch</Title></BinderItem>
   <BinderItem UUID="TL" Type="Text"><Title>Letter</Title></BinderItem>
  </Children>
 </BinderItem>
 <BinderItem UUID="T" Type="TrashFolder"><Title>Trash</Title>
  <Children><BinderItem UUID="OLD" Type="Text"><Title>Old opening</Title></BinderItem></Children>
 </BinderItem>
</Binder>
<LabelSettings><Title>Label</Title><Labels><Label ID="-1">No Label</Label><Label ID="1" Color="0.1 0.2 0.3">Main plot</Label></Labels></LabelSettings>
<StatusSettings><Title>Status</Title><StatusItems><Status ID="-1">No Status</Status><Status ID="2">First Draft</Status></StatusItems></StatusSettings>
<Keywords><Keyword ID="0"><Title>storm</Title><Color>0 0 0</Color></Keyword></Keywords>
<CustomMetaDataSettings><MetaDataField Type="Text" ID="pov"><Title>POV</Title></MetaDataField><MetaDataField Type="Text" ID="goal"><Title>Goal</Title></MetaDataField><MetaDataField Type="Checkbox" ID="climax"><Title>Climax</Title></MetaDataField><MetaDataField Type="List" ID="mood"><Title>Mood</Title><ListOptions><Option ID="m1">Calm</Option><Option ID="m2">Dread</Option></ListOptions></MetaDataField><MetaDataField Type="Text" ID="status2"><Title>Status</Title></MetaDataField></CustomMetaDataSettings>
</ScrivenerProject>`

function scriv() {
  const d = 'Salt.scriv/Files/Data'
  return source('Salt.scriv', {
    'Salt.scriv/Salt.scrivx': SCRIVX,
    [`${d}/S1/content.rtf`]: rtf('Mara reached the \\i harbour\\i0 .\\par The ferry was gone.'),
    [`${d}/S1/synopsis.txt`]: 'Mara arrives as the storm breaks.',
    [`${d}/S1/notes.rtf`]: rtf('Check the tide tables.'),
    [`${d}/S2/content.rtf`]: rtf('Left out.'),
    [`${d}/S3/content.rtf`]: rtf('The lamps went out.'),
    [`${d}/P1/content.pdf`]: new Uint8Array([37, 80, 68, 70]),
    [`${d}/M/content.rtf`]: rtf('Keeper of the light.'),
    [`${d}/TC/content.rtf`]: rtf(
      'Role in story:\\par Physical description: eyes, height\\par What does this character want?',
    ),
    [`${d}/TL/content.rtf`]: rtf('Who is writing?\\par To whom?'),
    'Salt.scriv/Snapshots/S1.snapshots/index.xml':
      '<?xml version="1.0"?><SnapshotIndexes><Snapshot Date="2024-05-01 10:00:00 +0000"><Title>First pass</Title><Filename>2024-05-01-10-00-00-0000.rtf</Filename></Snapshot></SnapshotIndexes>',
    'Salt.scriv/Snapshots/S1.snapshots/2024-05-01-10-00-00-0000.rtf': rtf('Mara came to the port.'),
    'Salt.scriv/Settings/Compile Formats/Paperback.scrformat': '',
  })
}

describe('scrivener import', () => {
  it('keeps linked comments from content.comments as notes, and says so in the report', async () => {
    const base = scriv()
    const d = 'Salt.scriv/Files/Data'
    const extra: Record<string, string> = {
      [`${d}/S3/content.rtf`]: rtf(
        'The {\\field{\\*\\fldinst{HYPERLINK "scrivcmt://K1"}}{\\fldrslt lamps}} went out.',
      ),
      [`${d}/S3/content.comments`]: `<?xml version="1.0" encoding="UTF-8"?><Comments Version="1.0"><Comment ID="K1" Footnote="No"><![CDATA[${rtf('Which lamps?')}]]></Comment></Comments>`,
    }
    const plan = await planImport({
      ...base,
      files: [...new Set([...base.files, ...Object.keys(extra)])],
      read: async (p) => (p in extra ? enc.encode(extra[p]) : base.read(p)),
    })
    expect(plan.manuscript[1]!.children[0]!.body).toBe(
      'The {==lamps==}{>>Which lamps?<<} went out.',
    )
    expect(plan.report).toContainEqual({ key: 'comments', count: 1 })
    // The scene has no synopsis: its card on the Board shows its opening line, as it reads.
    const vault = await applyImport(plan, new MemoryFs())
    const night = vault.scenes().find((s) => s.title === 'Night')!
    expect(night.meta.synopsis ?? '').toBe('')
    expect(openingLine(vault.bodyOf(night.id))).toBe('The lamps went out.')
  })

  it('makes World entries of the Characters and Places folders, or notes, never both', async () => {
    const d = 'W.scriv/Files/Data'
    const item = (id: string, title: string, children = '') =>
      `<BinderItem UUID="${id}" Type="Text"><Title>${title}</Title>${
        children && `<Children>${children}</Children>`
      }</BinderItem>`
    const folder = (id: string, title: string, children: string) =>
      `<BinderItem UUID="${id}" Type="Folder"><Title>${title}</Title><Children>${children}</Children></BinderItem>`
    const src = source('W.scriv', {
      'W.scriv/W.scrivx': `<?xml version="1.0" encoding="UTF-8"?><ScrivenerProject><Binder>
        <BinderItem UUID="D" Type="DraftFolder"><Title>Draft</Title><Children>${item('S', 'Opening')}</Children></BinderItem>
        ${folder('CH', 'Characters', item('M', 'Mara', item('ML', 'Mara’s letter')) + folder('CF', 'Crew', item('RO', 'Rousse')))}
        ${folder('PL', 'Places', item('H', 'The harbour town'))}
        ${folder('ID', 'Ideas', item('I', 'A second storm'))}
      </Binder></ScrivenerProject>`,
      [`${d}/S/content.rtf`]: rtf('The ferry was gone.'),
      [`${d}/M/content.rtf`]: rtf('Thirty-four.'),
      [`${d}/M/synopsis.txt`]: 'Left the city with one suitcase.',
      [`${d}/ML/content.rtf`]: rtf('Unopened.'),
      [`${d}/RO/content.rtf`]: rtf('Runs the ferry office.'),
      [`${d}/H/content.rtf`]: rtf('Seven boats, one bar.'),
      [`${d}/I/content.rtf`]: rtf('What if it comes back?'),
    })
    const plan = await planImport(src)
    expect(plan.entries.map((e) => [e.kind, e.name])).toEqual([
      ['character', 'Mara'],
      ['character', 'Rousse'],
      ['place', 'The harbour town'],
    ])
    const tree = (ns: { title: string; children: unknown[] }[]): unknown[] =>
      ns.map((n) => [n.title, ...tree(n.children as { title: string; children: unknown[] }[])])

    // Asked for World entries: each sheet is an entry and not a note. What is no entry stays in
    // Notes: a document under a sheet, in a folder of the sheet's name, and the other folders.
    expect(tree(importNotes(plan, { scanWorld: true }))).toEqual([
      ['Characters', ['Mara', ['Mara’s letter']]],
      ['Ideas', ['A second storm']],
    ])
    const fs = new MemoryFs()
    const vault = await applyImport(plan, fs, { scanWorld: true })
    expect(tree(vault.notes.children)).toEqual([
      ['Characters', ['Mara', ['Mara’s letter']]],
      ['Ideas', ['A second storm']],
    ])
    expect(vault.documents().map((n) => n.title)).toEqual([
      'Opening',
      'Mara’s letter',
      'A second storm',
    ])
    const world = await World.open(fs, 'World')
    expect(world.list().map((e) => [e.kind, e.name])).toEqual([
      ['character', 'Mara'],
      ['character', 'Rousse'],
      ['place', 'The harbour town'],
    ])
    expect(world.find('Mara')).toMatchObject({
      data: { description: 'Left the city with one suitcase.' },
    })
    expect(world.find('Mara')!.body.trim()).toBe('Thirty-four.')

    // Not asked for: no entry is made, and every sheet stays a note where it was.
    expect(importNotes(plan, {})).toBe(plan.notes)
    const plainFs = new MemoryFs()
    const plain = await applyImport(plan, plainFs)
    expect(tree(plain.notes.children)).toEqual([
      ['Characters', ['Mara'], ['Mara', ['Mara’s letter']], ['Crew', ['Rousse']]],
      ['Places', ['The harbour town']],
      ['Ideas', ['A second storm']],
    ])
    expect((await World.open(plainFs, 'World')).list()).toEqual([])
  })

  it('keeps binder order, synopses, labels, status, keywords, compile flags and snapshots', async () => {
    const plan = await planImport(scriv())
    expect(plan.kind).toBe('scrivener')
    expect(plan.title).toBe('Salt')
    expect(plan.manuscript.map((c) => [c.title, c.children.map((s) => s.title)])).toEqual([
      ['Arrival', ['The Harbour', 'Cut scene']],
      ['The Storm', ['Night']],
    ])
    expect(plan.labels).toEqual(['Main plot'])
    expect(plan.statuses).toEqual(['First Draft'])
    expect(plan.report.map((r) => r.key).sort()).toEqual(['compileFormats', 'templates', 'trash'])
    expect(plan.report.find((r) => r.key === 'templates')?.items).toEqual([
      'Character Sketch',
      'Letter',
    ])

    const fs = new MemoryFs()
    const vault = await applyImport(plan, fs, {
      statusMap: { 'First Draft': 'First draft' },
      scanWorld: true,
    })
    const scenes = vault.scenes()
    expect(scenes.map((s) => s.title)).toEqual(['The Harbour', 'Cut scene', 'Night'])
    const harbour = scenes[0]!
    expect(harbour.meta).toMatchObject({
      synopsis: 'Mara arrives as the storm breaks.',
      label: 'Main plot',
      status: 'First draft',
      keywords: ['storm'],
      pov: '[[Mara]]',
      // Custom metadata comes over as the project's own fields, typed, never over Shiro's keys.
      goal: 'Find the ferry',
      climax: true,
      mood: 'Dread',
      status_2: 'Odd',
    })
    expect(vault.project.keywords).toEqual([{ name: 'storm', color: 'vermilion' }])
    // A new project has no labels of its own: only the source's come in, once.
    expect(vault.project.labels).toEqual([{ name: 'Main plot', color: 'vermilion' }])
    expect(vault.project.fields).toEqual([
      { key: 'goal', name: 'Goal', type: 'text' },
      { key: 'climax', name: 'Climax', type: 'checkbox' },
      { key: 'mood', name: 'Mood', type: 'list', options: ['Calm', 'Dread'] },
      { key: 'status_2', name: 'Status', type: 'text' },
    ])
    expect(vault.bodyOf(harbour.id)).toBe(
      'Mara reached the *harbour*.\n\nThe ferry was gone.\n\n%%Check the tide tables.%%\n',
    )
    expect(scenes[1]!.meta.compile).toBe(false)
    const snaps = await vault.listSnapshots(harbour.id)
    expect(snaps).toHaveLength(1)
    expect(snaps[0]!.name).toBe('First pass')
    expect(await vault.readSnapshot(snaps[0]!)).toBe('Mara came to the port.')
    expect(await fs.exists('Research/Tide tables.pdf')).toBe(true)
    // The character sheet becomes a World entry, and is not kept as a note too.
    expect(vault.notes.children.map((c) => c.title)).toEqual(['Research'])
    expect(vault.documents().map((n) => n.title)).not.toContain('Mara Vey')
    const world = await World.open(fs, 'World')
    expect(world.find('Mara Vey')?.body.trim()).toBe('Keeper of the light.')
    // Template sheets come over as templates, not as notes.
    const own = await ownTemplates(fs, 'en')
    expect(own.map((x) => `${x.kind}:${x.id}`).sort()).toEqual([
      'entry:character-sketch',
      'scene:letter',
    ])
    const sketch = own.find((x) => x.kind === 'entry') as EntryTemplate
    expect(sketch.entryKind).toBe('character')
    expect(sketch.fields).toEqual([
      { key: 'role_in_story', prompt: '' },
      { key: 'physical_description', prompt: 'eyes, height' },
    ])
    expect(sketch.body).toBe('> What does this character want?')
    expect(vault.notes.children.map((c) => c.title)).not.toContain('Template Sheets')
    // Imported text does not count as words written today.
    expect((await vault.wordsOn()).gross).toBe(0)
  })
})

describe('scrivener import: files and older projects', () => {
  const scrivx = (items: string) =>
    `<?xml version="1.0" encoding="UTF-8"?><ScrivenerProject><Binder>${items}</Binder></ScrivenerProject>`

  it('makes each template sheet the template of its kind, and keeps the folders’ default sheets', async () => {
    const d = 'K.scriv/Files/Data'
    const plan = await planImport(
      source('K.scriv', {
        'K.scriv/K.scrivx':
          scrivx(`<BinderItem UUID="D" Type="DraftFolder"><Title>Draft</Title><Children>
        <BinderItem UUID="C" Type="Folder"><Title>One</Title>
         <MetaData><DefaultSubdocumentTemplate>V</DefaultSubdocumentTemplate></MetaData>
         <Children><BinderItem UUID="S" Type="Text"><Title>Opening</Title></BinderItem></Children>
        </BinderItem></Children></BinderItem>
        <BinderItem UUID="R" Type="ResearchFolder"><Title>Research</Title>
         <MetaData><DefaultSubdocumentTemplate>I</DefaultSubdocumentTemplate></MetaData>
        </BinderItem>
        <BinderItem UUID="T" Type="Folder"><Title>Template Sheets</Title><Children>
         <BinderItem UUID="CH" Type="Text"><Title>Character Sketch</Title></BinderItem>
         <BinderItem UUID="N" Type="Text"><Title>Research notes</Title></BinderItem>
         <BinderItem UUID="V" Type="Text"><Title>Vignette</Title></BinderItem>
         <BinderItem UUID="I" Type="Text"><Title>Interview</Title></BinderItem>
        </Children></BinderItem>`),
        [`${d}/CH/content.rtf`]: rtf('\\b Wound\\b0 \\par Who let them down?'),
        [`${d}/N/content.rtf`]: rtf('Where did it come from? <$surname>'),
        [`${d}/V/content.rtf`]: rtf('By <$author>: what is seen first?'),
        [`${d}/I/content.rtf`]: rtf('Who asks, and who answers?'),
      }),
    )
    const fs = new MemoryFs()
    const vault = await applyImport(plan, fs)
    const own = await ownTemplates(fs, 'en')
    // A note sheet is a note template, as is one a Research folder uses; one the Draft uses a scene's.
    expect(own.map((x) => `${x.kind}:${x.id}`).sort()).toEqual([
      'entry:character-sketch',
      'note:interview',
      'note:research-notes',
      'scene:vignette',
    ])
    expect((own.find((x) => x.kind === 'entry') as EntryTemplate).fields).toEqual([
      { key: 'wound', prompt: 'Who let them down?' },
    ])
    expect(own.find((x) => x.id === 'vignette')).toMatchObject({
      body: '> By {{author}}: what is seen first?',
    })
    expect(vault.manuscript.children[0]!.meta.template).toBe('vignette')
    expect(plan.report).toContainEqual({ key: 'templateTags', count: 1, items: ['<$surname>'] })
  })

  it('keeps two research files that have the same title', async () => {
    const d = 'P.scriv/Files/Data'
    const plan = await planImport(
      source('P.scriv', {
        'P.scriv/P.scrivx':
          scrivx(`<BinderItem UUID="D" Type="DraftFolder"><Title>Draft</Title></BinderItem>
        <BinderItem UUID="R" Type="ResearchFolder"><Title>Research</Title><Children>
        <BinderItem UUID="A" Type="PDF"><Title>Map</Title></BinderItem>
        <BinderItem UUID="B" Type="PDF"><Title>Map</Title></BinderItem>
        <BinderItem UUID="C" Type="PDF"><Title>map</Title></BinderItem></Children></BinderItem>`),
        [`${d}/A/content.pdf`]: new Uint8Array([37, 80, 68, 70, 1]),
        [`${d}/B/content.pdf`]: new Uint8Array([37, 80, 68, 70, 2]),
        [`${d}/C/content.pdf`]: new Uint8Array([37, 80, 68, 70, 3]),
      }),
    )
    const fs = new MemoryFs()
    await applyImport(plan, fs)
    const names = (await fs.list('Research')).map((e) => e.name).sort()
    expect(names).toEqual(['Map 2.pdf', 'Map.pdf', 'map 3.pdf'])
    expect([...(await fs.readBytes('Research/Map 2.pdf'))].at(-1)).toBe(2)
  })

  it('reads the text of a Scrivener 2 project, kept under each document’s number', async () => {
    const plan = await planImport(
      source('Old.scriv', {
        'Old.scriv/Old.scrivx': scrivx(
          `<BinderItem ID="0" Type="DraftFolder"><Title>Draft</Title><Children><BinderItem ID="3" Type="Text"><Title>Opening</Title></BinderItem></Children></BinderItem>`,
        ),
        'Old.scriv/Files/Docs/3.rtf': rtf('Mara reached the harbour.'),
        'Old.scriv/Files/Docs/3_synopsis.txt': 'She arrives.',
        'Old.scriv/Files/Docs/3_notes.rtf': rtf('Check the tide tables.'),
      }),
    )
    const opening = plan.manuscript[0]!
    expect(opening.body).toContain('Mara reached the harbour.')
    expect(opening.body).toContain('Check the tide tables.')
    expect(opening.meta.synopsis).toBe('She arrives.')
    expect(plan.report.some((r) => r.key === 'unreadable')).toBe(false)
  })

  it('says so when no document’s text is found, instead of importing a book of empty scenes', async () => {
    const plan = await planImport(
      source('Odd.scriv', {
        'Odd.scriv/Odd.scrivx': scrivx(
          `<BinderItem ID="0" Type="DraftFolder"><Title>Draft</Title><Children><BinderItem ID="3" Type="Text"><Title>Opening</Title></BinderItem><BinderItem ID="4" Type="Text"><Title>Storm</Title></BinderItem></Children></BinderItem>`,
        ),
        'Odd.scriv/Elsewhere/3.rtf': rtf('Mara reached the harbour.'),
      }),
    )
    expect(plan.report).toContainEqual({
      key: 'unreadable',
      count: 2,
      items: ['Opening', 'Storm'],
    })
  })
})

describe('word import', () => {
  it('splits on headings and keeps marks, footnotes, comments and tracked changes', async () => {
    const d = await import('docx')
    const doc = new d.Document({
      title: 'Salt and Silence',
      comments: {
        children: [
          { id: 0, author: 'Ed', date: new Date(0), children: [new d.Paragraph('Too slow?')] },
        ],
      },
      footnotes: { 1: { children: [new d.Paragraph('A footnote.')] } },
      sections: [
        {
          children: [
            new d.Paragraph({ text: 'Chapter One', heading: d.HeadingLevel.HEADING_1 }),
            new d.Paragraph({
              children: [
                new d.TextRun('Mara reached the '),
                new d.TextRun({ text: 'harbour', italics: true }),
                new d.TextRun('.'),
                new d.FootnoteReferenceRun(1),
              ],
            }),
            new d.Paragraph({
              children: [
                new d.CommentRangeStart(0),
                new d.TextRun('The lamps went out.'),
                new d.CommentRangeEnd(0),
                new d.TextRun({ children: [new d.CommentReference(0)] }),
                new d.InsertedTextRun({
                  text: ' Nobody came.',
                  id: 1,
                  author: 'Ed',
                  date: '2024-01-01T00:00:00Z',
                }),
                new d.DeletedTextRun({
                  text: ' Gone.',
                  id: 2,
                  author: 'Ed',
                  date: '2024-01-01T00:00:00Z',
                }),
              ],
            }),
            new d.Paragraph('***'),
            new d.Paragraph('At dawn.'),
            new d.Paragraph({ text: 'Chapter Two', heading: d.HeadingLevel.HEADING_1 }),
            new d.Paragraph('They sailed.'),
          ],
        },
      ],
    })
    const bytes = await d.Packer.pack(doc, 'uint8array')
    const plan = await planImport(source('Salt.docx', { 'Salt.docx': bytes }))
    expect(plan.kind).toBe('docx')
    expect(plan.title).toBe('Salt and Silence')
    expect(plan.manuscript.map((c) => [c.title, c.children.length])).toEqual([
      ['Chapter One', 2],
      ['Chapter Two', 1],
    ])
    const first = plan.manuscript[0]!.children[0]!.body!
    expect(first).toContain('Mara reached the *harbour*.[^1]')
    expect(first).toContain('{==The lamps went out.==}{>>Too slow?<<}')
    expect(first).toContain('{++ Nobody came.++}')
    expect(first).toContain('{-- Gone.--}')
    expect(first).toContain('[^1]: A footnote.')
    expect(plan.manuscript[0]!.children[1]!.body).toBe('At dawn.')
  })

  it('keeps tables as pipe tables, merged cells spread over their columns', async () => {
    const d = await import('docx')
    const cell = (text: string, columnSpan?: number) =>
      new d.TableCell({ children: [new d.Paragraph(text)], ...(columnSpan ? { columnSpan } : {}) })
    const doc = new d.Document({
      sections: [
        {
          children: [
            new d.Paragraph('Fares.'),
            new d.Table({
              rows: [
                new d.TableRow({ children: [cell('Port'), cell('Fare')] }),
                new d.TableRow({ children: [cell('Saint-Mer | east'), cell('£6')] }),
              ],
            }),
            new d.Table({
              rows: [
                new d.TableRow({ children: [cell('Both', 2)] }),
                new d.TableRow({ children: [cell('a'), cell('b')] }),
              ],
            }),
          ],
        },
      ],
    })
    const plan = await planImport(
      source('Fares.docx', { 'Fares.docx': await d.Packer.pack(doc, 'uint8array') }),
    )
    expect(plan.manuscript[0]!.body).toBe(
      'Fares.\n\n| Port | Fare |\n| --- | --- |\n| Saint-Mer \\| east | £6 |\n\n| Both |  |\n| --- | --- |\n| a | b |',
    )
    expect(plan.report).toContainEqual({ key: 'complexLayout', count: 1 })
  })
})

describe('markdown and text import', () => {
  it('reads folders as binder folders and keeps front matter', async () => {
    const plan = await planImport(
      source('Book', {
        'Book/01 Arrival/01 Harbour.md': '---\nstatus: Revised\n---\n\nMara reached the harbour.',
        'Book/01 Arrival/02 Night.md': 'The lamps went out.',
        'Book/02 Storm/01 Sea.md': 'They sailed.',
      }),
    )
    expect(plan.title).toBe('Book')
    expect(
      plan.manuscript.map((c) => [c.title, c.children.map((s) => [s.title, s.meta.status])]),
    ).toEqual([
      [
        'Arrival',
        [
          ['Harbour', 'Revised'],
          ['Night', undefined],
        ],
      ],
      ['Storm', [['Sea', undefined]]],
    ])
  })

  it('splits a single Markdown file on its headings: a whole book in one file', async () => {
    const plan = await planImport(
      source('Tides.md', {
        'Tides.md':
          '# Tides\n\n## The Harbour\n\n### Arrival\n\nMara reached the harbour.\n\n### Night\n\nThe lamps went out.\n\n## The Storm\n\n### At sea\n\nThey sailed.',
      }),
    )
    expect(plan.title).toBe('Tides')
    expect(
      plan.manuscript.map((a) => [
        a.title,
        a.children.map((c) => [c.title, c.children.map((x) => [x.kind, x.title, x.body])]),
      ]),
    ).toEqual([
      [
        'Tides',
        [
          [
            'The Harbour',
            [
              ['scene', 'Arrival', 'Mara reached the harbour.'],
              ['scene', 'Night', 'The lamps went out.'],
            ],
          ],
          ['The Storm', [['scene', 'At sea', 'They sailed.']]],
        ],
      ],
    ])
    // One heading level: its headings are chapters, and scene break lines split the scenes.
    const flat = await planImport(
      source('Salt.md', { 'Salt.md': '## One\n\nFirst.\n\n* * *\n\nSecond.\n\n## Two\n\nThird.' }),
    )
    expect(flat.manuscript.map((c) => [c.title, c.children.map((x) => x.body)])).toEqual([
      ['One', ['First.', 'Second.']],
      ['Two', ['Third.']],
    ])
    // Without headings a file is one scene, as before.
    const plain = await planImport(source('Note.md', { 'Note.md': 'Just a page.' }))
    expect(plain.manuscript.map((x) => [x.kind, x.title])).toEqual([['scene', 'Note']])
  })

  it('names a script after its file, without the extension', async () => {
    const enc = (t: string) => new TextEncoder().encode(t)
    const fdx =
      '<?xml version="1.0"?><FinalDraft DocumentType="Script"><Content><Paragraph Type="Scene Heading"><Text>INT. PIER - NIGHT</Text></Paragraph><Paragraph Type="Action"><Text>Mara waits.</Text></Paragraph></Content></FinalDraft>'
    expect((await planImport(source('Pier.fdx', { 'Pier.fdx': enc(fdx) }))).title).toBe('Pier')
    const fountain = 'INT. PIER - NIGHT\n\nMara waits.\n'
    expect(
      (await planImport(source('Pier.fountain', { 'Pier.fountain': enc(fountain) }))).title,
    ).toBe('Pier')
  })

  it('splits plain text on chapters and scene markers, and guesses French', async () => {
    const plan = await planImport(
      source('roman.txt', {
        'roman.txt':
          'Chapitre 1\n\nElle est arrivée au port et la pluie tombait.\n\n***\n\nLe ferry était parti.\n\nChapitre 2\n\nIls sont partis.',
      }),
    )
    expect(plan.language).toBe('fr')
    expect(plan.manuscript.map((c) => [c.title, c.children.length])).toEqual([
      ['Chapitre 1', 2],
      ['Chapitre 2', 1],
    ])
  })
})

describe('novelcrafter import', () => {
  const novel = [
    '# Act One',
    '',
    '## The Harbour',
    '',
    '### Arrival',
    '',
    'Mara reached the harbour.',
    '',
    '### Night',
    '',
    'The lamps went out.',
    '',
    '## The Storm',
    '',
    '### At sea',
    '',
    'They sailed.',
  ].join('\n')
  const files = {
    'Tides/novel.md': novel,
    'Tides/codex/characters/Mara.md':
      '---\ntype: character\naliases: [Mara Vey, the girl]\n---\n\nA ferry pilot’s daughter.',
    'Tides/codex/locations/Port Lune.md': '---\nname: Port Lune\n---\n\nThe harbour town.',
  }

  it('reads acts, chapters and scenes, and the codex as World entries with aliases', async () => {
    const plan = await planImport(source('Tides', files))
    expect(plan.kind).toBe('novelcrafter')
    expect(
      plan.manuscript.map((a) => [
        a.title,
        a.children.map((c) => [c.title, c.children.map((s) => [s.kind, s.title, s.body])]),
      ]),
    ).toEqual([
      [
        'Act One',
        [
          [
            'The Harbour',
            [
              ['scene', 'Arrival', 'Mara reached the harbour.'],
              ['scene', 'Night', 'The lamps went out.'],
            ],
          ],
          ['The Storm', [['scene', 'At sea', 'They sailed.']]],
        ],
      ],
    ])
    expect(plan.entries).toEqual([
      {
        kind: 'character',
        name: 'Mara',
        body: 'A ferry pilot’s daughter.',
        data: { aliases: ['Mara Vey', 'the girl'] },
      },
      { kind: 'place', name: 'Port Lune', body: 'The harbour town.', data: {} },
    ])
    const fs = new MemoryFs()
    await applyImport(plan, fs, { scanWorld: true })
    const world = await World.open(fs, 'World')
    expect(world.find('the girl')?.name).toBe('Mara')
  })

  it('makes the book what the writer says it is: its genre, its shape and their extensions', async () => {
    const plan = await planImport(source('Tides.md', { 'Tides.md': '## One\n\nFirst.' }))
    const fs = new MemoryFs()
    const romance = await applyImport(plan, fs, {
      book: { fiction: true, genre: 'romance', shape: 'book' },
    })
    expect(romance.project).toMatchObject({ genre: 'romance', fiction: true, shape: 'book' })
    expect(romance.project.extensions).toEqual(['people', 'places', 'timeline'])
    // Essays: non-fiction whose chapters stand alone, with Research rather than World.
    const essays = await applyImport(plan, new MemoryFs(), {
      book: { fiction: false, genre: 'essays', shape: 'collection' },
    })
    expect(essays.project).toMatchObject({ genre: 'essays', fiction: false, shape: 'collection' })
    expect(essays.project.extensions).toEqual(expect.arrayContaining(['sources', 'ideas']))
  })

  it('opens the export as a .zip, and splits chapters on scene breaks', async () => {
    const { zipSync, strToU8 } = await import('fflate')
    const zip = zipSync({
      'novel.md': strToU8('## One\n\nFirst.\n\n* * *\n\nSecond.\n\n## Two\n\nThird.'),
      'codex/other/The Pact.md': strToU8('An old promise.'),
    })
    const plan = await planImport(source('Tides.zip', { 'Tides.zip': zip }))
    expect(plan.kind).toBe('novelcrafter')
    expect(plan.title).toBe('Tides')
    expect(plan.manuscript.map((c) => [c.title, c.children.map((s) => s.body)])).toEqual([
      ['One', ['First.', 'Second.']],
      ['Two', ['Third.']],
    ])
    expect(plan.entries[0]).toMatchObject({ kind: 'lore', name: 'The Pact' })
  })
})

describe('plain text import of a whole novel', () => {
  const enc = (s: string) => new TextEncoder().encode(s)
  it('keeps UTF-8 accents when the file also holds a replacement character', async () => {
    const plan = await planImport(
      source('Book.txt', { 'Book.txt': enc('Éloïse a dit « oui » �.\n') }),
    )
    expect(plan.manuscript[0]!.body).toBe('Éloïse a dit « oui » �.')
  })

  it('reads Windows-1252 text that is not UTF-8', async () => {
    const plan = await planImport(
      source('Old.txt', { 'Old.txt': new Uint8Array([0x63, 0x61, 0x66, 0xe9]) }),
    )
    expect(plan.manuscript[0]!.body).toBe('café')
  })

  it('keeps a wrapped line that starts with "Chapter" inside its paragraph', async () => {
    const text = [
      'CHAPTER I',
      '',
      'He opened the book at the first',
      'chapter and read it out loud to the',
      'room, which listened.',
      '',
      'CHAPTER II',
      '',
      'The next morning.',
    ].join('\n')
    const plan = await planImport(source('Book.txt', { 'Book.txt': enc(text) }))
    expect(plan.manuscript.map((c) => c.title)).toEqual(['CHAPTER I', 'CHAPTER II'])
    expect(plan.manuscript[0]!.children[0]!.body).toContain('chapter and read it out loud')
  })

  it('imports War and Peace sized text into chapters, every word kept', async () => {
    const para = 'Well, Prince, so Genoa and Lucca are now just family estates of the Buonapartes.'
    const chapters = Array.from(
      { length: 365 },
      (_, i) => `CHAPTER ${i + 1}\n\n${Array.from({ length: 40 }, () => para).join('\n\n')}`,
    )
    const text = chapters.join('\n\n')
    const t0 = performance.now()
    const plan = await planImport(source('War and Peace.txt', { 'War and Peace.txt': enc(text) }))
    expect(performance.now() - t0).toBeLessThan(5000)
    expect(plan.manuscript).toHaveLength(365)
    const words = plan.manuscript
      .flatMap((c) => c.children)
      .reduce((n, s) => n + (s.body ?? '').split(/\s+/).filter(Boolean).length, 0)
    expect(words).toBe(365 * 40 * para.split(' ').length)
  })
})
