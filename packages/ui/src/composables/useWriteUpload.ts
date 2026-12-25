import {
  addImport,
  bookPages,
  countNodes,
  imageMarkdown,
  nodeKey,
  pageName,
  pageOfTitle,
  placeNew,
  planImport,
  trashAside,
  undoHistory,
  type AddedImport,
  type BinderNode,
  type ImportPlan,
  type ImportSource,
  type IntoOptions,
  type NewHere,
  type PageKind,
  type PageSide,
  type Place,
  type Vault,
} from '@shiro/core'
import { reactive, ref, shallowRef, watchEffect, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { dropSpots } from '../drop/fileDrag'
import { cleanName, scanDrop, type DropScan, type PickedFile } from '../drop/scan'
import { useFileDrops } from '../drop/useFileDrops'
import { useNoticesStore } from '../stores/notices'
import { usePicturesStore } from '../stores/pictures'
import { useWorkspaceStore } from '../stores/workspace'
import { askPage } from './useBookPages'
import { useBoardRights } from './useBoardRights'
import { importHandoff } from './importHandoff'
import { useManuscriptImages } from './useManuscriptImages'
import { describePlace } from './useWriteNew'

/**
 * Files brought into the open book from Write: its outline's Upload, and files dropped on its
 * outline (docs/specs/2026-11-22-write-new.md). Text comes in as chapters and scenes
 * where the writer asked, after a preview unless it is one scene; what can't come in is said;
 * one note says what came in, with Open and Undo.
 */

/** Where files were dropped: Upload and the outline's empty space are where New would put them. */
export type UploadTarget =
  | { kind: 'here' }
  | { kind: 'scene' | 'chapter' | 'part'; id: string }
  | { kind: 'pages'; side: PageSide; after?: string }

/** What Write reads as a book's text, and what it turns away with a word of why. */
export const TEXT_FILE = /\.(docx|odt|rtf|md|markdown|txt|text|fountain|spmd|fdx)$/i
/** Images: alone, illustrations in the book; with text, pictures in World. */
export const IMAGE_FILE = /\.(png|jpe?g|gif|webp|heic|heif|avif|tiff?|bmp|svg)$/i
const IMAGE_TYPES: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  heic: 'image/heic',
  heif: 'image/heif',
  avif: 'image/avif',
  tif: 'image/tiff',
  tiff: 'image/tiff',
  bmp: 'image/bmp',
  svg: 'image/svg+xml',
}
const typeOf = (name: string) => IMAGE_TYPES[name.split('.').pop()!.toLowerCase()] ?? ''
/** Past either, an upload into a book with text asks whether it is a whole book (D11). */
export const WHOLE_BOOK = { chapters: 20, words: 40_000 }
const NOT_TEXT: [RegExp, string][] = [
  [/\.pdf$/i, 'write.upload.pdf'],
  [/\.pages$/i, 'write.upload.applePages'],
  [/\.(scriv|scrivx|zip|shiro)$/i, 'write.upload.project'],
]
/** The types the picker offers. */
export const UPLOAD_ACCEPT =
  '.docx,.odt,.rtf,.md,.markdown,.txt,.text,.fountain,.spmd,.fdx,image/*,.heic,.heif'

/** Where it goes and how it comes in, for `addImport`, and the place in words. */
export interface UploadPlace {
  at: IntoOptions['at']
  as: IntoOptions['as']
  side?: PageSide
  wrap?: boolean
  where: string
}

/** The preview's question: shown by UploadPreview, answered by Add to book or Cancel. */
export interface UploadAsk {
  name: string
  plans: ImportPlan[]
  /** The kind of each plan's file ('docx' offers the split). */
  kinds: string[]
  place: UploadPlace
  leftOut: string
  split: 'headings' | 'pagebreaks' | 'marker'
  marker: string
  /** Items made book pages instead, by `nodeKey`: on for each heading that names one. */
  pages: Record<string, PageKind | null>
  /** Headings that name a page the writer writes ("Dedication"), each a switch. */
  matches: PageMatch[]
  /** Images that came with the text, going to Pictures in World. */
  images: number
  /** Big enough to be a whole book, in a book that has text: offers a new book instead. */
  wholeBook: boolean
  handOff: () => void
  reading: boolean
  reread: () => Promise<void>
  answer: (add: boolean) => void
}
export const uploadAsk = shallowRef<UploadAsk | null>(null)

/** A top item of an upload whose heading names a page the writer writes. */
export interface PageMatch {
  key: string
  title: string
  kind: PageKind
  label: string
}

/** The top items whose headings name a page the writer writes ("Remerciements", "Dedication"). */
export function matchPages(plans: ImportPlan[], language: string | undefined): PageMatch[] {
  const out: PageMatch[] = []
  for (const [p, plan] of plans.entries())
    for (const [i, n] of plan.manuscript.entries()) {
      const kind = pageOfTitle(n.title, language)
      if (kind)
        out.push({ key: nodeKey(p, [i]), title: n.title, kind, label: pageName(kind, language) })
    }
  return out
}

/** Rows just made, lit for a moment in the outline. */
export const uploadFlash = ref<Set<string>>(new Set())

type T = (key: string, values?: Record<string, unknown>, plural?: number) => string

/** Where files go, from where they were dropped and what they hold. Null: nowhere they may go. */
export function uploadPlace(
  v: Vault,
  target: UploadTarget,
  here: NewHere,
  o: { folders: boolean; book: boolean; mayWrite: (path: string) => boolean },
  t: T,
): UploadPlace | null {
  const words = (p: Place) => describePlace(v, p, t)
  // A writer who may write in some chapters only: scenes, at the end of one they may write in.
  const scenesOnly = (parent: BinderNode | null | undefined, index?: number, after?: string) => {
    const ok = parent && parent.kind === 'folder' && o.mayWrite(parent.path) ? parent : null
    const into = ok ?? v.outline().chapters.find((c) => o.mayWrite(c.path))
    if (!into) return null
    const keep = ok && index !== undefined
    const afterNode = keep && after ? v.node(after) : undefined
    const place: Place = {
      what: 'scene',
      parent: into,
      ...(keep ? { index } : {}),
      ...(afterNode ? { after: afterNode } : {}),
    }
    return {
      at: { parentId: into.id, ...(keep ? { index } : {}) },
      as: 'scenes' as const,
      where: words(place),
    }
  }

  if (target.kind === 'pages') {
    if (!o.book) return null
    const after = target.after ? v.node(target.after) : undefined
    const parent = after ? v.parentOf(after.id) : undefined
    const index = after && parent ? parent.children.indexOf(after) + 1 : undefined
    return {
      at: { parentId: parent?.id ?? v.manuscript.id, ...(index !== undefined ? { index } : {}) },
      as: 'pages',
      side: target.side,
      where: t(`write.new.where.${target.side}`),
    }
  }
  if (target.kind === 'here' && here.page && here.page !== 'cover' && v.isMatter(here.page)) {
    if (!o.book) return null
    const node = v.node(here.page)
    const parent = node ? v.parentOf(node.id) : undefined
    const side: PageSide = parent?.path.startsWith('Back') ? 'back' : 'front'
    return uploadPlace(v, { kind: 'pages', side, after: here.page }, here, o, t)
  }

  // Where a scene would go, and where a chapter would, from the target.
  let scene: Place
  let chapter: Place
  if (target.kind === 'here') {
    scene = placeNew(v, 'scene', here)
    chapter = placeNew(v, 'chapter', here)
  } else if (target.kind === 'scene') {
    scene = placeNew(v, 'scene', { scene: target.id })
    chapter = placeNew(v, 'chapter', { scene: target.id })
  } else if (target.kind === 'chapter') {
    scene = placeNew(v, 'scene', { folder: target.id })
    chapter = placeNew(v, 'chapter', { folder: target.id })
  } else {
    const part = v.node(target.id)
    chapter = { what: 'chapter', parent: part ?? v.manuscript }
    scene = chapter
  }

  if (!o.book) return scenesOnly(scene.parent, scene.index, scene.after?.id)
  if (o.folders || target.kind === 'part' || !scene.parent) {
    const parent = chapter.parent ?? v.manuscript
    return {
      at: { parentId: parent.id, ...(chapter.index !== undefined ? { index: chapter.index } : {}) },
      as: 'tree',
      // A file of scenes only, into a part or a book with no chapter: one chapter named after it.
      wrap: !o.folders,
      where: words({ ...chapter, parent }),
    }
  }
  return {
    at: { parentId: scene.parent.id, ...(scene.index !== undefined ? { index: scene.index } : {}) },
    as: 'scenes',
    where: words(scene),
  }
}

/** A dropped file as the importers read it. */
function sourceOf(f: PickedFile): ImportSource {
  return { name: f.name, files: [f.name], read: () => f.read() }
}

const byName = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })

export function useWriteUpload() {
  const workspace = useWorkspaceStore()
  const notices = useNoticesStore()
  const drops = useFileDrops()
  const rights = useBoardRights()
  const router = useRouter()
  const images = useManuscriptImages()
  const pictures = usePicturesStore()
  const { t } = useI18n()
  const tt = t as unknown as T

  async function read(files: PickedFile[], split: UploadAsk['split'], marker: string) {
    const plans: ImportPlan[] = []
    const kinds: string[] = []
    let unreadable = 0
    for (const f of files) {
      try {
        const plan = await planImport(sourceOf(f), { split, ...(marker ? { marker } : {}) })
        // A file's own name, not its first heading, names it here, and names its one scene when
        // the reader only numbered it.
        plan.title = f.name.replace(/\.[^.]+$/, '')
        const only = plan.manuscript.length === 1 ? plan.manuscript[0]! : null
        if (
          only &&
          only.kind !== 'folder' &&
          !only.children.length &&
          /^\s*\d*\s*$/.test(only.title)
        )
          only.title = plan.title
        plans.push(plan)
        kinds.push(plan.kind)
      } catch (e) {
        console.error('Shiro: a file could not be read for the book', f.name, e)
        unreadable++
      }
    }
    return { plans, kinds, unreadable }
  }

  /** Brings `scan` into the book at `target`; `here` is where the writer is. */
  async function take(scan: DropScan, target: UploadTarget, here: NewHere = {}) {
    const v = workspace.vault
    if (!v) return
    const r = rights.value
    if (!r.any) {
      notices.say({ text: t('write.upload.cannot') })
      return
    }
    const admitted = await drops.admit(scan, v.project.title)
    if (!admitted) return
    const text = admitted.take
      .filter((f) => TEXT_FILE.test(f.name))
      .sort((a, b) => byName.compare(a.path, b.path))
    const pics = admitted.take
      .filter((f) => IMAGE_FILE.test(f.name))
      .sort((a, b) => byName.compare(a.path, b.path))
    const away = new Map<string, string[]>()
    for (const f of admitted.take) {
      if (TEXT_FILE.test(f.name) || IMAGE_FILE.test(f.name)) continue
      const key = NOT_TEXT.find(([re]) => re.test(f.name))?.[1] ?? 'write.upload.other'
      away.set(key, [...(away.get(key) ?? []), f.name])
    }
    const firstRead = await read(text, 'headings', '')
    const { kinds, unreadable } = firstRead
    let plans = firstRead.plans
    const said = [
      drops.leftOut({ scan, tooLarge: admitted.tooLarge, unreadable }),
      ...[...away].map(([key, names]) =>
        t(key, { name: names[0]!, n: names.length }, names.length),
      ),
    ]
      .filter(Boolean)
      .join(' ')
    if (!plans.length && !unreadable && pics.length) {
      if (said) notices.say({ text: said, ms: 10_000 })
      return illustrate(v, pics, target, here)
    }
    if (!plans.length) {
      if (said) notices.say({ text: said, ms: 10_000 })
      return
    }
    const name = text.length === 1 ? text[0]!.name : t('write.upload.files', { n: text.length })
    const folders = () => plans.some((p) => p.manuscript.some((n) => n.kind === 'folder'))
    const placeOf = () =>
      uploadPlace(
        v,
        target,
        here,
        { folders: folders(), book: r.book, mayWrite: (p) => r.folder(p) },
        tt,
      )
    let place = placeOf()
    if (!place) {
      notices.say({ text: t('write.upload.cannot') })
      return
    }

    // Headings naming a page the writer writes become that page, unless the writer says no.
    const language = v.project.language
    const matched = () => (r.book ? matchPages(plans, language) : [])
    const on = (m: PageMatch[]) => Object.fromEntries(m.map((x) => [x.key, x.kind]))
    const sizes = () => countNodes(plans.flatMap((p) => p.manuscript))
    const whole = () => {
      const c = sizes()
      return (
        text.length === 1 &&
        v.words > 0 &&
        (c.folders > WHOLE_BOOK.chapters || c.words > WHOLE_BOOK.words)
      )
    }
    // One file of one scene comes in at once; anything else is shown first.
    const one = plans.length === 1 && countNodes(plans[0]!.manuscript)
    let pages: Record<string, PageKind | null> = {}
    if (!(one && one.folders === 0 && one.scenes === 1) || pics.length) {
      const first = matched()
      const ask: UploadAsk = reactive({
        name,
        plans,
        kinds,
        place,
        leftOut: said,
        split: 'headings' as const,
        marker: '',
        pages: on(first),
        matches: first,
        images: pics.length,
        wholeBook: whole(),
        handOff: () => {
          importHandoff.value = sourceOf(text[0]!)
          ask.answer(false)
          void router.push({ name: 'home' })
        },
        reading: false,
        async reread() {
          ask.reading = true
          try {
            const again = await read(text, ask.split, ask.marker)
            plans = again.plans
            ask.plans = again.plans
            ask.kinds = again.kinds
            ask.matches = matched()
            ask.pages = on(ask.matches)
            ask.wholeBook = whole()
            const p = placeOf()
            if (p) ask.place = p
          } finally {
            ask.reading = false
          }
        },
        answer: () => {},
      }) as UploadAsk
      const add = await new Promise<boolean>((resolve) => {
        ask.answer = resolve
        uploadAsk.value = ask
      })
      uploadAsk.value = null
      if (!add) return
      plans = ask.plans
      pages = { ...ask.pages }
      place = ask.place
    } else if (said) notices.say({ text: said, ms: 10_000 })

    let entry = ''
    const added = await addImport(v, plans, {
      at: place.at,
      as: place.as,
      ...(place.side ? { side: place.side } : {}),
      ...(place.wrap ? { wrap: true } : {}),
      pages,
      name,
      onEntry: (id) => (entry = id),
    })
    workspace.settleWords()
    workspace.touch()
    flash(added)
    tell(v, name, added, entry)
    // Images that came with the text are pictures in World, not the book's.
    if (pics.length) await toPictures(pics.map((f) => ({ name: f.name, read: () => f.read() })))
  }

  /** Pictures in World from images, as a drop there makes them; Shiro names a few of them. */
  async function toPictures(list: { name: string; read: () => Promise<Uint8Array> }[]) {
    const w = workspace.world
    if (!w) return
    const made: string[] = []
    for (const f of list) {
      const e = await w.create('picture', f.name.replace(/\.[^.]+$/, ''), {}, {})
      made.push((await w.addMedia(e.id, f.name, await f.read())).id)
    }
    workspace.touchWorld()
    if (made.length <= 10) for (const id of made) void pictures.see(id)
    notices.say({ text: t('write.upload.toPictures', { n: made.length }, made.length) })
  }

  /**
   * Images alone: illustrations, each a scene (or a page, before or after the story) that holds
   * just the image as a full page, saved with the book's images. The note offers to move them to
   * World's Pictures instead.
   */
  async function illustrate(v: Vault, pics: PickedFile[], target: UploadTarget, here: NewHere) {
    const r = rights.value
    const place = uploadPlace(
      v,
      target,
      here,
      { folders: false, book: r.book, mayWrite: (p) => r.folder(p) },
      tt,
    )
    if (!place) {
      notices.say({ text: t('write.upload.cannot') })
      return
    }
    const files = await Promise.all(
      pics.map(
        async (f) => new File([new Uint8Array(await f.read())], f.name, { type: typeOf(f.name) }),
      ),
    )
    const saved = await images.upload(files)
    const made = saved
      .map((a, i) => ({ src: a.src ?? '', name: pics[i]!.name }))
      .filter((x) => x.src)
    if (!made.length) {
      notices.say({ text: t('write.upload.noImages'), ms: 10_000 })
      return
    }
    const plan: ImportPlan = {
      kind: 'markdown',
      title: made.length === 1 ? made[0]!.name : t('write.upload.files', { n: made.length }),
      language:
        v.project.language === 'fr' ||
        v.project.language === 'de' ||
        v.project.language === 'es' ||
        v.project.language === 'hi' ||
        v.project.language === 'ja'
          ? v.project.language
          : 'en',
      type: 'novel',
      manuscript: made.map((x) => ({
        title: cleanName(x.name.replace(/\.[^.]+$/, '')),
        kind: 'scene' as const,
        body: imageMarkdown({ src: x.src, alt: '', caption: '', width: 100, placement: 'page' }),
        meta: {},
        children: [],
      })),
      notes: [],
      entries: [],
      files: [],
      labels: [],
      statuses: [],
      report: [],
    }
    const name = plan.title
    let entry = ''
    const added = await addImport(v, [plan], {
      at: place.at,
      // Images into a book with no chapter go into one of their own; on a part, at its end.
      as: place.as === 'tree' ? 'tree' : place.as,
      ...(place.side ? { side: place.side } : {}),
      ...(place.as === 'tree' ? { wrap: true } : {}),
      name,
      onEntry: (id) => (entry = id),
    })
    workspace.settleWords()
    workspace.touch()
    flash(added)
    notices.say({
      text: t('write.upload.illustrated', { name, n: made.length }, made.length),
      ms: 10_000,
      action: {
        label: t('write.upload.moveToPictures'),
        run: () => void moveToPictures(v, added, made),
      },
      also: { label: t('world.undo'), run: () => void undo(v, added, entry) },
    })
  }

  /**
   * Illustrations made pictures in World instead (D12): each image becomes a picture; the
   * illustrations go to the trash; an image file leaves the book's images when no other scene or
   * page shows it, and stays when one does.
   */
  async function moveToPictures(
    v: Vault,
    added: AddedImport,
    made: { src: string; name: string }[],
  ) {
    if (workspace.vault !== v || !workspace.world) return
    const list = await Promise.all(
      made.map(async (x) => ({ ...x, data: await v.fs.readBytes(x.src) })),
    )
    const gone = new Set(added.ids)
    await v.history.batch({ what: 'import', label: t('write.upload.moveToPictures') }, async () => {
      for (const id of [...added.ids].reverse()) if (v.node(id)) await v.trash(id)
    })
    await toPictures(list.map((x) => ({ name: x.name, read: async () => x.data })))
    const shown = await shownElsewhere(
      v,
      list.map((x) => x.src),
      gone,
    )
    // Through the trash, as every image the book stops showing leaves (never lose a file).
    for (const x of list)
      if (!shown.has(x.src)) await trashAside(v.fs, x.src, 'unused-image').catch(() => null)
    workspace.settleWords()
    workspace.touch()
  }

  function flash(added: AddedImport) {
    uploadFlash.value = new Set(added.ids)
    setTimeout(() => {
      if ([...uploadFlash.value].every((id) => added.ids.includes(id)))
        uploadFlash.value = new Set()
    }, 1600)
  }

  function tell(v: Vault, name: string, added: AddedImport, entry: string) {
    const parts = [
      added.chapters ? t('board.chapters', { n: added.chapters }, added.chapters) : '',
      added.scenes ? t('board.scenes', { n: added.scenes }, added.scenes) : '',
      added.pages ? t('write.upload.pageCount', { n: added.pages }, added.pages) : '',
    ].filter(Boolean)
    const what =
      parts.length > 1
        ? t('write.upload.and', { a: parts.slice(0, -1).join(', '), b: parts.at(-1)! })
        : (parts[0] ?? '')
    const first = added.first
    notices.say({
      text: t('write.upload.added', { name, what }),
      ms: 10_000,
      ...(first
        ? { action: { label: t('itemMenu.open'), run: () => askPage(first, 'scene') } }
        : {}),
      also: {
        label: t('world.undo'),
        run: () => void undo(v, added, entry),
      },
    })
  }

  async function undo(v: Vault, added: AddedImport, entry: string) {
    if (workspace.vault !== v) return
    if (entry) await undoHistory(v, entry)
    else for (const id of [...added.ids].reverse()) if (v.node(id)) await v.trash(id)
    workspace.settleWords()
    workspace.touch()
    notices.say({ text: t('write.upload.undone') })
  }

  return { take }
}

/** Which of `paths` a scene or page of the book still shows, `skip` aside. */
async function shownElsewhere(v: Vault, paths: string[], skip: Set<string>): Promise<Set<string>> {
  const shown = new Set<string>()
  const pages = bookPages(v)
  const nodes = [...v.scenes(v.manuscript), ...[...pages.front, ...pages.back].map((p) => p.node)]
  for (const n of nodes) {
    if (skip.has(n.id)) continue
    const body = await v
      .readScene(n.id)
      .then((d) => d.body)
      .catch(() => '')
    for (const p of paths) if (body.includes(p)) shown.add(p)
    if (shown.size === paths.length) break
  }
  return shown
}

/** Where the writer is, as the outline's props say it (a page before or after the story apart). */
export function hereOf(
  v: Vault | null,
  current?: string | null,
  chapter?: string | null,
  pageOn?: string | null,
): NewHere {
  const scene = current && v && !v.isMatter(current) ? current : null
  return { scene: chapter ? null : scene, folder: chapter ?? null, page: pageOn ?? null }
}

/** Where on the outline a file was dropped, from the row under the pointer. */
export function targetOf(el: Element | null): { target: UploadTarget; row: Element | null } {
  const page = el?.closest<HTMLElement>('[data-pages-side]')
  if (page) {
    const row = el?.closest<HTMLElement>('[data-id]')
    const side = page.dataset.pagesSide === 'back' ? 'back' : 'front'
    return {
      target: { kind: 'pages', side, ...(row?.dataset.id ? { after: row.dataset.id } : {}) },
      row: row ?? page,
    }
  }
  const scene = el?.closest<HTMLElement>('[data-scene]')
  if (scene?.dataset.scene)
    return { target: { kind: 'scene', id: scene.dataset.scene }, row: scene }
  const chapter = el?.closest<HTMLElement>('[data-chapter]')
  if (chapter?.dataset.chapter)
    return { target: { kind: 'chapter', id: chapter.dataset.chapter }, row: chapter }
  const part = el?.closest<HTMLElement>('[data-part]')
  if (part?.dataset.part) return { target: { kind: 'part', id: part.dataset.part }, row: part }
  return { target: { kind: 'here' }, row: null }
}

const hasFiles = (e: DragEvent) => !!e.dataTransfer && [...e.dataTransfer.types].includes('Files')

/**
 * Files dragged from the computer onto Write's outline: the row under the pointer lights, and the
 * drop brings them in there (`rows`), or where New would put them. The outline is a drop spot, so
 * the mist leaves it clear.
 */
export function useOutlineFileDrops(
  el: Ref<HTMLElement | undefined>,
  here: () => NewHere,
  rows: boolean,
) {
  const upload = useWriteUpload()
  const rights = useBoardRights()
  let lit: Element | null = null
  const light = (row: Element | null) => {
    if (lit === row) return
    lit?.classList.remove('file-over')
    lit = row
    row?.classList.add('file-over')
  }
  watchEffect((onCleanup) => {
    const node = el.value
    if (!node || !rights.value.any) return
    dropSpots.add(node)
    onCleanup(() => dropSpots.delete(node))
  })
  function over(e: DragEvent) {
    if (!hasFiles(e) || !rights.value.any) return
    e.preventDefault()
    e.stopPropagation()
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy'
    light(rows ? targetOf(e.target as Element).row : null)
  }
  function leave(e: DragEvent) {
    const to = e.relatedTarget as Node | null
    if (!to || !el.value?.contains(to)) light(null)
  }
  function drop(e: DragEvent) {
    if (!hasFiles(e) || !e.dataTransfer) return
    e.preventDefault()
    e.stopPropagation()
    light(null)
    if (!rights.value.any) return
    const target = rows ? targetOf(e.target as Element).target : ({ kind: 'here' } as const)
    // Read now, inside the drop: the browser lets go of what was dropped once it returns.
    const scanning = scanDrop(e.dataTransfer)
    void scanning.then((scan) => upload.take(scan, target, here()))
  }
  return { over, leave, drop }
}
