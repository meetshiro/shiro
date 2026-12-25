import type { Vault } from '../vault/vault'
import type { VaultFs } from '../vault/fs'
import type { Entry, World } from '../world/world'
import { zipSync } from 'fflate'

/** Every file under `dir`, hidden folders included (the vault's `.shiro` belongs in a backup). */
async function files(fs: VaultFs, dir = ''): Promise<string[]> {
  const out: string[] = []
  for (const e of await fs.list(dir)) {
    const p = dir ? `${dir}/${e.name}` : e.name
    if (e.kind === 'dir') out.push(...(await files(fs, p)))
    else out.push(p)
  }
  return out
}

/** The whole project as a zip: the same Markdown vault Shiro reads, ready to open anywhere. */
export async function vaultZip(fs: VaultFs, folder: string): Promise<Uint8Array> {
  const tree: Record<string, Uint8Array> = {}
  for (const p of await files(fs)) tree[`${folder}/${p}`] = await fs.readBytes(p)
  return zipSync(tree, { level: 6 })
}

/** A folder of the zip `vaultsZip` writes: one project, or the folder of a series around its books. */
export interface ZipFolder {
  fs: VaultFs
  /** Its path in the zip, with `/` between levels (`The Tide Keepers/Low Water`). */
  folder: string
  /** Top-level names of `fs` to leave out: a series' own folder skips its books' folders. */
  skip?: readonly string[]
}

/**
 * Several projects in one zip, each the same Markdown vault Shiro reads, in its own folder. A
 * series' books sit inside the series' folder with its shared World and Research, as on disk.
 */
export async function vaultsZip(folders: readonly ZipFolder[]): Promise<Uint8Array> {
  const tree: Record<string, Uint8Array> = {}
  for (const f of folders)
    for (const p of await files(f.fs))
      if (!f.skip?.includes(p.split('/')[0]!)) tree[`${f.folder}/${p}`] = await f.fs.readBytes(p)
  return zipSync(tree, { level: 6 })
}

const csvCell = (v: unknown) => {
  const s = v === undefined || v === null ? '' : Array.isArray(v) ? v.join('; ') : String(v)
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}
export const csv = (rows: unknown[][]) =>
  `${rows.map((r) => r.map(csvCell).join(',')).join('\n')}\n`

/** World or Research entries as JSON: name, kind, aliases, fields and notes. */
export function worldJson(world: World, list: Entry[] = world.list()): string {
  const entries = list.map((e) => ({
    id: e.id,
    kind: e.kind,
    name: e.name,
    aliases: e.aliases,
    fields: e.data,
    notes: e.body,
    relations: e.relations,
  }))
  return `${JSON.stringify(entries, null, 2)}\n`
}

/** World or Research entries as CSV, one row per entry, with every field as a column. */
export function worldCsv(world: World): string {
  const entries = world.list()
  const skip = new Set(['id', 'kind', 'name', 'aliases'])
  const keys = [...new Set(entries.flatMap((e) => Object.keys(e.data)))].filter((k) => !skip.has(k))
  return csv([
    ['kind', 'name', 'aliases', ...keys, 'notes'],
    ...entries.map((e) => [
      e.kind,
      e.name,
      e.aliases,
      ...keys.map((k) => e.data[k]),
      e.body.trim(),
    ]),
  ])
}

/** The Board as CSV: part, chapter, scene, words, status, label, POV and synopsis. */
export function outlineCsv(vault: Vault): string {
  const rows: unknown[][] = [['chapter', 'scene', 'words', 'status', 'label', 'pov', 'synopsis']]
  const walk = (nodes: Vault['manuscript']['children'], path: string[]) => {
    for (const n of nodes) {
      if (n.kind === 'folder') walk(n.children, [...path, n.title])
      else if (n.kind === 'scene')
        rows.push([
          path.join(' / '),
          n.title,
          n.words,
          n.meta.status,
          n.meta.label,
          n.meta.pov,
          n.meta.synopsis,
        ])
    }
  }
  walk(vault.manuscript.children, [])
  return csv(rows)
}
