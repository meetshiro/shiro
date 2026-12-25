import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { strToU8, zipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import {
  parseBookTemplate,
  parseFile,
  readAppTemplate,
  type AppTemplateRead,
  type EntryTemplate,
  type TextTemplate,
} from '../src'

// Templates from other apps (docs/templates/README.md, “Templates from other apps”), each read from
// a fixture small enough to read in test/fixtures/apps/. The Scrivener project is a folder there,
// zipped here as Scrivener for macOS zips a project template.

const FIXTURES = fileURLToPath(new URL('./fixtures/apps/', import.meta.url))
const LIMITS = { maxBytes: 5_000_000, maxFiles: 500 }
const fixture = (name: string) => new Uint8Array(readFileSync(join(FIXTURES, name)))

/** A fixture folder as a zip, its files under the folder's name. */
function zipFolder(dir: string, extra: Record<string, Uint8Array> = {}): Uint8Array {
  const files: Record<string, Uint8Array> = {}
  const walk = (at: string, rel: string) => {
    for (const name of readdirSync(at)) {
      const p = join(at, name)
      if (statSync(p).isDirectory()) walk(p, `${rel}${name}/`)
      else files[`${rel}${name}`] = new Uint8Array(readFileSync(p))
    }
  }
  walk(join(FIXTURES, dir), `${dir}/`)
  return zipSync({ ...files, ...extra })
}

function ok(r: AppTemplateRead | null) {
  if (!r?.ok) throw new Error(`not read: ${JSON.stringify(r)}`)
  return r
}

/**
 * A .scrivtemplate as Scrivener saves one: an XML `<ScrivenerTemplate>` with the project's zip in
 * `<ProjectZipData>`, Base64 (docs/templates/README.md, “Templates from other apps”). Title and
 * description are XML text.
 */
function scrivtemplate(zip: Uint8Array, title = 'Mystery', description = ''): Uint8Array {
  let bin = ''
  for (const b of zip) bin += String.fromCharCode(b)
  return strToU8(
    `<?xml version="1.0" encoding="UTF-8"?>\n<ScrivenerTemplate Version="1.0">\n` +
      `    <Title>${title}</Title>\n` +
      (description ? `    <Description>${description}</Description>\n` : '') +
      `    <Category>Fiction</Category>\n    <ImageName>TemplateBlank</ImageName>\n` +
      `    <ProjectZipData Type="Base64">${btoa(bin)}</ProjectZipData>\n</ScrivenerTemplate>\n`,
  )
}

/** Every text of a template's files, to check none of the writer's text is in it. */
const allText = (files: Record<string, string>) => Object.values(files).join('\n')

describe('a Scrivener project template (.scrivtemplate)', () => {
  const read = async () =>
    ok(
      await readAppTemplate(
        'Mystery.scrivtemplate',
        scrivtemplate(zipFolder('Mystery.scriv')),
        LIMITS,
      ),
    )

  it('becomes a book template that parses with no problems, its binder titles and no text', async () => {
    const r = await read()
    expect(r.id).toBe('mystery')
    const p = parseBookTemplate(r.files, r.id!, 'en')
    expect(p.problems).toEqual([])
    const t = p.template!
    expect(t.name).toBe('Mystery')
    expect(t.binder!.folders.map((f) => [f.title, f.scenes.map((s) => s.title)])).toEqual([
      ['The body', ['Found at dawn', 'First questions']],
      ['The reveal', ['Everyone in the library']],
    ])
    expect(t.binder!.notes.map((n) => n.title)).toEqual(['The crime as it happened'])
    // Not one document's text, nor a scene's custom metadata value.
    const text = allText(r.files)
    for (const s of ['jetty', 'harbourmaster', 'kitchen', 'four', 'The mayor'])
      expect(text).not.toContain(s)
    expect(r.report.notes).toContainEqual({ code: 'text', count: 4 })
    // The research PDF is neither unzipped nor carried.
    expect(r.report.notes).toContainEqual({ code: 'files', count: 1 })
    // Scrivener's own files beside a document are no research (docs/templates/README.md,
    // “Templates from other apps”).
    const more = ok(
      await readAppTemplate(
        'Mystery.scrivtemplate',
        scrivtemplate(
          zipFolder('Mystery.scriv', {
            'Mystery.scriv/Files/Data/S1/content.styles': strToU8('x'),
            'Mystery.scriv/Files/Docs/docs.checksum': strToU8('x'),
          }),
        ),
        LIMITS,
      ),
    )
    expect(more.report.notes).toContainEqual({ code: 'files', count: 1 })
  })

  it('keeps every label, status and keyword, and custom metadata as typed scene fields', async () => {
    const t = parseBookTemplate((await read()).files, 'mystery', 'en').template!
    expect(t.labels!.map((l) => l.name)).toEqual(['Clue', 'Red herring'])
    expect(t.statuses).toEqual(['To do', 'First draft'])
    expect(t.keywords!.map((k) => k.name)).toEqual(['night', 'alibi'])
    expect(t.fields.map((f) => [f.key, f.type, f.options ?? null])).toEqual([
      ['victim', 'text', null],
      ['solved', 'checkbox', null],
      ['suspect', 'list', ['Butler', 'Cook']],
      ['day', 'date', null],
      ['hour', 'text', null],
    ])
  })

  it('makes each template sheet a subtemplate of its kind, prompts and headings only', async () => {
    const r = await read()
    const t = parseBookTemplate(r.files, 'mystery', 'en').template!
    expect(t.subtemplates).toEqual({
      chapters: [],
      scenes: ['clue', 'scene'],
      entries: ['character-sketch', 'setting-sketch'],
      notes: ['research-note'],
    })
    const sketch = t.templates.find((x) => x.id === 'character-sketch') as EntryTemplate
    expect(sketch.entryKind).toBe('character')
    // Its "Label:" lines and its bold heading are fields; the line after a heading its prompt.
    expect(sketch.fields).toEqual([
      { key: 'role_in_story', prompt: '' },
      { key: 'physical_description', prompt: 'eyes, height, what others notice first' },
      { key: 'secret', prompt: 'What would they kill to keep hidden?' },
    ])
    expect(sketch.body).toBe('> What does this character want?')
    expect((t.templates.find((x) => x.id === 'setting-sketch') as EntryTemplate).entryKind).toBe(
      'place',
    )
    const note = t.templates.find((x) => x.id === 'research-note') as TextTemplate
    expect(note.kind).toBe('note')
    expect(note.body).toBe('> Source:\n\n> What does it prove?')
    // "Clue" says no kind: the chapter that uses it for its new documents makes it a scene's.
    expect(t.templates.find((x) => x.id === 'clue')?.kind).toBe('scene')
  })

  it('maps <$…> tags to variables where one says the same, and reports the rest', async () => {
    const r = await read()
    const scene = parseFile(r.files['scenes/scene.md']!).body
    expect(scene).toBe(
      '> Written for {{book.title}} by {{author}}.\n\n## Goal\n\n> What does the point of view character want here?\n\n> About words.\n',
    )
    expect(r.files['scenes/clue.md']).toContain('> Where is the clue planted?')
    const tags = r.report.notes.filter((n) => n.code === 'tag').map((n) => n.item)
    expect(tags.sort()).toEqual(['<$template_surname>', '<$wc>'])
  })

  it('keeps Default Template for Subdocuments as folder defaults, the Draft’s as the book’s', async () => {
    const r = await read()
    const t = parseBookTemplate(r.files, 'mystery', 'en').template!
    expect(t.binder!.folders.map((f) => f.template ?? null)).toEqual(['clue', null])
    expect(t.defaults.scene).toBe('scene')
    expect(r.report.counts.folderDefaults).toBe(2)
  })

  it('counts what came across, and says compile formats and a Number field did not map', async () => {
    const r = await read()
    expect(r.report).toMatchObject({
      app: 'scrivener',
      counts: {
        chapters: 2,
        scenes: 3,
        notes: 1,
        labels: 2,
        statuses: 2,
        keywords: 2,
        fields: 5,
        sceneTemplates: 2,
        noteTemplates: 1,
        entryTemplates: 2,
      },
    })
    expect(r.report.notes).toContainEqual({ code: 'compile' })
    expect(r.report.notes).toContainEqual({ code: 'text-field', item: 'Hour', type: '' })
  })

  it('takes its name and description from the file, as Scrivener writes them', async () => {
    const r = ok(
      await readAppTemplate(
        'Cozy.scrivtemplate',
        scrivtemplate(zipFolder('Mystery.scriv'), 'Cozy &amp; deadly', 'A village, a body, a cat.'),
        LIMITS,
      ),
    )
    expect(r.id).toBe('cozy-deadly')
    const t = parseBookTemplate(r.files, r.id!, 'en').template!
    expect([t.name, t.description]).toEqual(['Cozy & deadly', 'A village, a body, a cat.'])
  })

  it('refuses a project that declares XML entities, a path outside its folder, an oversized one', async () => {
    const evil = strToU8(
      '<?xml version="1.0"?><!DOCTYPE p [<!ENTITY x SYSTEM "file:///etc/passwd">]><ScrivenerProject><Binder/></ScrivenerProject>',
    )
    expect(
      await readAppTemplate(
        'Evil.scrivtemplate',
        scrivtemplate(zipSync({ 'E.scriv/E.scrivx': evil })),
        LIMITS,
      ),
    ).toEqual({ ok: false, refused: { code: 'xml-entity', file: 'E.scriv/E.scrivx' } })
    expect(
      await readAppTemplate(
        'Slip.scrivtemplate',
        scrivtemplate(zipFolder('Mystery.scriv', { '../outside.rtf': strToU8('x') })),
        LIMITS,
      ),
    ).toEqual({ ok: false, refused: { code: 'outside', file: '../outside.rtf' } })
    expect(
      await readAppTemplate('Big.scrivtemplate', scrivtemplate(zipFolder('Mystery.scriv')), {
        maxBytes: 1000,
        maxFiles: 500,
      }),
    ).toEqual({ ok: false, refused: { code: 'too-large', max: 1000 } })
  })
})

describe('codex exports', () => {
  it('a Novelcrafter export becomes one entry template a kind, its details as fields', async () => {
    const r = ok(await readAppTemplate('Heist export.zip', zipFolder('Heist export'), LIMITS))
    expect(r.report.app).toBe('novelcrafter')
    expect(Object.keys(r.files).sort()).toEqual([
      'entries/novelcrafter-character.md',
      'entries/novelcrafter-lore.md',
      'entries/novelcrafter-place.md',
    ])
    expect(parseFile(r.files['entries/novelcrafter-character.md']!).data).toEqual({
      template: 'entry',
      name: 'Character (Novelcrafter)',
      kind: 'character',
      fields: {
        age: { type: 'number', name: 'Age' },
        retired: { type: 'checkbox', name: 'Retired' },
        born: { type: 'date', name: 'Born' },
        voice: '',
        appearance: '',
        backstory: '',
      },
    })
    expect(allText(r.files)).not.toMatch(/scar|family|Tall|guards|memory|Mara/)
    expect(r.report.notes).toEqual([
      { code: 'kind', item: 'Magic system' },
      { code: 'cast', count: 4 },
    ])
  })

  it('a Sudowrite codex spreadsheet becomes one entry template a kind, its columns as fields', async () => {
    const r = ok(
      await readAppTemplate(
        'sudowrite-story-bible.csv',
        fixture('sudowrite-story-bible.csv'),
        LIMITS,
      ),
    )
    expect(r.report.app).toBe('sudowrite')
    expect(Object.keys(r.files).sort()).toEqual([
      'entries/sudowrite-character.md',
      'entries/sudowrite-lore.md',
      'entries/sudowrite-place.md',
    ])
    expect(parseFile(r.files['entries/sudowrite-character.md']!).data.fields).toEqual({
      age: { type: 'number', name: 'Age' },
      appearance: '',
      motive: '',
      alive: { type: 'checkbox', name: 'Alive' },
    })
    expect(parseFile(r.files['entries/sudowrite-lore.md']!).data.fields).toEqual({ security: '' })
    // Worldbuilding is Lore; the entries themselves are the writer's.
    expect(r.report.notes).toEqual([{ code: 'cast', count: 4 }])
    expect(allText(r.files)).not.toMatch(/scar|Debt|Revenge|guards/)
  })

  it('a spreadsheet of one row for each detail reads the same, its kind from its file name', async () => {
    const csv = 'Name,Trait,Value\nMara,Age,41\nMara,Fear,Water\nTheo,Fear,Heights\n'
    const r = ok(await readAppTemplate('characters.csv', strToU8(csv), LIMITS))
    expect(parseFile(r.files['entries/sudowrite-character.md']!).data.fields).toEqual({
      age: { type: 'number', name: 'Age' },
      fear: '',
    })
  })

  it('refuses a spreadsheet that is no codex, or too large', async () => {
    expect(await readAppTemplate('sums.csv', strToU8('a,b\n1,2\n'), LIMITS)).toEqual({
      ok: false,
      refused: { code: 'unreadable', file: 'sums.csv' },
    })
    expect(
      await readAppTemplate('big.csv', strToU8(`Name,Age\n${'Mara,41\n'.repeat(200)}`), {
        maxBytes: 100,
        maxFiles: 500,
      }),
    ).toEqual({ ok: false, refused: { code: 'too-large', max: 100 } })
  })
})

describe('files that are Shiro’s own', () => {
  it('are left to the caller: a plugin zip, a template’s Markdown', async () => {
    const zip = zipSync({ 'shiro-plugin.json': strToU8('{}'), 'x/template.md': strToU8('') })
    expect(await readAppTemplate('mine.shirotemplate', zip, LIMITS)).toBeNull()
    expect(
      await readAppTemplate('letter.md', strToU8('---\ntemplate: note\n---\n'), LIMITS),
    ).toBeNull()
  })
})
