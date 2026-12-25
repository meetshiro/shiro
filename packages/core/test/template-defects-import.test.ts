import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { strToU8, zipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { parseFile, readAppTemplate, type AppTemplateRead } from '../src'

// Known defects from the template review of 14 November 2026 (docs/templates/README.md,
// “Templates from other apps”), in the shapes real files have: each `it.fails` passes once its
// defect is fixed, then becomes `it`.

const FIXTURES = fileURLToPath(new URL('./fixtures/apps/', import.meta.url))
const LIMITS = { maxBytes: 5_000_000, maxFiles: 500 }

function zipFolder(dir: string, prefix = `${dir}/`): Uint8Array {
  const files: Record<string, Uint8Array> = {}
  const walk = (at: string, rel: string) => {
    for (const name of readdirSync(at)) {
      const p = join(at, name)
      if (statSync(p).isDirectory()) walk(p, `${rel}${name}/`)
      else files[`${rel}${name}`] = new Uint8Array(readFileSync(p))
    }
  }
  walk(join(FIXTURES, dir), prefix)
  return zipSync(files)
}

const ok = (r: AppTemplateRead | null) => {
  if (!r?.ok) throw new Error(`not read: ${JSON.stringify(r)}`)
  return r
}

/**
 * A .scrivtemplate as Scrivener 3 for macOS (3.5.2) and Windows (3.1.6) save one, and as
 * Scrivener 2 did: an XML `<ScrivenerTemplate>` with the project's zip in `<ProjectZipData>`, in
 * Base64 (Scrivener 3) or hex (Scrivener 2). Checked on three real files on 14 November 2026.
 */
function scrivenerTemplate(zip: Uint8Array, encoding: 'base64' | 'hex'): Uint8Array {
  const data =
    encoding === 'base64'
      ? btoa(String.fromCharCode(...zip))
      : [...zip].map((b) => b.toString(16).padStart(2, '0')).join('')
  return strToU8(
    `<?xml version="1.0" encoding="UTF-8"?>\n<ScrivenerTemplate Version="1.0">\n` +
      `    <Title>Mystery</Title>\n    <Description>A mystery in three acts.</Description>\n` +
      `    <Category>Fiction</Category>\n    <ImageName>TemplateBlank</ImageName>\n` +
      `    <ProjectZipData${encoding === 'base64' ? ' Type="Base64"' : ''}>${data}</ProjectZipData>\n` +
      `</ScrivenerTemplate>\n`,
  )
}

describe('templates from other apps, known defects (templates-review)', () => {
  it('reads a .scrivtemplate as Scrivener 3 saves it, with its title and description', async () => {
    const xml = scrivenerTemplate(zipFolder('Mystery.scriv'), 'base64')
    const r = ok(await readAppTemplate('Mystery.scrivtemplate', xml, LIMITS))
    expect(r.report.app).toBe('scrivener')
    expect(parseFile(r.files['template.md']!).data.description).toBe('A mystery in three acts.')
  })

  it('reads a .scrivtemplate as Scrivener 2 saved it, its project in hex', async () => {
    const xml = scrivenerTemplate(zipFolder('Mystery.scriv'), 'hex')
    expect(ok(await readAppTemplate('Mystery.scrivtemplate', xml, LIMITS)).report.app).toBe(
      'scrivener',
    )
  })

  it('makes Sudowrite’s worldbuilding template Lore, with its Description', async () => {
    // The header row of Sudowrite's own worldbuilding import template (docs.sudowrite.com), which
    // has no Type column: the file name and the Role column are what say it is worldbuilding.
    const csv =
      'Name,Role,Other Names,Description, Custom Trait 1\nTitan’s Landing,Setting,Greenhill,A village.,x\n'
    const r = ok(
      await readAppTemplate('sudowrite-worldbuilding-import-template.csv', strToU8(csv), LIMITS),
    )
    expect(Object.keys(r.files)).toEqual(['entries/sudowrite-lore.md'])
    expect(parseFile(r.files['entries/sudowrite-lore.md']!).data.fields).toHaveProperty(
      'description',
    )
  })

  // Reported, not confirmed: Novelcrafter documents no layout for its codex export. This one is
  // the layout two independent readers of real exports describe: a folder per entry under its
  // type, `entry.md` with the custom details under `fields:`, and no `codex/` folder.
  it('reads a Novelcrafter codex export laid out as real exports are described', async () => {
    const md = (type: string, name: string) =>
      strToU8(`---\ntype: ${type}\nname: ${name}\nfields:\n  Role: Lead\n  Age: 41\n---\nText.\n`)
    const zip = zipSync({
      'characters/mara-2jA1/entry.md': md('character', 'Mara'),
      'characters/mara-2jA1/metadata.json': strToU8('{}'),
      'locations/bank-2jB1/entry.md': md('location', 'The bank'),
      'locations/bank-2jB1/metadata.json': strToU8('{}'),
    })
    const r = ok(await readAppTemplate('Heist - codex.zip', zip, LIMITS))
    expect(r.report.app).toBe('novelcrafter')
    expect(
      Object.keys(parseFile(r.files['entries/novelcrafter-character.md']!).data.fields as object),
    ).toEqual(expect.arrayContaining(['role', 'age']))
  })
})
