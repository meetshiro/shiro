import { parseFile, serializeFile } from '../vault/frontmatter'
import type { VaultFs } from '../vault/fs'
import { safeTitle } from '../vault/names'
import type { Entry } from './world'
import { ALL_KINDS, KIND_FOLDERS, type EntryKind } from './kinds'

/**
 * Custom kinds (docs/book, "The Notebook"): a kind the writer makes on purpose, with a name and an
 * icon. Each is a file in `.shiro/kinds/<id>.md`; its fields are the book's properties shown on it
 * (Settings › Fields, `on: [<id>]`). Its
 * entries keep `type: <id>` in their front matter and read as `custom` everywhere a built-in kind
 * is expected; `customKindOf` gives the writer's kind back. A folder is only a folder: making one
 * never makes a kind.
 */

export interface CustomKind {
  id: string
  name: string
  /** A Lucide icon name; the interface falls back to a plain page. */
  icon?: string
}

export const KINDS_DIR = '.shiro/kinds'

/**
 * A kind as templates and properties name it (`kind:` in an entry template, `on` and `kinds` in a
 * property): one of Shiro's, or one of the book's own by its id.
 */
export type KindId = EntryKind | (string & {})

/** What a kind of the writer's own can be called by: lowercase words and -, none of Shiro's. */
export const isCustomKindId = (id: string) =>
  /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id) && !(id in KIND_FOLDERS) && !OWN_WORDS.includes(id)
/** Words the World keeps for itself, besides its kinds. */
const OWN_WORDS = ['page', 'media', 'board']

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '')

/** A key for a custom kind from its name, never one of Shiro's kinds or one already taken. */
export function customKindId(name: string, taken: Iterable<string> = []): string {
  const base =
    name
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'kind'
  const used = new Set([...taken, ...ALL_KINDS, ...OWN_WORDS])
  let id = base
  for (let i = 2; used.has(id); i++) id = `${base}-${i}`
  return id
}

/** The book's custom kinds, by name. */
export async function readCustomKinds(fs: VaultFs): Promise<CustomKind[]> {
  if (!(await fs.exists(KINDS_DIR))) return []
  const out: CustomKind[] = []
  for (const f of await fs.list(KINDS_DIR)) {
    const file = f.name
    if (f.kind !== 'file' || !file.endsWith('.md')) continue
    const id = file.replace(/\.md$/, '')
    const { data } = parseFile(await fs.read(`${KINDS_DIR}/${file}`))
    out.push({
      id,
      name: str(data.name) || id,
      ...(str(data.icon) ? { icon: str(data.icon) } : {}),
    })
  }
  return out.sort((a, b) => a.name.localeCompare(b.name))
}

/** Writes a custom kind's file. */
export async function saveCustomKind(fs: VaultFs, k: CustomKind): Promise<void> {
  await fs.mkdir(KINDS_DIR)
  const data = { name: k.name, ...(k.icon ? { icon: k.icon } : {}) }
  await fs.write(`${KINDS_DIR}/${k.id}.md`, serializeFile(data, ''))
}

/**
 * Writes the kinds a book template brings (docs/templates/README.md, “Kinds”) that the book does
 * not have by id: one it has stays as the writer keeps it. Returns the ids written.
 */
export async function addCustomKinds(fs: VaultFs, kinds: readonly CustomKind[]): Promise<string[]> {
  if (!kinds.length) return []
  const have = new Set((await readCustomKinds(fs)).map((k) => k.id))
  const added: string[] = []
  for (const k of kinds) {
    if (have.has(k.id)) continue
    await saveCustomKind(fs, { id: k.id, name: k.name, ...(k.icon ? { icon: k.icon } : {}) })
    have.add(k.id)
    added.push(k.id)
  }
  return added
}

/** Makes a custom kind from a name, its key free; returns it. */
export async function createCustomKind(
  fs: VaultFs,
  name: string,
  opts: { icon?: string } = {},
): Promise<CustomKind> {
  const have = await readCustomKinds(fs)
  const k: CustomKind = {
    id: customKindId(
      name,
      have.map((x) => x.id),
    ),
    name: name.trim() || 'Kind',
    ...(opts.icon ? { icon: opts.icon } : {}),
  }
  await saveCustomKind(fs, k)
  return k
}

/**
 * Moves a book's own custom kinds up to the World it reads, its series' (or universe's), for a
 * series made before the kinds went up with the World. A kind the series already has under the
 * same key stays as the series has it: the key comes from the name, so it is the same kind, made
 * again while the book's own copy was not shown. The book keeps no copy, so a kind removed later in
 * the series does not come back. Returns the keys moved.
 */
export async function liftCustomKinds(from: VaultFs, to: VaultFs): Promise<string[]> {
  if (!(await from.exists(KINDS_DIR))) return []
  const moved: string[] = []
  for (const f of await from.list(KINDS_DIR)) {
    if (f.kind !== 'file' || !f.name.endsWith('.md')) continue
    const path = `${KINDS_DIR}/${f.name}`
    if (!(await to.exists(path))) {
      await to.mkdir(KINDS_DIR)
      await to.write(path, await from.read(path))
      moved.push(f.name.replace(/\.md$/, ''))
    }
    await from.remove(path)
  }
  return moved
}

/** Removes a custom kind's file; its entries stay, as pages. */
export async function removeCustomKind(fs: VaultFs, id: string): Promise<void> {
  const path = `${KINDS_DIR}/${id}.md`
  if (await fs.exists(path)) await fs.remove(path)
}

/** The writer's kind of an entry, when it has one. */
export function customKindOf(e: Pick<Entry, 'kind' | 'data'>, kinds: readonly CustomKind[]) {
  if (e.kind !== 'custom') return null
  const t = str(e.data.type)
  return kinds.find((k) => k.id === t) ?? null
}

/** An entry's kind as templates and properties name it: the writer's own kind's id, else Shiro's. */
export const kindIdOf = (e: Pick<Entry, 'kind' | 'data'>, kinds: readonly CustomKind[]): KindId =>
  customKindOf(e, kinds)?.id ?? e.kind

/** The folder a custom kind's new entries go in: one named after it. */
export const customKindFolder = (k: CustomKind) => safeTitle(k.name)
