// What the dictionary scripts share (dictionaries.mjs for spelling, thesauri.mjs for synonyms):
// each catalogue entry lists its files with their size and sha256, so the app keeps a download
// only if every byte matches, and `--mirror <dir>` lays the files out for Shiro's bucket.
import { createHash } from 'node:crypto'
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))

/** Licences that let Shiro serve copies itself, with the licence file beside them. */
const MIRRORABLE = new Set([
  'MIT',
  'BSD',
  'MPL-2.0',
  'LGPL-2.1',
  'LGPL-3.0',
  'GPL-2.0',
  'GPL-3.0',
  'WordNet',
  'CC-BY-SA-4.0',
])
/** With OR, Shiro takes the one it can use; with AND, every one has to allow it. */
export const mirrorable = (license) =>
  license
    .replace(/[()]/g, ' ')
    .split(/\s+OR\s+/)
    .some((choice) =>
      choice
        .trim()
        .split(/\s+AND\s+/)
        .every((l) => MIRRORABLE.has(l.replace(/-(?:only|or-later)$|\+$/, ''))),
    )

/** A file's entry in the catalogue. */
export const fileEntry = (data) => ({
  size: data.length,
  sha256: createHash('sha256').update(data).digest('hex'),
})

/** `--mirror <dir>` from the command line, or null. */
export function mirrorDir(args = process.argv.slice(2)) {
  return args.includes('--mirror') ? args[args.indexOf('--mirror') + 1] : null
}

/**
 * The catalogue entry of a dictionary whose files sit in `root` (an npm package, or a folder laid
 * out like one), and, with a mirror folder, a copy of them and their licence for the bucket.
 * `licenceTexts` are full licences (scripts/licences) a package names without including.
 */
export async function entry({
  kind,
  root,
  name,
  version,
  license,
  npm,
  files,
  mirror,
  licenceFiles = ['license'],
  licenceTexts = [],
}) {
  const entry = {
    kind,
    package: name,
    version,
    license,
    mirror: mirrorable(license),
    npm,
    files: {},
  }
  for (const f of files) entry.files[f] = fileEntry(await readFile(join(root, f)))
  if (mirror && entry.mirror) {
    const to = join(mirror, `${name}@${version}`)
    await mkdir(to, { recursive: true })
    for (const f of [...files, ...licenceFiles]) await copyFile(join(root, f), join(to, f))
    for (const f of licenceTexts) await copyFile(join(here, 'licences', f), join(to, f))
  }
  return entry
}

/** Writes a catalogue into src/dictionaries, where the app reads it. */
export async function writeCatalogue(file, catalogue, mirror) {
  await writeFile(
    join(here, '../src/dictionaries', file),
    `${JSON.stringify(catalogue, null, 2)}\n`,
  )
  console.log(`${Object.keys(catalogue).length} entries written to src/dictionaries/${file}`)
  if (mirror) console.log(`Mirror files in ${mirror}: upload the folder as is to the bucket root.`)
}
