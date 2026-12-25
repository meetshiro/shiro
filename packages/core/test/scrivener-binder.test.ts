import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { strToU8, zipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { parseBookTemplate, readAppTemplate } from '../src'
import { bookFromSaved } from './fixtures/save-template'

// Scrivener's whole binder in its template (docs/templates/README.md, “Templates from other apps”):
// the Draft's documents outside a folder, and the folders around the Draft, are no less the
// writer's set-up. Written first, on the fixture project with a prologue at the Draft's root and a
// Characters folder.

const FIXTURES = fileURLToPath(new URL('./fixtures/apps/', import.meta.url))

function project(edit: (scrivx: string) => string): Uint8Array {
  const files: Record<string, Uint8Array> = {}
  const walk = (at: string, rel: string) => {
    for (const name of readdirSync(at)) {
      const p = join(at, name)
      if (statSync(p).isDirectory()) walk(p, `${rel}${name}/`)
      else
        files[`${rel}${name}`] = name.endsWith('.scrivx')
          ? strToU8(edit(readFileSync(p, 'utf8')))
          : new Uint8Array(readFileSync(p))
    }
  }
  walk(join(FIXTURES, 'Mystery.scriv'), 'Mystery.scriv/')
  let bin = ''
  for (const b of zipSync(files)) bin += String.fromCharCode(b)
  return strToU8(
    `<?xml version="1.0" encoding="UTF-8"?>\n<ScrivenerTemplate Version="1.0"><Title>Mystery</Title>` +
      `<ProjectZipData Type="Base64">${btoa(bin)}</ProjectZipData></ScrivenerTemplate>\n`,
  )
}

const withMore = (x: string) =>
  x
    .replace(
      '<BinderItem UUID="C1" Type="Folder">',
      '<BinderItem UUID="P0" Type="Text"><Title>Prologue</Title></BinderItem>\n   <BinderItem UUID="C1" Type="Folder">',
    )
    .replace(
      '<BinderItem UUID="RES" Type="ResearchFolder">',
      '<BinderItem UUID="CH" Type="Folder"><Title>Characters</Title><Children>' +
        '<BinderItem UUID="CA" Type="Text"><Title>The inspector</Title></BinderItem>' +
        '</Children></BinderItem>\n <BinderItem UUID="RES" Type="ResearchFolder">',
    )

describe('a Scrivener template’s whole binder', () => {
  it('keeps a document at the Draft’s root, and a folder outside the Draft', async () => {
    const r = await readAppTemplate('Mystery.scrivtemplate', project(withMore), {
      maxBytes: 5_000_000,
      maxFiles: 500,
    })
    if (!r?.ok) throw new Error(JSON.stringify(r))
    const t = parseBookTemplate(r.files, r.id!, 'en').template!
    const titles = JSON.stringify(t.binder)
    expect(titles).toContain('Prologue')
    expect(titles).toContain('The inspector')
    // A book made from it starts with the prologue, before its first chapter.
    const v = await bookFromSaved(r.files)
    expect(v.manuscript.children.map((c) => [c.kind, c.title]).slice(0, 2)).toEqual([
      ['scene', 'Prologue'],
      ['folder', 'The body'],
    ])
    expect(v.notes.children.map((n) => n.title)).toContain('The inspector')
  })
})

describe('a Scrivener template’s labels', () => {
  it('take the colour nearest Scrivener’s, not the palette’s order (docs/templates/README.md, “Templates from other apps”)', async () => {
    const r = await readAppTemplate(
      'Mystery.scrivtemplate',
      project((x) => x),
      {
        maxBytes: 5_000_000,
        maxFiles: 500,
      },
    )
    if (!r?.ok) throw new Error(JSON.stringify(r))
    const t = parseBookTemplate(r.files, r.id!, 'en').template!
    expect(t.labels).toEqual(
      expect.arrayContaining([
        { name: 'Clue', color: 'vermilion' },
        { name: 'Red herring', color: 'indigo' },
      ]),
    )
  })
})

describe('a Scrivener template’s nested keywords', () => {
  it('come side by side, and the report says so (docs/templates/README.md, “Templates from other apps”)', async () => {
    const r = await readAppTemplate(
      'Mystery.scrivtemplate',
      project((x) =>
        x.replace(
          '<Keyword ID="0"><Title>night</Title><Color>0 0 0</Color></Keyword><Keyword ID="1"><Title>alibi</Title><Color>0 0 0</Color></Keyword>',
          '<Keyword ID="0"><Title>night</Title><Color>0 0 0</Color><Children><Keyword ID="1"><Title>alibi</Title><Color>0 0 0</Color></Keyword></Children></Keyword>',
        ),
      ),
      { maxBytes: 5_000_000, maxFiles: 500 },
    )
    if (!r?.ok) throw new Error(JSON.stringify(r))
    expect(r.files['labels.yaml']).toMatch(/night[\s\S]*alibi|alibi[\s\S]*night/)
    expect(r.report.notes).toContainEqual({ code: 'flat-keywords', count: 1 })
  })
})
