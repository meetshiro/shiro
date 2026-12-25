import {
  carryAuthorship,
  carryRevisionsAcross,
  chapterStartAt,
  mergeScenes,
  splitPoint,
  splitScene,
  startChapter,
  type BinderNode,
  type Collection,
} from '@shiro/core'
import { markdownPlainText } from '@shiro/editor'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter, type LocationQuery } from 'vue-router'
import { useBoardStore } from '../stores/board'
import { useBookmarksStore } from '../stores/bookmarks'
import { useCommentsStore } from '../stores/comments'
import { useNoticesStore } from '../stores/notices'
import { useShiroStore } from '../stores/shiro'
import { useSprintStore } from '../stores/sprint'
import { useStructuresStore } from '../stores/structures'
import { useUiStore } from '../stores/ui'
import { useWorkspaceStore } from '../stores/workspace'
import { useBoardRights } from './useBoardRights'
import { useNewChapter } from './useNewChapter'
import { ALONE } from './useWriteView'

// What a scene's menu does, wherever the scene is shown: a card on the Board in any of its views,
// a row of the Write outline, a scene on the canvas. The Board's card menu, its right-click menu
// and the outline's all call these, so they cannot drift apart (docs/design, "Menus").

type Manual = Extract<Collection, { kind: 'manual' }>

/** A name SceneMenuHost asks for: a new collection for some scenes, or a scene's new title. */
export type SceneAsk = { kind: 'collection'; ids: string[] } | { kind: 'rename'; id: string }
const asking = ref<SceneAsk | null>(null)
/** What the last action did, read out by SceneMenuHost's live region. */
const announce = ref('')

/**
 * Where Write goes when what it shows goes to the trash, and what it showed, for Undo to come back
 * to. Nodes, not ids: as the gap closes, Shiro's numbered names (and so their ids) change.
 */
interface Landing {
  /** Write's address before, which Undo opens again. */
  was: LocationQuery
  /** The page (`chapter`) or the scene (`scene`) that takes its place; null: the whole book. */
  to: BinderNode | null
  kind: 'chapter' | 'scene'
}

export function useSceneMenu() {
  const { t } = useI18n()
  const router = useRouter()
  const workspace = useWorkspaceStore()
  const boardStore = useBoardStore()
  const bookmarks = useBookmarksStore()
  const comments = useCommentsStore()
  const shiro = useShiroStore()
  const sprint = useSprintStore()
  const structures = useStructuresStore()
  const rights = useBoardRights()
  const notices = useNoticesStore()

  const titleOf = (id: string) => workspace.vault?.node(id)?.title || t('write.untitled')
  const folderOf = (id: string) => workspace.vault?.parentOf(id)?.path ?? ''
  const pathOf = (id: string) => workspace.vault?.node(id)?.path ?? ''

  const inWrite = () => {
    const r = router.currentRoute.value
    return (
      r.name === 'lens' && r.params.lens === 'write' && r.params.projectId === workspace.currentId
    )
  }
  const within = (n: BinderNode): BinderNode[] => [n, ...n.children.flatMap(within)]

  /**
   * When Write shows what is about to go to the trash, the place that takes its place. A chapter's
   * (or part's) page: the next chapter, else the one before, else the part it is in, else the whole
   * book. A scene shown on its own: the next scene in reading order, else the one before. Null
   * when Write shows something else, or several scenes as one text, which closes the gap itself.
   */
  function landingFor(going: BinderNode[]): Landing | null {
    const v = workspace.vault
    if (!v || !inWrite()) return null
    const was = router.currentRoute.value.query
    const gone = new Set(going.flatMap(within).map((n) => n.id))
    const scope = typeof was.scope === 'string' ? was.scope : undefined
    if (scope?.startsWith('chapter:') && gone.has(scope.slice('chapter:'.length))) {
      const shown = scope.slice('chapter:'.length)
      const top = going.find((g) => within(g).some((n) => n.id === shown))!
      const parent = v.parentOf(top.id)
      const sibs = parent?.children ?? []
      const at = sibs.indexOf(top)
      const page = (c: BinderNode) => c.kind === 'folder' && !gone.has(c.id)
      const to =
        sibs.slice(at + 1).find(page) ??
        sibs.slice(0, at).reverse().find(page) ??
        (parent && parent.id !== v.manuscript.id && !gone.has(parent.id) ? parent : null)
      return { was, to, kind: 'chapter' }
    }
    const scene = typeof was.scene === 'string' ? was.scene : undefined
    if ((scope === undefined || scope === ALONE) && scene && gone.has(scene)) {
      // A book page (an afterword, a dedication) is outside the story: the next page written on its
      // side comes first, then the story's first scene.
      const story = v.scenes()
      const all = story.some((n) => n.id === scene)
        ? story
        : [...(v.parentOf(scene)?.children.filter((c) => c.kind === 'scene') ?? []), ...story]
      const at = all.findIndex((n) => n.id === scene)
      const left = (n: BinderNode) => !gone.has(n.id)
      const to = all.slice(at + 1).find(left) ?? all.slice(0, at).reverse().find(left) ?? null
      return { was, to, kind: 'scene' }
    }
    return null
  }
  /** Opens what took the place of what went (`landingFor`), once it is in the trash. */
  function land(l: Landing | null) {
    if (!l || !inWrite()) return
    const { scope: _s, scene: _c, at: _a, ...rest } = l.was
    void [_s, _c, _a]
    if (!l.to) void router.replace({ query: { ...rest, scope: 'book' } })
    else if (l.kind === 'chapter' && l.to.kind === 'folder')
      void router.replace({ query: { ...rest, scope: `chapter:${l.to.id}` } })
    else
      void router.replace({
        query: { ...rest, ...(l.was.scope === ALONE ? { scope: ALONE } : {}), scene: l.to.id },
      })
  }
  /**
   * After Undo, Write opens again what it showed (4A): `back` is what came back, for a chapter or
   * scene whose id changed on the way.
   */
  function landBack(l: Landing | null, back: BinderNode[]) {
    const v = workspace.vault
    if (!l || !v || !inWrite()) return
    const was = { ...l.was }
    if (l.kind === 'chapter') {
      const id = String(was.scope).slice('chapter:'.length)
      const folder = back.find((b) => b.kind === 'folder')
      if (v.node(id)?.kind !== 'folder' && folder) was.scope = `chapter:${folder.id}`
    } else if (!v.node(String(was.scene))) {
      const first = back.flatMap((b) => (b.kind === 'scene' ? [b] : v.scenes(b)))[0]
      if (first) was.scene = first.id
    }
    void router.replace({ query: was })
  }

  function openScene(id: string) {
    return router.push({
      name: 'lens',
      params: { projectId: workspace.currentId, lens: 'write' },
      query: { scene: id },
    })
  }

  // A sprint on a scene: Write opens on it with the timer running, and the words the scene still
  // needs to reach its aim as the target (else the last sprint's target).
  function sceneLeft(id: string): number | undefined {
    const aim = structures.progress?.aims[id]
    const words = workspace.vault?.node(id)?.words ?? 0
    return aim && aim > words ? aim - words : undefined
  }
  async function sprintOn(id: string) {
    await openScene(id)
    await sprint.start({ target: sceneLeft(id) ?? sprint.plan.target }, id)
  }

  /** One of the book's pages before or after the story (front or back matter). */
  function isBookPage(id: string) {
    const v = workspace.vault
    const parent = v?.parentOf(id)
    return !!parent && (parent === v!.frontMatter || parent === v!.backMatter)
  }
  /** A book page goes as the outline's Pages menu lets it, with the right to change the book. */
  const mayTrash = (id: string) =>
    isBookPage(id) ? rights.value.book : rights.value.trash(pathOf(id))
  /**
   * Sends scenes (or book pages) to the trash, with Undo on the notice that says so. The scene
   * Write shows on its own gives way to the one after it (`landingFor`), and Undo opens it again.
   */
  async function trash(ids: string[]) {
    const v = workspace.vault
    const ok = ids.filter(mayTrash)
    if (!v || !ok.length) return
    const title = titleOf(ok[0]!)
    // Nodes, not ids: a scene Shiro numbered changes id as the one before it goes.
    const going = ok.map((id) => v.node(id)).filter((n): n is BinderNode => !!n)
    const landing = landingFor(going)
    const done: { trashed: string; path: string; parent: string | null; index?: number }[] = []
    for (const n of going) {
      const id = n.id
      if (!v.node(id)) continue
      const parent = v.parentOf(id)
      const index = parent ? parent.children.indexOf(n) : undefined
      const path = n.path
      done.push({ trashed: await v.trash(id), path, parent: parent?.id ?? null, index })
    }
    workspace.touch()
    land(landing)
    const text =
      ok.length === 1 ? t('board.trashed', { title }) : t('itemMenu.trashed', { n: ok.length })
    announce.value = text
    let undone = false
    notices.say({
      text,
      action: {
        label: t('itemMenu.undo'),
        run: () => {
          if (undone) return
          undone = true
          void (async () => {
            const back: BinderNode[] = []
            // Last in first: each goes back to the place it had when it went.
            for (const d of [...done].reverse()) {
              const n = await v.untrash(d.trashed, d.path, d.parent, d.index)
              if (n) back.push(n)
            }
            workspace.touch()
            if (back.length) announce.value = t('itemMenu.putBack', { title })
            landBack(landing, back)
          })()
        },
      },
    })
  }

  /**
   * A chapter or a part can go to the trash with what it holds, from its menu in the outline and on
   * the Board, unless it holds every scene of the book (the book keeps one, as a drop to the
   * Notebook does). Shiro's "Chapter N" names close the gap (Vault.renameChapters).
   */
  function mayTrashChapter(id: string) {
    void workspace.version
    const v = workspace.vault
    const n = v?.node(id)
    if (!v || !n || n.kind !== 'folder' || n.id === v.manuscript.id || isBookPage(id)) return false
    if (!rights.value.book || !rights.value.trash(n.path)) return false
    const all = v.scenes()
    const inside = new Set(v.scenes(n).map((s) => s.id))
    return !all.length || all.some((s) => !inside.has(s.id))
  }
  /** Sends the chapter and its scenes to the trash, with Undo on the notice that says so. */
  async function trashChapter(id: string) {
    const v = workspace.vault
    const n = v?.node(id)
    if (!v || !n || !mayTrashChapter(id)) return
    const parent = v.parentOf(id)
    const index = parent ? parent.children.indexOf(n) : undefined
    const path = n.path
    const title = titleOf(id)
    const scenes = v.scenes(n).length
    const part = v.isPart(n)
    const landing = landingFor([n])
    const trashed = await v.trash(id)
    workspace.touch()
    land(landing)
    const text = part
      ? t('itemMenu.partTrashed', { title })
      : scenes
        ? t('itemMenu.chapterTrashedScenes', { title, n: scenes }, scenes)
        : t('itemMenu.chapterTrashed', { title })
    announce.value = text
    let undone = false
    notices.say({
      text,
      action: {
        label: t('itemMenu.undo'),
        run: () => {
          if (undone) return
          undone = true
          void v.untrash(trashed, path, parent?.id ?? null, index).then((back) => {
            workspace.touch()
            if (back) announce.value = t('itemMenu.putBack', { title })
            if (back) landBack(landing, [back])
          })
        },
      },
    })
  }

  /**
   * Move to trash for whatever Write shows, wherever it asks (the panel's header, the scene's
   * menu, the palette, Delete in the outline): a scene or a book page goes as a scene does, a
   * chapter or a part with what it holds. Notes keep their own (NotesPanel).
   */
  function mayTrashItem(id: string) {
    void workspace.version
    const n = workspace.vault?.node(id)
    if (!n) return false
    if (isBookPage(id)) return mayTrash(id)
    if (n.kind === 'scene') return mayTrash(id)
    if (n.kind === 'folder') return mayTrashChapter(id)
    return false
  }
  async function trashItem(id: string) {
    if (!mayTrashItem(id)) return
    const n = workspace.vault?.node(id)
    if (n?.kind === 'folder' && !isBookPage(id)) await trashChapter(id)
    else await trash([id])
  }

  /** The scene after this one in its chapter, which Merge joins to it. */
  function nextOf(id: string) {
    const v = workspace.vault
    const n = v?.node(id)
    const siblings = (n && v?.parentOf(id)?.children) || []
    return siblings.slice(siblings.indexOf(n!) + 1).find((c) => c.kind === 'scene') ?? null
  }
  /** Merging rewrites each scene's chapter and sends all but the first to the book's trash. */
  const mayMerge = (ids: string[]) =>
    ids.length > 1 && rights.value.book && ids.every((id) => rights.value.folder(folderOf(id)))
  /**
   * Merges scenes into the first of them in reading order, after a snapshot of each: the others go
   * to the trash, their comments and metadata to the scene that stays. Returns the scene that stays.
   */
  async function merge(ids: string[]): Promise<string | null> {
    const v = workspace.vault
    if (!v || ids.length < 2) return null
    if (!mayMerge(ids)) {
      announce.value = t('board.mergeNotAllowed')
      return null
    }
    if (ids.some((id) => shiro.isLocked(id))) {
      announce.value = t('board.mergeLocked')
      return null
    }
    const node = await mergeScenes(v, ids, { snapshot: t('write.beforeMerge') })
    void comments.load()
    void bookmarks.load()
    workspace.touch()
    announce.value = t('board.merged', { title: titleOf(node.id), n: ids.length })
    return node.id
  }

  // A scene with a heading or a scene break inside it splits there from its card (docs/board):
  // the heading names the new scene, and what Write's own split keeps follows (snapshot, comments,
  // collections, revision colours, the authorship record).
  const ui = useUiStore()
  const splitOf = (id: string) => {
    const v = workspace.vault
    return v && v.node(id)?.kind === 'scene' ? splitPoint(v.bodyOf(id)) : null
  }
  const maySplit = (id: string) => !!splitOf(id) && rights.value.folder(folderOf(id))
  async function splitAtBreak(id: string): Promise<string | null> {
    const v = workspace.vault
    const at = splitOf(id)
    if (!v || !at || !maySplit(id)) return null
    if (shiro.isLocked(id)) {
      announce.value = t('write.restructureLocked')
      return null
    }
    const title = titleOf(id)
    const made = await splitScene(v, id, at.head, at.tail, {
      title: at.title ?? t('write.splitTitle', { title }),
      snapshot: t('write.beforeSplit'),
    })
    const texts = [id, made.id].map((x) => ({ id: x, text: markdownPlainText(v.bodyOf(x)) }))
    await carryRevisionsAcross(v.fs, [id], texts).catch(() => {})
    if (ui.authorship.record) await carryAuthorship(v.fs, [id], texts).catch(() => {})
    void comments.load()
    workspace.touch()
    announce.value = t('board.splitDone', { title, next: made.title })
    return made.id
  }

  const mayMergeNext = (id: string) => {
    const next = nextOf(id)
    return !!next && mayMerge([id, next.id])
  }
  function mergeNext(id: string) {
    const next = nextOf(id)
    return next ? merge([id, next.id]) : Promise.resolve(null)
  }

  const manual = computed(() =>
    boardStore.collections.filter((c): c is Manual => c.kind === 'manual'),
  )
  async function saveCollections(list: Collection[]) {
    boardStore.collections = list
    await workspace.vault?.saveCollections(list)
  }
  /** Adds the scenes to a collection, or takes them out when every one is in it already. */
  async function toggleInCollection(c: Manual, ids: string[]) {
    const all = ids.every((id) => c.ids.includes(id))
    const next = all ? c.ids.filter((x) => !ids.includes(x)) : [...new Set([...c.ids, ...ids])]
    await saveCollections(
      boardStore.collections.map((x) => (x.id === c.id ? { ...c, ids: next } : x)),
    )
  }
  function newCollection(ids: string[]) {
    asking.value = { kind: 'collection', ids }
  }
  async function newCollectionWith(ids: string[], name: string) {
    await saveCollections([
      ...boardStore.collections,
      { id: crypto.randomUUID(), name, kind: 'manual', ids },
    ])
  }

  // A chapter from a scene: a new one after the scene's chapter, with a first
  // scene to write in, which Write opens; or one that starts at the scene and takes in the rest of
  // its chapter (`startChapter`), the scene staying open where it was.
  const { newChapter: makeChapter } = useNewChapter()
  const mayNewChapterAfter = (id: string) =>
    rights.value.book &&
    !!workspace.vault?.chapterOf(id) &&
    workspace.vault?.node(id)?.kind === 'scene'
  async function newChapterAfter(id: string): Promise<string | null> {
    const v = workspace.vault
    const chapter = v?.chapterOf(id)
    const parent = chapter && v?.parentOf(chapter.id)
    if (!v || !chapter || !parent || !mayNewChapterAfter(id)) return null
    const made = await makeChapter(parent.id, { index: parent.children.indexOf(chapter) + 1 })
    const first = made?.scenes[0]
    if (first && inWrite()) openScene(first.id)
    return first?.id ?? null
  }
  const mayStartChapter = (id: string) => {
    void workspace.version
    const v = workspace.vault
    return !!v && rights.value.book && !!chapterStartAt(v, id)
  }
  async function startChapterAt(id: string): Promise<string | null> {
    const v = workspace.vault
    if (!v || !mayStartChapter(id)) return null
    const title = titleOf(id)
    const made = await startChapter(v, id)
    if (!made) return null
    workspace.touch()
    const said = t('itemMenu.chapterStarted', { chapter: made.title, title })
    announce.value = said
    notices.say(said)
    return made.id
  }

  const mayRename = (id: string) => rights.value.folder(folderOf(id))
  function askRename(id: string) {
    asking.value = { kind: 'rename', id }
  }
  async function rename(id: string, title: string) {
    const v = workspace.vault
    if (!v || !title.trim() || !mayRename(id)) return
    await v.rename(id, title.trim())
    workspace.touch()
  }

  /** Whether the scene goes in the book when it is published (`compile: false` leaves it out). */
  const inBook = (id: string) => workspace.vault?.node(id)?.meta.compile !== false
  const maySetInBook = (id: string) => !!pathOf(id) && rights.value.scene(pathOf(id))
  async function setInBook(id: string, on: boolean) {
    const v = workspace.vault
    if (!v?.node(id) || !maySetInBook(id)) return
    await v.updateMeta(id, { compile: on ? undefined : false })
    workspace.touch()
    announce.value = on
      ? t('scene.putBackDone', { title: titleOf(id) })
      : t('scene.leftOutDone', { title: titleOf(id) })
  }

  /** Bookmarks every scene, or takes the bookmark off when every one has it. */
  function toggleBookmarks(ids: string[]) {
    const all = ids.every((id) => bookmarks.has({ kind: 'doc', id }))
    for (const id of ids)
      if (all || !bookmarks.has({ kind: 'doc', id })) void bookmarks.toggle({ kind: 'doc', id })
  }

  return {
    rights,
    titleOf,
    openScene,
    sceneLeft,
    sprintOn,
    mayTrash,
    trash,
    mayTrashChapter,
    trashChapter,
    isBookPage,
    mayTrashItem,
    trashItem,
    nextOf,
    mayMerge,
    merge,
    mayMergeNext,
    mergeNext,
    splitOf,
    maySplit,
    splitAtBreak,
    manual,
    toggleInCollection,
    newCollection,
    newCollectionWith,
    toggleBookmarks,
    inBook,
    maySetInBook,
    setInBook,
    mayNewChapterAfter,
    newChapterAfter,
    mayStartChapter,
    startChapterAt,
    mayRename,
    askRename,
    rename,
    asking,
    announce,
  }
}
