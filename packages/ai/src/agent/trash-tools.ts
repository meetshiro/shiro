import {
  deleteTrashed,
  emptyTrash,
  listTrash,
  parseFile,
  restoreTrashed,
  type TrashItem,
  type VaultFs,
} from '@shiro/core'
import { z } from 'zod'
import type { Book } from './book'
import { askInManual, asks, fail, ok, tool } from './toolkit'

/**
 * The project's trash (`.trash/`): scenes, chapters, notes, entries, Inbox items and files the
 * writer or an agent deleted, kept a while before they go for good (Publish › Trash). An agent
 * lists what is there, puts something back, deletes one thing for good or empties it. What the
 * writer hid from Shiro stays out of the list and cannot be restored by an agent.
 */

interface Shown extends TrashItem {
  fs: VaultFs
  /** The series' World, when it lives outside the book. */
  series: boolean
}

/** Whether a file's front matter keeps it from Shiro: a hidden scene or note, an entry kept out. */
async function hiddenFile(fs: VaultFs, path: string): Promise<boolean> {
  if (!/\.md$/i.test(path)) return false
  try {
    const { data } = parseFile(await fs.read(path))
    return data.ai === 'never' || data.include === 'never'
  } catch {
    return false
  }
}

/** Whether a trashed item holds anything hidden from Shiro, a folder at any depth. */
async function hiddenItem(fs: VaultFs, i: TrashItem): Promise<boolean> {
  if (!i.folder) return hiddenFile(fs, i.path)
  const walk = async (dir: string): Promise<boolean> => {
    for (const e of await fs.list(dir).catch(() => [])) {
      const p = `${dir}/${e.name}`
      if (e.kind === 'dir' ? await walk(p) : await hiddenFile(fs, p)) return true
    }
    return false
  }
  return walk(i.path)
}

/** What the trash holds that an agent may see, the book's and its series World's, newest first. */
async function trashOf(b: Book): Promise<{ shown: Shown[]; all: number }> {
  const places: { fs: VaultFs; series: boolean }[] = [{ fs: b.vault.fs, series: false }]
  if (b.world && b.world.fs !== b.vault.fs) places.push({ fs: b.world.fs, series: true })
  const shown: Shown[] = []
  let all = 0
  for (const p of places)
    for (const i of await listTrash(p.fs).catch(() => [])) {
      all++
      if (!(await hiddenItem(p.fs, i))) shown.push({ ...i, ...p })
    }
  shown.sort((x, y) => y.at.localeCompare(x.at))
  return { shown, all }
}

const KIND_WORD: Record<TrashItem['kind'], string> = {
  scene: 'scene',
  chapter: 'chapter',
  note: 'note',
  entry: 'entry',
  inbox: 'Inbox item',
  translation: 'translation',
  file: 'file',
}

const size = (n: number) =>
  n < 1024
    ? `${n} B`
    : n < 1024 * 1024
      ? `${Math.round(n / 1024)} KB`
      : `${(n / 1024 / 1024).toFixed(1)} MB`

/** Where an item was, without the order prefixes of its folders. */
const where = (i: TrashItem) =>
  (i.from.includes('/') ? i.from.slice(0, i.from.lastIndexOf('/')) : '').replace(
    /(^|\/)\d+ /g,
    '$1',
  )

const describe = (i: TrashItem) =>
  `${KIND_WORD[i.kind]} “${i.title}”${where(i) ? ` from ${where(i)}` : ''}`

const schema = z.object({
  action: z.enum(['list', 'restore', 'delete', 'empty']),
  item: z
    .string()
    .optional()
    .describe(
      'For restore and delete: the item, by the id list gives (its place in the trash) or its title.',
    ),
})

const trash = tool({
  name: 'trash',
  description:
    "The project's trash: scenes, chapters, notes, World or Research entries, Inbox items and files deleted from the book, kept a while before they go for good. list what is there (newest first, with the day each came and where it was), restore one to where it was, delete one for good, or empty the trash. Restoring asks in Manual; deleting and emptying always ask the writer, and cannot be undone.",
  schema,
  async run(i, ctx) {
    const b = ctx.book
    const { shown, all } = await trashOf(b)
    if (i.action === 'list')
      return ok(
        shown
          .map((x) => `[${x.path}] ${describe(x)}, deleted ${x.at.slice(0, 10)}, ${size(x.bytes)}`)
          .join('\n') || 'The trash is empty.',
        `Listed ${shown.length} items in the trash`,
      )
    if (i.action === 'empty') {
      if (!all) return ok('The trash is already empty.', 'The trash is empty')
      const wait = asks(
        ctx,
        'trash',
        i,
        `Empty the trash? Its ${all} ${all === 1 ? 'item goes' : 'items go'} for good.`,
      )
      if (wait) return wait
      let n = 0
      const places = [b.vault.fs, ...(b.world && b.world.fs !== b.vault.fs ? [b.world.fs] : [])]
      for (const fs of places) n += (await emptyTrash(fs)).items
      return ok(`Emptied the trash: ${n} items are gone for good.`, `Emptied the trash (${n})`)
    }
    const ref = i.item?.trim() ?? ''
    if (!ref) return fail('Give the item, by the id list gives.')
    const byPath = shown.find((x) => x.path === ref)
    const byTitle = shown.filter((x) => x.title.toLowerCase() === ref.toLowerCase())
    if (!byPath && byTitle.length > 1)
      return fail(
        `${byTitle.length} items in the trash are called “${ref}”. Give the id list gives.`,
      )
    const x = byPath ?? byTitle[0]
    if (!x) return fail(`Nothing in the trash is “${ref}”. List it for ids.`)
    if (i.action === 'delete') {
      const wait = asks(ctx, 'trash', i, `Delete the ${describe(x)} for good? It cannot be undone.`)
      if (wait) return wait
      await deleteTrashed(x.fs, x)
      return ok(`Deleted the ${describe(x)} for good.`, `Deleted ${x.title} for good`)
    }
    const wait = askInManual(ctx, 'trash', i, `Restore the ${describe(x)}?`)
    if (wait) return wait
    const v = b.vault
    const w = b.world
    if (!x.series && (x.kind === 'scene' || x.kind === 'chapter' || x.kind === 'note')) {
      const n = await v.untrash(x.path, x.from)
      if (!n) return fail(`The ${describe(x)} is no longer in the trash.`)
      if (n.kind !== 'folder') b.hooks?.changed?.(n.id, [])
      return ok(`Restored the ${describe(x)} [${n.id}].`, `Restored ${x.title}`)
    }
    if (w && x.kind === 'entry' && w.fs === x.fs) {
      const e = await w.untrash(x.path, x.from)
      if (!e) return fail(`The ${describe(x)} is no longer in the trash.`)
      b.hooks?.worldChanged?.()
      return ok(`Restored the ${describe(x)}.`, `Restored ${x.title}`)
    }
    const to = await restoreTrashed(x.fs, x)
    if (!to) return fail(`The ${describe(x)} is no longer in the trash.`)
    await w?.scan()
    b.hooks?.worldChanged?.()
    if (x.kind === 'inbox') b.hooks?.inboxChanged?.()
    return ok(`Restored the ${describe(x)} to ${to}.`, `Restored ${x.title}`)
  },
})

export const TRASH_TOOLS = [trash]
