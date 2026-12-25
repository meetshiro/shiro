// A folder imported as a Carnet (docs/specs/2026-12-06-carnet.md, "Importing").
import { Vault } from '../vault/vault'
import type { VaultFs } from '../vault/fs'
import { decodeText } from './decode'
import type { ImportSource } from './plan'

/** Written as text, so a cloud Carnet edits them live; anything else is copied as bytes. */
const TEXT = /\.(md|markdown|txt|canvas|json|base|csv)$/i

/** Never copied: another app's settings, a project's own, a trash, a repository, a system's files. */
const LEFT_OUT = new Set(['.obsidian', '.shiro', '.trash', '.git', '.DS_Store', 'Thumbs.db'])

/** The files of a folder that a Carnet takes, as they are. */
export function carnetFiles(source: ImportSource): string[] {
  return source.files.filter((p) => !p.split('/').some((s) => LEFT_OUT.has(s)))
}

/**
 * Copies a folder into a new Carnet, every file and folder in place: nothing becomes a scene, and
 * a page's kind is what its own `type:` says. The Carnet's project.json and Inbox are made first.
 */
export async function importCarnet(
  source: ImportSource,
  fs: VaultFs,
  opts: { title: string; language?: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja' },
): Promise<Vault> {
  // The Carnet's own files first: an import that stops halfway (a large vault, a lost
  // connection) leaves a Carnet with some of its pages, not a folder the next opening would take
  // for a novel, and Shiro Cloud knows it for a Carnet while its pages arrive.
  const vault = await Vault.create(fs, {
    title: opts.title,
    type: 'carnet',
    language: opts.language ?? 'en',
  })
  const made = new Set<string>()
  for (const path of carnetFiles(source)) {
    const parts = path.split('/').slice(0, -1)
    for (let i = 1; i <= parts.length; i++) {
      const dir = parts.slice(0, i).join('/')
      if (made.has(dir)) continue
      made.add(dir)
      await fs.mkdir(dir)
    }
    const bytes = await source.read(path)
    if (TEXT.test(path)) await fs.write(path, decodeText(bytes))
    else await fs.writeBytes(path, bytes)
  }
  return vault
}
