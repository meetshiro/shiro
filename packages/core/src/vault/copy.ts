import { join, type VaultFs } from './fs'
import { newId } from './ids'
import { META_DIR, Vault, type ProjectFile } from './vault'

/** Files read and written as text; everything else is copied as bytes. */
export const TEXT_FILE = /\.(md|markdown|txt|json|jsonl|yaml|yml|csv|bib|ris|csl|canvas)$/i

/**
 * Left out of a duplicate: the device cache, the trash, and daily word stats (they stay with the
 * original, so Home does not count the same day twice).
 */
const NOT_COPIED = /^(\.shiro\/(cache|stats)|\.trash)(\/|$)/

/**
 * What the writer may leave out of a duplicate. The rest (settings, labels, kinds, styles,
 * structures) always comes along.
 */
export const COPY_PARTS = [
  'manuscript',
  'notes',
  'world',
  'board',
  'templates',
  'inbox',
  'comments',
  'history',
  'chats',
] as const
export type CopyPart = (typeof COPY_PARTS)[number]

/** The files of each part. The manuscript takes its translations and what is kept per scene. */
const PART_PATHS: Record<CopyPart, RegExp> = {
  manuscript:
    /^(Manuscript|Translations|\.shiro\/(authorship|revisions|alternatives|ledger|drafts))(\/|$)/,
  notes: /^Notes(\/|$)/,
  world: /^(World|Research)(\/|$)/,
  board: /^(Board\.canvas|Board)(\/|$)/,
  templates: /^Templates(\/|$)/,
  inbox: /^Inbox(\/|$)/,
  comments: /^\.shiro\/(private\/)?comments\.json$/,
  history: /^\.shiro\/(snapshots|history)(\/|$)/,
  chats: /^\.shiro\/conversations(\/|$)/,
}

const partOf = (path: string) => COPY_PARTS.find((k) => PART_PATHS[k].test(path))

/** Whether a folder holds at least one file, at any depth. */
async function hasFile(fs: VaultFs, dir: string): Promise<boolean> {
  for (const e of await fs.list(dir).catch(() => [])) {
    if (e.kind !== 'dir') return true
    if (await hasFile(fs, join(dir, e.name))) return true
  }
  return false
}

/** The parts of a project that hold something, so a duplicate only offers those. */
export async function copyParts(fs: VaultFs): Promise<CopyPart[]> {
  const found = new Set<CopyPart>()
  const walk = async (dir: string) => {
    for (const e of await fs.list(dir).catch(() => [])) {
      const p = join(dir, e.name)
      if (NOT_COPIED.test(p)) continue
      const part = partOf(p)
      if (part && found.has(part)) continue
      if (e.kind === 'dir') {
        if (!part) await walk(p)
        else if (await hasFile(fs, p)) found.add(part)
      } else if (part === 'comments') {
        const list = await fs
          .read(p)
          .then((t) => JSON.parse(t) as unknown)
          .catch(() => null)
        if (Array.isArray(list) && list.length) found.add(part)
      } else if (part) found.add(part)
    }
  }
  await walk('')
  return COPY_PARTS.filter((k) => found.has(k))
}

/**
 * Copies a project into an empty vault as a new project: its own id, title and creation date.
 * Parts in `leave` are left out; their top folders stay, empty.
 */
export async function duplicateVault(
  from: VaultFs,
  to: VaultFs,
  title: string,
  leave: readonly CopyPart[] = [],
): Promise<void> {
  const skip = new Set(leave)
  const walk = async (dir: string) => {
    for (const e of await from.list(dir)) {
      const p = join(dir, e.name)
      if (NOT_COPIED.test(p)) continue
      const part = partOf(p)
      if (part && skip.has(part)) {
        if (e.kind === 'dir' && !dir) await to.mkdir(p)
        continue
      }
      if (e.kind === 'dir') {
        await to.mkdir(p)
        await walk(p)
      } else if (TEXT_FILE.test(p)) await to.write(p, await from.read(p))
      else await to.writeBytes(p, await from.readBytes(p))
    }
  }
  await walk('')
  const file = join(META_DIR, 'project.json')
  const project = JSON.parse(await from.read(file)) as ProjectFile
  const copy: ProjectFile = { ...project, id: newId(), title, createdAt: new Date().toISOString() }
  if (skip.has('manuscript')) delete copy.bookLanguages
  await to.write(file, `${JSON.stringify(copy, null, 2)}\n`)
  // Home reads the word count from the summary cache, which is not copied: write the copy's own,
  // keeping where the writer stopped when the scenes came along.
  const last = skip.has('manuscript') ? null : await Vault.readSummary(from)
  if (last) await to.write(join(META_DIR, 'cache', 'summary.json'), `${JSON.stringify(last)}\n`)
  await (await Vault.open(to, title)).writeSummary()
}
