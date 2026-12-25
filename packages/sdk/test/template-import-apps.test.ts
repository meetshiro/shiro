import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { templatesFromFiles, zipTexts } from '@shiro/core'
import {
  planTemplateImport,
  readTemplateFile,
  type PluginPackage,
  type TemplateShare,
} from '../src'

// Templates from other apps through the door of Import template… (docs/templates/README.md,
// “Templates from other apps”): the same checks as a shared template, into My library, Replace or
// Keep both on an id the writer has. The fixtures are core's (packages/core/test/fixtures/apps/).

const FIXTURES = fileURLToPath(new URL('../../core/test/fixtures/apps/', import.meta.url))
const fixture = (name: string) => new Uint8Array(readFileSync(join(FIXTURES, name)))
const strToU8 = (s: string) => new TextEncoder().encode(s)
/** A fixture folder as a zip, its files under the folder's name: every one of them is text. */
function zipFolder(dir: string, extra: Record<string, string> = {}): Uint8Array {
  const files: Record<string, string> = {}
  const walk = (at: string, rel: string) => {
    for (const name of readdirSync(at)) {
      const p = join(at, name)
      if (statSync(p).isDirectory()) walk(p, `${rel}${name}/`)
      else files[`${rel}${name}`] = readFileSync(p, 'utf8')
    }
  }
  walk(join(FIXTURES, dir), `${dir}/`)
  return zipTexts({ ...files, ...extra })
}
const copyName = (name: string) => `${name} (copy)`
const ok = (r: TemplateShare) => {
  if (!r.ok) throw new Error(JSON.stringify(r.problems))
  return r
}
/** What My library holds once the import is in, with nothing of the writer's before it. */
function into(library: PluginPackage[], r: Extract<TemplateShare, { ok: true }>) {
  const plan = planTemplateImport(library, r.pkg, { author: 'Me', copyName })
  if ('clashes' in plan) throw new Error('clash')
  return plan
}

describe('Import template… with another app’s file', () => {
  it('takes a .scrivtemplate as a book template of the writer’s own, offered with no problem', async () => {
    const r = ok(await readTemplateFile('Mystery.scrivtemplate', zipFolder('Mystery.scriv'), 'Me'))
    expect(r.templates.map((t) => `${t.kind}:${t.id}`)).toEqual(['book:mystery'])
    expect(r.report?.app).toBe('scrivener')
    const plan = into([], r)
    expect(plan.put.map((p) => p.manifest.id)).toEqual(['my.templates.mystery'])
    const read = templatesFromFiles(plan.put[0]!.files, 'en')
    expect(read.problems).toEqual([])
    expect(read.templates.find((t) => t.kind === 'book')?.name).toBe('Mystery')
  })

  it('takes a Novelcrafter export and a Sudowrite spreadsheet as entry templates by kind', async () => {
    const nc = ok(await readTemplateFile('Heist export.zip', zipFolder('Heist export'), 'Me'))
    expect(into([], nc).ids.map((x) => x.id)).toEqual([
      'novelcrafter-character',
      'novelcrafter-place',
      'novelcrafter-lore',
    ])
    const sw = ok(
      await readTemplateFile(
        'sudowrite-story-bible.csv',
        fixture('sudowrite-story-bible.csv'),
        'Me',
      ),
    )
    expect(into([], sw).ids.map((x) => x.id)).toEqual([
      'sudowrite-character',
      'sudowrite-lore',
      'sudowrite-place',
    ])
  })

  it('asks Replace or Keep both on an id the writer has', async () => {
    const scriv = () => readTemplateFile('Mystery.scrivtemplate', zipFolder('Mystery.scriv'), 'Me')
    const library = into([], ok(await scriv())).put
    const again = ok(await scriv())
    expect(planTemplateImport(library, again.pkg, { author: 'Me' })).toEqual({
      clashes: [{ kind: 'book', id: 'mystery', name: 'Mystery' }],
    })
    const both = planTemplateImport(library, again.pkg, { author: 'Me', keep: 'both', copyName })
    expect('ids' in both && both.ids).toEqual([{ kind: 'book', id: 'mystery-2' }])

    const csv = fixture('sudowrite-story-bible.csv')
    const items = into([], ok(await readTemplateFile('s.csv', csv, 'Me'))).put
    const twice = ok(await readTemplateFile('s.csv', csv, 'Me'))
    const asked = planTemplateImport(items, twice.pkg, { author: 'Me' })
    expect('clashes' in asked && asked.clashes.map((c) => `${c.kind}:${c.id}:${c.name}`)).toEqual([
      'entry:sudowrite-character:Character (Sudowrite)',
      'entry:sudowrite-lore:Lore (Sudowrite)',
      'entry:sudowrite-place:Place (Sudowrite)',
    ])
  })

  it('refuses a malicious file with its reason: outside its folder, too large, XML entities', async () => {
    const slip = await readTemplateFile(
      'Slip.scrivtemplate',
      zipFolder('Mystery.scriv', { '../../evil.rtf': 'x' }),
      'Me',
    )
    expect(slip).toEqual({ ok: false, problems: [{ code: 'outside', file: '../../evil.rtf' }] })
    const big = await readTemplateFile(
      'Big.scrivtemplate',
      zipFolder('Mystery.scriv', { 'Big.scriv/Files/Data/X/content.rtf': 'x'.repeat(5_000_001) }),
      'Me',
    )
    expect(big).toEqual({ ok: false, problems: [{ code: 'too-large', max: 5_000_000 }] })
    const entity = await readTemplateFile(
      'E.scrivtemplate',
      zipTexts({
        'E.scriv/E.scrivx':
          '<?xml version="1.0"?><!DOCTYPE l [<!ENTITY a "aaaaaaaaaa"><!ENTITY b "&a;&a;&a;&a;">]><ScrivenerProject/>',
      }),
      'Me',
    )
    expect(entity).toEqual({
      ok: false,
      problems: [{ code: 'xml-entity', file: 'E.scriv/E.scrivx' }],
    })
  })

  it('still takes a .shirotemplate and a template’s Markdown by their content', async () => {
    const md = strToU8("---\ntemplate: note\nname: 'Loose ends'\n---\n\n> What is left?\n")
    const r = ok(await readTemplateFile('loose-ends.md', md, 'Me'))
    expect(r.templates.map((t) => `${t.kind}:${t.id}`)).toEqual(['note:loose-ends'])
    expect(r.report).toBeUndefined()
  })
})
