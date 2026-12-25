import {
  addPage,
  bookPages,
  isMadePage,
  moveToBackMatter,
  pageName,
  PAGE_ORDER,
  PAGE_SIDE,
  readPublish,
  setPageOff,
  type BookPage,
  type PageKind,
  type PageSide,
} from '@shiro/core'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useWorkspaceStore } from '../stores/workspace'
import { useSceneMenu } from './useSceneMenu'

/**
 * What Write asks to show: a page the writer writes (`scene`, opened as a scene is) or a leaf
 * Shiro makes (`leaf`: the cover, or a made page's preview in the whole book), by id. WriteLens
 * watches it, so the outline, its New and its menus reach the view without a chain of events.
 */
export const pageAsk = ref<{ id: string; as: 'scene' | 'leaf'; n: number } | null>(null)
let asks = 0
export function askPage(id: string, as: 'scene' | 'leaf') {
  pageAsk.value = { id, as, n: ++asks }
}

/**
 * The book's pages before and after the story (core pages.ts, docs/write/book-pages.md), as Write
 * shows them: the outline's Front and Back groups, the cover once one is set, and New › Book page.
 */
export function useBookPages() {
  const workspace = useWorkspaceStore()
  const { locale } = useI18n()
  const sceneMenu = useSceneMenu()
  const pages = computed<{ front: BookPage[]; back: BookPage[] }>(() => {
    void workspace.version
    const v = workspace.vault
    return v ? bookPages(v) : { front: [], back: [] }
  })
  /** The cover set in Publish, a path in the book; null while there is none. */
  const cover = computed(() => {
    void workspace.version
    const p = workspace.vault?.project
    return p ? (readPublish(p).cover ?? null) : null
  })
  /** Every kind of page, in print order, each named in the app's language, for New › Book page. */
  const kinds = computed(() =>
    PAGE_ORDER.map((kind) => ({
      kind,
      side: PAGE_SIDE[kind],
      made: isMadePage(kind),
      label: pageName(kind, locale.value),
    })),
  )

  /** A page written in the book opens as a scene; one Shiro makes shows its leaf. */
  function open(p: BookPage) {
    askPage(p.node.id, p.made ? 'leaf' : 'scene')
  }
  /** A page that waits (off) is switched on as it is opened: opening it is wanting it. */
  async function openOrStart(p: BookPage) {
    const v = workspace.vault
    if (p.off && v) {
      await setPageOff(v, p.node.id, false)
      workspace.touch()
    }
    open({ ...p, off: false })
  }
  /** Adds a page where it usually goes, or, for a blank page, on the `side` asked. */
  async function add(kind: PageKind, side?: PageSide) {
    const v = workspace.vault
    if (!v) return
    const node = await addPage(v, kind, side ? { side } : {})
    workspace.touch()
    askPage(node.id, isMadePage(kind) ? 'leaf' : 'scene')
  }
  async function setOff(id: string, off: boolean) {
    const v = workspace.vault
    if (!v) return
    await setPageOff(v, id, off)
    workspace.touch()
  }
  /** To the trash as a scene goes, with Undo on the notice that says so (useSceneMenu). */
  async function remove(id: string) {
    await sceneMenu.trash([id])
  }
  /** A folder of the writer's (Annexes) goes after the story, with the back matter. */
  async function toBack(id: string) {
    const v = workspace.vault
    if (!v) return
    await moveToBackMatter(v, id)
    workspace.touch()
  }
  return { pages, cover, kinds, open, openOrStart, add, setOff, remove, toBack }
}

/** Folded sides of the outline, per book: Back starts folded, so the outline is about the story. */
export const foldedSides = ref<Record<string, { front: boolean; back: boolean }>>({})
export function sideFolded(book: string, side: 'front' | 'back'): boolean {
  const kept = foldedSides.value[book]
  if (kept) return kept[side]
  try {
    const raw = localStorage.getItem(`shiro.write.pagesFolded.${book}`)
    if (raw) {
      const v = JSON.parse(raw) as { front: boolean; back: boolean }
      foldedSides.value = { ...foldedSides.value, [book]: v }
      return v[side]
    }
  } catch {
    // Folding still works for this visit.
  }
  return side === 'back'
}
export function foldSide(book: string, side: 'front' | 'back', folded: boolean) {
  const next = {
    front: sideFolded(book, 'front'),
    back: sideFolded(book, 'back'),
    [side]: folded,
  }
  foldedSides.value = { ...foldedSides.value, [book]: next }
  try {
    localStorage.setItem(`shiro.write.pagesFolded.${book}`, JSON.stringify(next))
  } catch {
    // Kept for this visit.
  }
}
