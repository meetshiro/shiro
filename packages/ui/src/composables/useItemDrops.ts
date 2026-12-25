import {
  asLink,
  bookOf,
  customKindFolder,
  isScriptFormat,
  KIND_FOLDERS,
  linkTarget,
  noteMovedTo,
  sceneFormat,
  type BinderNode,
  type Entry,
  type EntryKind,
} from '@shiro/core'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { passageCutters, type DragItem } from '../drop/itemDrag'
import { useNoticesStore } from '../stores/notices'
import { useWorkspaceStore } from '../stores/workspace'
import { useNotebookName } from './useNotebookName'
import { useWorld } from './useWorld'

/** What a drop did, for the note that says so: its words, the entry, and how to take it back. */
export interface ItemDropped {
  text: string
  entry: Entry
  undo: () => Promise<void>
}

/** The first words of a passage, for an entry's name: five at most. */
export function passageName(label: string): string {
  const words = label.replace(/…$/, '').trim().split(/\s+/).filter(Boolean)
  const name = words
    .slice(0, 5)
    .join(' ')
    .replace(/[.,;:!?—–-]+$/, '')
  return words.length > 5 ? `${name}…` : name
}

/** A scene's text as an entry's notes: a script stays a script, in a block of its own. */
export function notesOf(body: string, script: boolean): string {
  const text = body.trim()
  return script && text ? `\`\`\`fountain\n${text}\n\`\`\`` : text
}

/** A chapter's scenes as one entry's notes: a heading per scene, then its text. */
export function chapterNotes(scenes: { title: string; body: string; script: boolean }[]): string {
  return scenes
    .map((s) => [`## ${s.title}`, notesOf(s.body, s.script)].filter(Boolean).join('\n\n'))
    .join('\n\n')
}

/** A passage quoted on an entry, with the scene it came from. */
export function quoteNotes(body: string, passage: string, scene: string): string {
  const quote = passage
    .trim()
    .split('\n')
    .map((l) => (l ? `> ${l}` : '>'))
    .join('\n')
  const said = `${quote}\n>\n> — *${scene}*`
  return body.trim() ? `${body.trimEnd()}\n\n${said}\n` : `${said}\n`
}

/**
 * Takes the book's own things into the Notebook (docs/design, "Dragging into the Notebook"): a
 * scene, a chapter or a passage becomes an entry where it was let go, and leaves Write unless Alt
 * was held; a scene let go on an entry links to it through the scene's fields; a passage on an
 * entry is quoted in its notes. Each returns what it did and how to undo it.
 */
export function useItemDrops() {
  const workspace = useWorkspaceStore()
  const w = useWorld()
  const { t } = useI18n()
  const notebook = useNotebookName()
  const notices = useNoticesStore()
  const router = useRouter()

  const scriptOf = (n: BinderNode) => {
    const v = workspace.vault!
    return isScriptFormat(sceneFormat(n.meta, bookOf(v.project, v.series)))
  }

  /** Where an entry made in `dir` goes, and its kind: as New makes one there. */
  function placeIn(dir: string) {
    const [top = '', ...rest] = dir.split('/').filter(Boolean)
    const kind: EntryKind = w.kindAt(dir)
    if (!top) return { kind: 'custom' as EntryKind, where: { root: true }, data: {} }
    const shelf = rest.join('/')
    const kindFolder = KIND_FOLDERS[kind] === top && kind !== 'custom'
    const mine = kindFolder
      ? undefined
      : workspace.customKinds.find((k) => customKindFolder(k) === top)
    return {
      kind,
      where: kindFolder
        ? { ...(shelf ? { shelf } : {}) }
        : { folder: top, ...(shelf ? { shelf } : {}) },
      data: mine ? { type: mine.id } : {},
    }
  }

  /** The item's name, notes and where it came from, read from the book. */
  async function readItem(item: DragItem) {
    const v = workspace.vault
    if (!v) return null
    if (item.kind === 'passage') {
      const scene = v.node(item.scene)
      return { name: passageName(item.label), notes: item.text.trim(), from: scene?.title ?? '' }
    }
    const node = v.node(item.id)
    if (!node) return null
    const chapter = v.parentOf(item.id)
    if (item.kind === 'scene') {
      const doc = await v.readScene(item.id)
      return {
        name: node.title,
        notes: notesOf(doc.body, scriptOf(node)),
        from: chapter && chapter.kind === 'folder' && chapter !== v.manuscript ? chapter.title : '',
      }
    }
    const scenes = []
    for (const s of v.scenes(node))
      scenes.push({ title: s.title, body: (await v.readScene(s.id)).body, script: scriptOf(s) })
    return { name: node.title, notes: chapterNotes(scenes), from: '' }
  }

  /** Takes the item out of the book: to the trash for a scene or chapter, cut for a passage. */
  async function takeOut(item: DragItem, entry: Entry): Promise<(() => Promise<void>) | null> {
    const v = workspace.vault
    if (!v) return null
    if (item.kind === 'passage') {
      const cut = passageCutters.get(item.scene)?.(item.text)
      passageCutters.delete(item.scene)
      if (cut) return async () => void cut()
      // The text is not open: cut from the saved scene, when the words are still there.
      const doc = await v.readScene(item.scene).catch(() => null)
      const at = doc ? doc.body.indexOf(item.text) : -1
      if (!doc || at < 0) return null
      const after = (doc.body.slice(0, at) + doc.body.slice(at + item.text.length)).replace(
        /\n{3,}/g,
        '\n\n',
      )
      await v.saveScene(item.scene, after)
      workspace.touch()
      return async () => {
        const now = await v.readScene(item.scene).catch(() => null)
        if (now?.body === after) await v.saveScene(item.scene, doc.body)
        workspace.touch()
      }
    }
    const node = v.node(item.id)
    const parent = v.parentOf(item.id)
    if (!node) return null
    // The book keeps one scene at least: the last one is copied.
    if (
      v
        .scenes()
        .every((s) => s.id === item.id || (node.kind === 'folder' && v.scenes(node).includes(s)))
    )
      return null
    const path = node.path
    const index = parent ? parent.children.indexOf(node) : undefined
    const trashed = await v.trash(item.id)
    await noteMovedTo(v.fs, trashed, entry.name)
    workspace.touch()
    return async () => {
      await v.untrash(trashed, path, parent?.id ?? null, index)
      workspace.touch()
    }
  }

  /**
   * A new entry from the item, in folder `dir` ('' for the root), put before or after `anchor`
   * when given. Moved out of the book unless `copy`.
   */
  async function entryFromItem(
    item: DragItem,
    dir: string,
    copy: boolean,
    place?: { anchor: string | null; where: 'before' | 'after' },
  ): Promise<ItemDropped | null> {
    const world = w.world.value
    const read = await readItem(item)
    if (!world || !read) return null
    const { kind, where, data } = placeIn(dir)
    const name = read.name || t('drag.untitled')
    let entry = await world.create(
      kind,
      name,
      {
        ...data,
        ...(copy && item.kind !== 'passage' ? { from_book: item.id } : {}),
        ...(!copy && read.from ? { moved_from: read.from } : {}),
      },
      where,
    )
    if (read.notes) entry = await world.update(entry.id, {}, read.notes)
    workspace.touchWorld()
    if (place) await w.placeRow(dir, `e:${entry.id}`, place.anchor, place.where)
    const back = copy ? null : await takeOut(item, entry)
    // Asked to move but kept (the book's last scene, a passage changed since): a copy, said so.
    const kept = !copy && !back
    const text = kept
      ? item.kind === 'passage'
        ? t('drag.copiedChanged', { name: entry.name, notebook: notebook.value })
        : t('drag.lastScene', { name: entry.name, notebook: notebook.value })
      : t(copy ? 'drag.copied' : 'drag.moved', { name: entry.name, notebook: notebook.value })
    return {
      text,
      entry,
      undo: async () => {
        await back?.()
        await world.erase([entry.id])
        workspace.touchWorld()
      },
    }
  }

  /** The scene field a scene links to an entry through: its cast, its place, or what it mentions. */
  function fieldFor(e: Entry): 'cast' | 'location' | 'mentioned' {
    return e.kind === 'character' ? 'cast' : e.kind === 'place' ? 'location' : 'mentioned'
  }

  /** A scene let go on an entry: the entry joins the scene's field for its kind. Nothing moves. */
  async function linkScene(sceneId: string, e: Entry): Promise<ItemDropped | null> {
    const v = workspace.vault
    const node = v?.node(sceneId)
    if (!v || !node || node.kind !== 'scene') return null
    const field = fieldFor(e)
    const was = node.meta[field]
    const link = asLink(e.name)
    // Already named there, by its name or one of its aliases: nothing to add.
    const known = new Set([e.name, ...e.aliases].map((x) => x.toLocaleLowerCase()))
    const has = (x: unknown) =>
      (Array.isArray(x) ? x : x ? [x] : []).some((v) =>
        known.has((linkTarget(v) ?? '').toLocaleLowerCase()),
      )
    let next: unknown
    if (field === 'location') next = has(was) ? was : link
    else if (has(was) || (field === 'cast' && has(node.meta.pov))) next = was
    else next = [...(Array.isArray(was) ? was : was ? [was] : []), link]
    if (next !== was) await v.updateMeta(sceneId, { [field]: next })
    workspace.touch()
    return {
      text: t(`drag.linked.${field}`, { scene: node.title, name: e.name }),
      entry: e,
      undo: async () => {
        await v.updateMeta(sceneId, { [field]: was ?? null })
        workspace.touch()
      },
    }
  }

  /** A passage let go on an entry: quoted at the end of its notes, with its scene; moved unless `copy`. */
  async function quoteOnEntry(
    item: Extract<DragItem, { kind: 'passage' }>,
    e: Entry,
    copy: boolean,
  ): Promise<ItemDropped | null> {
    const world = w.world.value
    const v = workspace.vault
    if (!world || !v) return null
    const scene = v.node(item.scene)?.title ?? ''
    const before = e.body
    const after = quoteNotes(before, item.text, scene)
    const updated = await world.update(e.id, {}, after)
    workspace.touchWorld()
    const back = copy ? null : await takeOut(item, updated)
    return {
      text: t(!copy && !back ? 'drag.quotedKept' : 'drag.quoted', { name: e.name }),
      entry: updated,
      undo: async () => {
        await back?.()
        const now = world.get(updated.id)
        if (now?.body === after) await world.update(updated.id, {}, before)
        workspace.touchWorld()
      },
    }
  }

  /** Opens an entry in the Notebook, from wherever the writer is. */
  function openInNotebook(id: string) {
    if (!workspace.currentId) return
    void router.push({
      name: 'lens',
      params: { projectId: workspace.currentId, lens: w.research.value ? 'research' : 'world' },
      query: { entry: id },
    })
  }

  /** Says what a drop away from the Notebook did, in the corner, with Open and Undo (7A). */
  function say(done: ItemDropped) {
    notices.say({
      text: done.text,
      also: { label: t('drag.open'), run: () => openInNotebook(done.entry.id) },
      action: { label: t('drag.undo'), run: () => void done.undo() },
      ms: 8000,
    })
  }

  return { entryFromItem, linkScene, quoteOnEntry, placeIn, say, openInNotebook }
}
