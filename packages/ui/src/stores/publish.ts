import {
  allStyles,
  authorOf,
  bibleDefaults,
  buildBook,
  checkEdition,
  compileEdition,
  DEFAULT_STYLE,
  deleteStyle as removeStyle,
  editionSettings,
  findStyle,
  bookOf,
  fontInfo,
  isScriptFormat,
  newEdition,
  projectFonts,
  PROJECT_FONTS,
  readBible,
  readBoxSet,
  readEditions,
  resetEditionSettings,
  saveEditionSettings,
  seriesContext,
  styleId,
  writeEditions,
  writeStyle,
  type Edition,
  type EditionInput,
  type EditionKind,
  type ExportCheck,
  type ElementId,
  type ElementStyle,
  type ExportStyle,
  type ProjectFont,
  type SeriesMember,
  type StyleEntry,
  type VaultFs,
  readOwn,
  imageReport,
  bookMarkers,
  kdpChecklist,
  presetSettings,
  PRESETS,
  readPublish,
  defaultSpelling,
  type CompileSettings,
  type ImageReport,
  type KdpCheck,
  type KdpFormat,
  type OwnAuthorDetails,
  type PresetId,
  type PublishInfo,
  type SeriesContext,
  type Spelling,
  freeFilePath,
  trashAside,
} from '@shiro/core'
import { exportParameters, runExport, type ExportHost, type ExtraTool } from '@shiro/ai'
import { defineStore } from 'pinia'
import { computed, ref, shallowRef, watch } from 'vue'
import { useBackend } from '../backend/types'
import {
  download,
  libraryFonts,
  outlineCsv,
  typstPdf,
  vaultZip,
  worldCsv,
  worldJson,
  type Compiled,
} from '../compile'
import { exportZip, uniqueName } from '../compile/export-zip'
import { projectsZip } from '../compile/projects-zip'
import { useEncryptionStore } from './encryption'
import { usePenNamesStore } from './pennames'
import { useWorkspaceStore } from './workspace'

const CUSTOM = {
  en: ' (custom)',
  fr: ' (perso)',
  de: ' (angepasst)',
  es: ' (personalizado)',
  hi: ' (कस्टम)',
  ja: '（カスタム）',
} as const

const COVER_TYPES = /^image\/(jpeg|png)$/

/**
 * Copies of the project, listed under the editions in Export: the whole project as a zip that
 * Import brings back, the World or Research as JSON or CSV, and the outline as CSV. Not editions:
 * nothing in them is compiled or designed.
 */
export const COPIES = ['zip', 'worldJson', 'worldCsv', 'outline'] as const
export type CopyId = (typeof COPIES)[number]
/** The kind of file each copy saves, for Export's button. */
export const COPY_FORMATS: Record<CopyId, string> = {
  zip: 'zip',
  worldJson: 'JSON',
  worldCsv: 'CSV',
  outline: 'CSV',
}

/**
 * Publish: the book's details (stored under `publish` in `.shiro/project.json`), the compile
 * preset and its settings (`.shiro/compile/<preset>.json`), and export.
 */
export const usePublishStore = defineStore('publish', () => {
  const workspace = useWorkspaceStore()
  const penNames = usePenNamesStore()
  const backend = useBackend()
  /** The book's editions (`.shiro/editions.json`), and the series' box sets and bibles. */
  const editions = ref<Edition[]>([])
  const seriesEditions = ref<Edition[]>([])
  /** The edition on the page. Shipped editions have their template's id. */
  const editionId = ref<string>('kdp-ebook')
  /** The copy on the Export page instead of an edition, when the writer picked one. */
  const copy = ref<CopyId | null>(null)
  const edition = computed<Edition>(
    () =>
      [...editions.value, ...seriesEditions.value].find((e) => e.id === editionId.value) ?? {
        id: editionId.value,
        kind: 'book',
        from: (PRESETS.includes(editionId.value as PresetId)
          ? editionId.value
          : 'kdp-ebook') as PresetId,
      },
  )
  /** Where the edition is kept: the book, or the series for box sets and bibles. */
  const level = computed<'book' | 'series'>(() =>
    seriesEditions.value.some((e) => e.id === editionId.value) ? 'series' : 'book',
  )
  /** The template the edition starts from; KDP's checklist and buttons read it. */
  const preset = computed<PresetId>(() => edition.value.from)
  /** Export styles: shipped, the series' and the book's. */
  const styles = shallowRef<StyleEntry[]>([])
  /** Fonts the writer imported into the book (`assets/fonts`). */
  const fonts = shallowRef<ProjectFont[]>([])
  const fontError = ref<'type' | 'licence' | null>(null)
  /** The Export page's tab, and the element picked in the preview or the Design tab (4C). */
  const tab = ref<'content' | 'design' | 'matter'>('content')
  const element = ref<ElementId | null>(null)
  /** The checks before export for this edition (X2), read again as it changes. */
  const checks = shallowRef<ExportCheck[]>([])
  const settings = ref<CompileSettings>(presetSettings('kdp-ebook', 'en'))
  const info = ref<PublishInfo>({})
  const cover = shallowRef<{ url: string; width: number; height: number } | null>(null)
  /** Why the last cover upload or read failed: not a JPEG or PNG, not saved, not readable. */
  const coverError = ref<'type' | 'save' | 'unreadable' | null>(null)
  const coverBusy = ref(false)
  /** The cover just taken off the book, kept for Undo. Its file stays in the project. */
  const coverRemoved = ref<string | null>(null)
  const busy = ref(false)
  const error = ref<string | null>(null)
  /** The last export: file name, where it went (desktop), and pages for print. */
  const last = ref<{ name: string; path: string | null; pages?: number } | null>(null)
  /** Pages of the last print compile, per preset, for the KDP checklist. */
  const printPages = ref<Partial<Record<PresetId, number>>>({})
  /** Ticks whenever settings change, for the preview. */
  const version = ref(0)

  const lang = computed(() => workspace.vault?.project.language ?? 'en')

  /** Who the book's author is (docs/pen-names): its pen name, with what it sets for itself. */
  const author = computed(() => authorOf(info.value, lang.value))
  /** The book's pen name in the writer's list, or null when it is not there. */
  const penName = computed(() => penNames.get(author.value.penName))

  /**
   * Gives the book a pen name from the writer's list. The series' own pen name is taken from the
   * series; any other is this book's own choice.
   */
  async function choosePenName(id: string) {
    const v = workspace.vault
    const p = penNames.get(id)
    if (!v || !p) return
    await penNames.applyTo(v, p, workspace.series?.file.penName !== id, workspace.currentId)
  }

  /** Makes a pen name with this name and gives it to the book. */
  async function newPenName(name: string) {
    const p = penNames.create(name)
    await choosePenName(p.id)
    return p
  }

  /** What the book sets for itself in place of its pen name's: undefined goes back to it. */
  async function saveOwn(patch: Partial<OwnAuthorDetails>) {
    const next: Record<string, unknown> = { ...readOwn(info.value.own), ...patch }
    for (const [k, v] of Object.entries(next)) if (v === undefined) delete next[k]
    const own = readOwn(next)
    await saveInfo({ own: Object.keys(own).length ? own : undefined })
  }

  async function load() {
    const v = workspace.vault
    if (!v) return
    info.value = { ...readPublish(v.project) }
    await loadEditions()
    const saved = (v.project.publish as { preset?: string } | undefined)?.preset
    const known = saved && [...editions.value, ...seriesEditions.value].some((e) => e.id === saved)
    // Else the first edition the book shows: a script's are the script presets, not KDP's.
    await choose(known ? saved : (editions.value.find((e) => !e.hidden)?.id ?? 'kdp-ebook'), false)
    coverRemoved.value = null
    await loadCover()
  }

  /** The series' folder, for its editions and styles. */
  const seriesFs = (): VaultFs | null => workspace.series?.fs ?? null

  async function loadEditions() {
    const v = workspace.vault
    if (!v) return
    // A screenplay or a stage play ships as a script: industry PDF, Final Draft, Fountain, Word.
    const script = isScriptFormat(bookOf(v.project, v.series).format)
    editions.value = await readEditions(v.fs, 'book', script)
    const sfs = seriesFs()
    seriesEditions.value = sfs ? await readEditions(sfs, 'series') : []
    styles.value = await allStyles(v.fs, sfs)
    fonts.value = await projectFonts(v.fs).catch(() => [])
  }

  const fsFor = (lvl: 'book' | 'series') =>
    lvl === 'series' ? (seriesFs() ?? workspace.vault!.fs) : workspace.vault!.fs

  /** Opens an edition: its settings, with the series' back matter. */
  async function choose(id: string, remember = true) {
    const v = workspace.vault
    if (!v) return
    copy.value = null
    editionId.value = id
    settings.value = seriesBack(
      await editionSettings(fsFor(level.value), edition.value, v.project.language),
    )
    version.value++
    if (remember) await saveInfo({ preset: id } as Partial<PublishInfo>)
  }

  /** The style the edition is dressed in. */
  const style = computed<StyleEntry>(() =>
    styles.value.length
      ? findStyle(styles.value, settings.value.style)
      : {
          style: {
            id: DEFAULT_STYLE,
            name: 'Classic',
            fonts: { heading: 'EB Garamond', body: 'EB Garamond' },
            opening: 'classic',
          },
          home: 'builtin',
        },
  )

  /** The series' books on this device, in reading order, with their number in the series. */
  function seriesMembers(): SeriesMember[] {
    const s = workspace.series
    const v = workspace.vault
    if (!s || !v) return v ? [{ vault: v, number: 1 }] : []
    const others = new Map(workspace.storyVaults().map((x) => [x.project.id, x]))
    const out: SeriesMember[] = []
    let n = 0
    for (const m of s.members) {
      if (m.kind !== 'book') continue
      n++
      const bv = m.id === workspace.currentId ? v : m.id ? others.get(m.id) : undefined
      if (bv) out.push({ vault: bv, number: n })
    }
    return out
  }

  /** Everything compile needs for an edition. */
  function editionInput(
    e: Edition = edition.value,
    s: CompileSettings = settings.value,
  ): EditionInput {
    const v = workspace.vault!
    const sfs = seriesFs()
    return {
      vault: v,
      world: workspace.world,
      publish: info.value,
      series: series.value,
      edition: e,
      settings: s,
      style: findStyle(styles.value, s.style).style,
      seriesFs: sfs,
      ...(workspace.series ? { members: seriesMembers() } : {}),
    }
  }

  // ------------------------------------------------------------ editions

  async function saveList(lvl: 'book' | 'series') {
    const v = workspace.vault
    if (!v) return
    await writeEditions(fsFor(lvl), lvl === 'series' ? seriesEditions.value : editions.value)
  }

  /** Changes the edition itself: its name, stores, box set or bible. */
  async function updateEdition(patch: Partial<Edition>) {
    const lvl = level.value
    const list = lvl === 'series' ? seriesEditions : editions
    const cur = edition.value
    const next: Edition = { ...cur, ...patch }
    if (next.boxSet) next.boxSet = readBoxSet(next.boxSet)
    if (next.bible) next.bible = readBible(next.bible)
    const has = list.value.some((e) => e.id === cur.id)
    list.value = has ? list.value.map((e) => (e.id === cur.id ? next : e)) : [...list.value, next]
    await saveList(lvl)
    version.value++
  }

  /** A new edition from a template, or a box set or bible for the series; it opens. */
  async function createEdition(kind: EditionKind, from: PresetId, name?: string) {
    const v = workspace.vault
    if (!v) return
    const e = newEdition(kind, from, name ? { name } : {})
    if (kind === 'bible') e.bible = bibleDefaults('editor')
    const lvl = kind === 'book' || !workspace.series ? 'book' : 'series'
    const list = lvl === 'series' ? seriesEditions : editions
    list.value = [...list.value, e]
    await saveList(lvl)
    await choose(e.id)
    return e
  }

  /** A copy of the edition, its settings with it. */
  async function duplicateEdition() {
    const cur = edition.value
    const keep = settings.value
    const e = await createEdition(cur.kind, cur.from, `${cur.name ?? ''}`.trim() || undefined)
    if (!e) return
    await updateEdition({
      ...(cur.stores ? { stores: cur.stores } : {}),
      ...(cur.boxSet ? { boxSet: cur.boxSet } : {}),
      ...(cur.bible ? { bible: cur.bible } : {}),
    })
    update(keep)
  }

  /** Deletes the writer's edition; a shipped one only leaves the list. */
  async function deleteEdition(id = editionId.value) {
    const v = workspace.vault
    if (!v) return
    const lvl = seriesEditions.value.some((e) => e.id === id) ? 'series' : 'book'
    const list = lvl === 'series' ? seriesEditions : editions
    const e = list.value.find((x) => x.id === id)
    if (!e) return
    if (PRESETS.includes(id as PresetId))
      list.value = list.value.map((x) => (x.id === id ? { ...x, hidden: true } : x))
    else {
      list.value = list.value.filter((x) => x.id !== id)
      await resetEditionSettings(fsFor(lvl), e)
    }
    await saveList(lvl)
    if (id === editionId.value)
      await choose(editions.value.find((x) => !x.hidden)?.id ?? 'kdp-ebook')
  }

  /** Brings a shipped edition back to the list. */
  async function restoreEdition(id: string) {
    editions.value = editions.value.map((x) => {
      if (x.id !== id) return x
      const back = { ...x }
      delete back.hidden
      return back
    })
    await saveList('book')
    await choose(id)
  }

  // ------------------------------------------------------------ styles

  /** Dresses the edition in a style. */
  function chooseStyle(id: string) {
    update({ style: id })
  }

  /**
   * Changes the edition's style. A shipped style is never changed: the first change makes the
   * writer's copy, kept in the series when there is one so every book can wear it.
   */
  async function changeStyle(patch: Partial<ExportStyle>) {
    const v = workspace.vault
    if (!v) return
    const cur = style.value
    let next: ExportStyle = { ...cur.style, ...patch }
    const home = styleHome()
    if (cur.home === 'builtin') {
      const name = `${cur.style.name}${CUSTOM[pubLang()]}`
      next = {
        ...next,
        name,
        id: styleId(
          name,
          styles.value.map((x) => x.style.id),
        ),
      }
      delete next.gallery
    }
    await writeStyle(home === 'series' ? fsFor('series') : v.fs, next)
    styles.value = await allStyles(v.fs, seriesFs())
    if (next.id !== settings.value.style) update({ style: next.id })
    else version.value++
  }

  /** Where the style's changes go: the writer's copy of a shipped style goes to the series. */
  const styleHome = () =>
    style.value.home === 'builtin' ? (workspace.series ? 'series' : 'book') : style.value.home

  /** Changes one element of the style (the theme builder); null takes it back to the style's. */
  async function changeElement(id: ElementId, patch: Partial<ElementStyle> | null) {
    const els = { ...(style.value.style.elements ?? {}) }
    if (patch === null) delete els[id]
    else {
      const next: Record<string, unknown> = { ...(els[id] ?? {}), ...patch }
      for (const [k, val] of Object.entries(next)) if (val === undefined) delete next[k]
      els[id] = next as ElementStyle
    }
    await changeStyle({ elements: els })
  }

  /** Copies an image into the style's folder and sets it above every chapter; null removes it. */
  async function setHeadingImage(file: File | null) {
    const v = workspace.vault
    if (!v) return
    if (!file) return changeStyle({ headingImage: undefined })
    const home = styleHome()
    const fs = home === 'series' ? fsFor('series') : v.fs
    // A free name: another style may use the image of that name.
    const path = await freeFilePath(
      fs,
      `assets/style/${file.name.replace(/[\\/:*?"<>|\s]+/g, '-')}`,
    )
    await fs.mkdir('assets/style')
    await fs.writeBytes(path, new Uint8Array(await file.arrayBuffer()))
    await changeStyle({ headingImage: home === 'series' ? `series:${path}` : path })
  }

  /** A box set's cover, copied into the series' folder. */
  async function setBoxSetCover(file: File | null) {
    const cur = edition.value
    if (cur.kind !== 'box-set' || !cur.boxSet) return
    if (!file) {
      const rest = { ...cur.boxSet }
      delete rest.cover
      return updateEdition({ boxSet: rest })
    }
    const fs = fsFor('series')
    const ext = /png$/i.test(file.name) ? 'png' : 'jpg'
    const path = `assets/${cur.id}-cover.${ext}`
    await fs.mkdir('assets')
    if (cur.boxSet.cover) await trashAside(fs, cur.boxSet.cover, 'cover-replaced')
    await trashAside(fs, path, 'cover-replaced')
    await fs.writeBytes(path, new Uint8Array(await file.arrayBuffer()))
    await updateEdition({ boxSet: { ...cur.boxSet, cover: path } })
  }

  /** Saves a style of the writer's (a new one, or one installed from the gallery). */
  async function saveStyle(
    st: ExportStyle,
    where: 'book' | 'series' = workspace.series ? 'series' : 'book',
  ) {
    const v = workspace.vault
    if (!v) return
    await writeStyle(fsFor(where), st)
    styles.value = await allStyles(v.fs, seriesFs())
  }

  async function renameStyle(name: string) {
    if (style.value.home === 'builtin' || !name.trim()) return
    await changeStyle({ name: name.trim() })
  }

  async function deleteStyle(id: string) {
    const v = workspace.vault
    const entry = styles.value.find((x) => x.style.id === id && x.home !== 'builtin')
    if (!v || !entry) return
    await removeStyle(entry.home === 'series' ? fsFor('series') : v.fs, id)
    styles.value = await allStyles(v.fs, seriesFs())
    if (settings.value.style === id) update({ style: DEFAULT_STYLE })
  }

  /** Copies a TTF or OTF into the book's fonts, after reading its licence. */
  async function importFont(file: File): Promise<string | null> {
    const v = workspace.vault
    fontError.value = null
    if (!v) return null
    if (!/\.(ttf|otf)$/i.test(file.name)) {
      fontError.value = 'type'
      return null
    }
    const data = new Uint8Array(await file.arrayBuffer())
    const info = fontInfo(data)
    if (!info) {
      fontError.value = 'type'
      return null
    }
    if (info.embedding === 'restricted') {
      fontError.value = 'licence'
      return null
    }
    await v.fs.mkdir(PROJECT_FONTS)
    const fontPath = `${PROJECT_FONTS}/${file.name.replace(/[\\/:*?"<>|]/g, '_')}`
    // A font added again under its name replaces the one before, which goes to the trash.
    await trashAside(v.fs, fontPath, 'font-replaced')
    await v.fs.writeBytes(fontPath, data)
    fonts.value = await projectFonts(v.fs).catch(() => [])
    version.value++
    return info.family
  }

  const pubLang = () => workspace.vault?.project.language ?? 'en'

  /** In a series, the series decides the shared back matter (Publish › Series). */
  function seriesBack(s: CompileSettings): CompileSettings {
    const b = workspace.series?.file.backMatter
    if (!b) return s
    return {
      ...s,
      back: {
        ...s.back,
        alsoBy: b.alsoBy,
        readingOrder: b.readingOrder,
        ...(b.newsletter !== undefined ? { newsletter: b.newsletter } : {}),
        ...(b.teaser !== undefined ? { teaser: b.teaser } : {}),
      },
    }
  }

  let saveTimer: ReturnType<typeof setTimeout> | null = null
  /** Changes this edition's settings; they are saved a moment later. */
  function update(patch: Partial<CompileSettings>) {
    settings.value = { ...settings.value, ...patch }
    version.value++
    if (saveTimer) clearTimeout(saveTimer)
    saveTimer = setTimeout(() => void saveSettings(), 400)
  }

  async function saveSettings() {
    const v = workspace.vault
    if (!v) return
    // Only what differs from the template is stored.
    await saveEditionSettings(fsFor(level.value), edition.value, settings.value, v.project.language)
  }

  async function reset() {
    const v = workspace.vault
    if (!v) return
    await resetEditionSettings(fsFor(level.value), edition.value)
    settings.value = seriesBack(presetSettings(edition.value.from, v.project.language))
    version.value++
  }

  async function saveInfo(patch: Partial<PublishInfo>) {
    const v = workspace.vault
    if (!v) return
    // From what is saved: the pen name's copy may have been written since the details were read.
    info.value = { ...readPublish(v.project), ...patch }
    for (const [k, val] of Object.entries(info.value))
      if (val === undefined || val === '') delete info.value[k]
    savingInfo++
    try {
      await v.saveProject({ publish: { ...info.value } })
    } finally {
      savingInfo--
    }
    version.value++
  }
  /** Saves of the details under way: what they hold is ahead of the project until they end. */
  let savingInfo = 0

  /**
   * Project fields shown in Details: title, type, language and spelling live at the top of
   * project.json. A new language starts from its own default spelling.
   */
  async function saveProject(patch: {
    title?: string
    language?: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'
    spelling?: Spelling
  }) {
    const v = workspace.vault
    if (!v) return
    const relanguaged = patch.language && patch.language !== v.project.language
    await v.saveProject({
      ...patch,
      ...(relanguaged && !patch.spelling ? { spelling: defaultSpelling(patch.language!) } : {}),
    })
    workspace.touch()
    version.value++
  }

  async function loadCover() {
    if (cover.value) URL.revokeObjectURL(cover.value.url)
    cover.value = null
    coverError.value = null
    const v = workspace.vault
    const path = info.value.cover
    if (!v || !path) return
    let url: string | null = null
    try {
      const data = await v.fs.readBytes(path)
      url = URL.createObjectURL(
        new Blob([data as BlobPart], { type: /\.png$/i.test(path) ? 'image/png' : 'image/jpeg' }),
      )
      const img = new Image()
      img.src = url
      await img.decode()
      cover.value = { url, width: img.naturalWidth, height: img.naturalHeight }
    } catch {
      if (url) URL.revokeObjectURL(url)
      coverError.value = 'unreadable'
    }
  }

  /** Copies the picked image to `assets/cover.<ext>` in the project; it travels with it. */
  async function setCover(file: File) {
    const v = workspace.vault
    if (!v) return
    coverError.value = null
    if (!COVER_TYPES.test(file.type) && !/\.(png|jpe?g)$/i.test(file.name)) {
      coverError.value = 'type'
      return
    }
    const ext = /png$/i.test(file.type) || /\.png$/i.test(file.name) ? 'png' : 'jpg'
    const path = `assets/cover.${ext}`
    const old = info.value.cover
    coverBusy.value = true
    coverRemoved.value = null
    try {
      await v.fs.mkdir('assets')
      // The cover before goes to the trash, with what was at the new place: never overwritten.
      if (old) await trashAside(v.fs, old, 'cover-replaced')
      if (old !== path) await trashAside(v.fs, path, 'cover-replaced')
      await v.fs.writeBytes(path, new Uint8Array(await file.arrayBuffer()))
      await saveInfo({ cover: path })
    } catch {
      coverError.value = 'save'
      return
    } finally {
      coverBusy.value = false
    }
    await loadCover()
  }

  /**
   * Takes the cover off the book. Only the link goes: the image file stays where it is in the
   * project, so Undo puts it back and nothing the writer brought in is ever deleted from here.
   */
  async function removeCover() {
    const old = info.value.cover
    if (!old) return
    await saveInfo({ cover: undefined })
    coverRemoved.value = old
    await loadCover()
  }

  /** Puts back the cover just removed. */
  async function undoRemoveCover() {
    const path = coverRemoved.value
    if (!path) return
    coverRemoved.value = null
    await saveInfo({ cover: path })
    await loadCover()
  }

  /** The book's place in its series, for the series line and back matter, with store links. */
  const series = computed<SeriesContext | null>(() => {
    void version.value
    void workspace.version
    const s = workspace.series
    if (!s) return null
    const books = s.members.filter((m) => m.kind === 'book')
    const opened = new Map(seriesMembers().map((m) => [m.number, m.vault]))
    const ctx = seriesContext(
      s.file.name,
      seriesMembers(),
      workspace.vault?.project.id ?? null,
      s.file.numbering !== 'none',
    )
    // Books not on this device keep their place, by title.
    return {
      ...ctx,
      ...(workspace.bookIndex && s.file.numbering !== 'none'
        ? { number: workspace.bookIndex }
        : {}),
      books: books.map((b, i) => {
        const v = opened.get(i + 1)
        const own = v ? ctx.books.find((x) => x.number === i + 1) : undefined
        const cur = b.id === workspace.currentId
        const p = cur ? info.value : undefined
        return {
          ...(own ?? {}),
          title: b.title,
          number: i + 1,
          current: cur,
          ...(p?.stores ? { links: p.stores } : {}),
          ...(p?.description ? { description: p.description } : {}),
        }
      }),
    }
  })

  /** The book's images as print sees them, for the checklist; read again as the book changes. */
  const images = shallowRef<ImageReport | null>(null)
  let imageRun = 0
  watch(
    () => [version.value, workspace.version, workspace.vault, preset.value] as const,
    () => {
      const v = workspace.vault
      const mine = ++imageRun
      if (!v) return
      const binding = preset.value === 'kdp-hardcover' ? 'kdp-hardcover' : 'kdp-paperback'
      const s =
        preset.value === binding ? settings.value : presetSettings(binding, v.project.language)
      void imageReport(
        buildBook({ vault: v, settings: s, publish: info.value, series: series.value }),
        v.fs,
        s.trim,
      ).then((r) => {
        if (mine === imageRun) images.value = r
      })
    },
    { immediate: true },
  )

  /**
   * TK placeholders, highlights and open suggestions left in what the book compiles, scene by
   * scene, for the checklist and the warning before export.
   */
  const markersLeft = computed(() => {
    void version.value
    void workspace.version
    void workspace.textChange
    const v = workspace.vault
    return v ? bookMarkers(v, { compiled: { exclude: settings.value.exclude } }) : []
  })

  /** The KDP format the book is set for: the edition's, else the Kindle ebook. */
  const kdpFormat = computed<KdpFormat>(() =>
    preset.value === 'kdp-hardcover'
      ? 'hardcover'
      : preset.value === 'kdp-paperback'
        ? 'paperback'
        : 'ebook',
  )

  /** KDP's checklist for each of its formats, in the order of its upload form. */
  const kdpChecks = computed<Record<KdpFormat, KdpCheck[]>>(() => {
    void version.value
    const v = workspace.vault
    if (!v) return { ebook: [], paperback: [], hardcover: [] }
    const base = {
      title: v.project.title,
      language: v.project.language,
      publish: info.value,
      cover: cover.value,
      toc: presetSettings('kdp-ebook', v.project.language).front.toc,
      series: series.value,
      images: images.value,
      markers: markersLeft.value.reduce((n, sc) => n + sc.markers.length, 0),
    }
    const print = (binding: 'paperback' | 'hardcover') => {
      const id = binding === 'hardcover' ? 'kdp-hardcover' : 'kdp-paperback'
      return kdpChecklist({
        ...base,
        print: {
          trim:
            preset.value === id ? settings.value.trim : presetSettings(id, v.project.language).trim,
          pages: printPages.value[id] ?? null,
          binding,
        },
      })
    }
    return {
      ebook: kdpChecklist(base),
      paperback: print('paperback'),
      hardcover: print('hardcover'),
    }
  })

  /** A cloud project's finished compile, for the writer's `compile.finished` webhooks. */
  function reportCompile(out: Compiled) {
    const cloud = backend.cloud
    const id = workspace.currentId
    if (!cloud || !id) return
    // Not for an encrypted book (Cloud.compiled): the file's name holds its title.
    void cloud
      .compiled(id, {
        preset: preset.value,
        format: settings.value.format,
        name: out.name,
        ...(out.pages ? { pages: out.pages } : {}),
      })
      .catch(() => undefined)
  }

  /**
   * Saves exported files where the writer chooses: one file as itself, several (one per store,
   * Export all) in one zip, since a folder can only take text.
   */
  async function saveFiles(files: Compiled[], zipName: string): Promise<string | null | false> {
    const one = files.length === 1 ? files[0]! : null
    const name = one ? one.name : zipName
    const data = one ? one.data : exportZip(files)
    if (backend.saveFile) return (await backend.saveFile(name, data)) ?? false
    download(name, data, one ? one.mime : 'application/zip')
    return null
  }

  /** Compiles an edition (one file, or one per store) for saving. */
  async function compileOne(e: Edition, s: CompileSettings, snapshotName?: string) {
    return compileEdition(editionInput(e, s), {
      ...(snapshotName ? { snapshot: snapshotName } : {}),
      typstPdf,
      fonts: libraryFonts,
    })
  }

  /** Compiles this edition and saves it where the writer chooses. */
  async function exportBook(snapshotName: string): Promise<Compiled | null> {
    const v = workspace.vault
    if (!v || busy.value) return null
    busy.value = true
    error.value = null
    try {
      const files = await compileOne(edition.value, settings.value, snapshotName)
      const out = files[0]!
      if (out.pages) printPages.value = { ...printPages.value, [preset.value]: out.pages }
      const path = await saveFiles(files, `${v.project.title} (${editionName(edition.value)}).zip`)
      if (path === false) return null
      last.value = {
        name: files.length > 1 ? files.map((f) => f.name).join(', ') : out.name,
        path,
        ...(out.pages ? { pages: out.pages } : {}),
      }
      reportCompile(out)
      return out
    } catch (e) {
      error.value = String((e as Error).message ?? e)
      return null
    } finally {
      busy.value = false
    }
  }

  /**
   * Saves a copy of the project. The whole project is the Markdown folder with everything Shiro
   * keeps; a book of a series goes inside the series' folder with its World, as Home exports it,
   * so Import brings the book back with its World. `names` gives the files the book's own words:
   * what it calls its World, and the Board.
   */
  async function exportCopy(
    id: CopyId,
    names: { notebook: string; board: string },
  ): Promise<boolean> {
    const v = workspace.vault
    if (!v || busy.value) return false
    const w = workspace.world
    if ((id === 'worldJson' || id === 'worldCsv') && !w) return false
    busy.value = true
    error.value = null
    try {
      const title = v.project.title.replace(/[\\/:*?"<>|]/g, ' ').trim() || 'Book'
      const enc = (x: string) => new TextEncoder().encode(x)
      let file: Compiled
      switch (id) {
        case 'zip': {
          const p = workspace.current
          const data =
            p?.series && workspace.currentId && backend.groups
              ? await projectsZip(backend, [{ ...p, id: workspace.currentId }])
              : await vaultZip(v.fs, title)
          file = { name: `${title}.zip`, data, mime: 'application/zip' }
          break
        }
        case 'worldJson':
          file = {
            name: `${title} ${names.notebook}.json`,
            data: enc(worldJson(w!)),
            mime: 'application/json',
          }
          break
        case 'worldCsv':
          file = {
            name: `${title} ${names.notebook}.csv`,
            data: enc(worldCsv(w!)),
            mime: 'text/csv',
          }
          break
        case 'outline':
          file = { name: `${title} ${names.board}.csv`, data: enc(outlineCsv(v)), mime: 'text/csv' }
          break
      }
      const path = await saveFiles([file], file.name)
      if (path === false) return false
      last.value = { name: file.name, path }
      return true
    } catch (e) {
      error.value = String((e as Error).message ?? e)
      return false
    } finally {
      busy.value = false
    }
  }

  /** What failed in the last Export all, by edition name. */
  const failed = ref<{ name: string; error: string }[]>([])

  /** Export all (X1): every edition on the list, in one zip. */
  async function exportAll(snapshotName: string): Promise<number> {
    const v = workspace.vault
    if (!v || busy.value) return 0
    busy.value = true
    error.value = null
    failed.value = []
    try {
      const files: Compiled[] = []
      let snap: string | undefined = snapshotName
      for (const e of [...editions.value, ...seriesEditions.value]) {
        if (e.hidden) continue
        const lvl = seriesEditions.value.includes(e) ? 'series' : 'book'
        try {
          const s = seriesBack(await editionSettings(fsFor(lvl), e, v.project.language))
          const out = await compileOne(e, s, snap)
          snap = undefined
          // Two editions in the same format would share a name: the edition's name tells them apart.
          for (const f of out) {
            const taken = new Set(files.map((x) => x.name))
            files.push({ ...f, name: uniqueName(f.name, taken, editionName(e)) })
          }
        } catch (err) {
          failed.value = [
            ...failed.value,
            { name: editionName(e), error: String((err as Error).message ?? err) },
          ]
        }
      }
      if (!files.length) return 0
      const path = await saveFiles(files, `${v.project.title} (${files.length}).zip`)
      if (path === false) return 0
      last.value = { name: files.map((f) => f.name).join(', '), path }
      return files.length
    } finally {
      busy.value = false
    }
  }

  /** An edition's name as the list shows it, in the book's language. */
  const editionNames = ref<(e: Edition) => string>((e) => e.name ?? e.from)
  const editionName = (e: Edition) => editionNames.value(e)

  // ------------------------------------------------------------ checks before export (X2)
  let checkRun = 0
  watch(
    () => [version.value, workspace.version, editionId.value, styles.value, fonts.value] as const,
    () => {
      const v = workspace.vault
      const mine = ++checkRun
      if (!v) return
      setTimeout(() => {
        if (mine !== checkRun) return
        void checkEdition(editionInput(), {
          fonts: libraryFonts,
          markers: markersLeft.value.reduce((n, sc) => n + sc.markers.length, 0),
          pages: printPages.value[preset.value] ?? null,
        })
          .then((r) => {
            if (mine === checkRun) checks.value = r
          })
          .catch(() => {
            if (mine === checkRun) checks.value = []
          })
      }, 300)
    },
  )

  // ------------------------------------------------------------ Shiro's export tool

  /** Chat Shiro's export tool: every option of this page, and exporting on request. */
  function exportHost(): ExportHost {
    return {
      async book() {
        const { useShiroStore } = await import('./shiro')
        const b = useShiroStore().book()
        if (!b) throw new Error('Open a project first.')
        return b
      },
      series: async () =>
        workspace.series
          ? {
              name: workspace.series.file.name,
              fs: workspace.series.fs,
              members: seriesMembers(),
              numbered: workspace.series.file.numbering !== 'none',
              ...(workspace.series.file.backMatter
                ? { backMatter: workspace.series.file.backMatter }
                : {}),
            }
          : null,
      fonts: libraryFonts,
      typstPdf,
      async save(files) {
        if (!files.length) return []
        const path = await saveFiles(
          files,
          `${workspace.vault?.project.title ?? 'Book'} (${files.length}).zip`,
        )
        if (path === false) return files.map(() => null)
        const where = path ?? 'Downloads'
        return files.map(() => where)
      },
      changed: () => {
        void reload()
      },
    }
  }

  /** Reads editions, styles and fonts again, after Shiro or the writer changed them. */
  async function reload() {
    const v = workspace.vault
    if (!v) return
    info.value = { ...readPublish(v.project) }
    await loadEditions()
    await choose(editionId.value, false)
  }

  function chatTools(): ExtraTool[] {
    if (!workspace.vault) return []
    return [
      {
        spec: {
          name: 'export',
          description: `Export the book (Publish › Export): its editions (ebook, paperback, hardcover, Word, box sets, series bibles), their settings and stores (one EPUB per store with its links when you name the stores; otherwise an ebook exports as one EPUB), export styles (fonts, chapter openings, ornaments, heading images, every element's font, size and spacing), checks before export, and exporting one edition or all. Start with action "list". Export only when the writer asks for a file.`,
          parameters: exportParameters(),
        },
        source: 'Shiro',
        readOnly: false,
        async run(input) {
          const r = await runExport(exportHost(), input)
          if (r.isError) throw new Error(r.text)
          return r.text
        },
      },
    ]
  }

  /**
   * Send to Kindle through Cloud: the Kindle ebook preset, emailed to the writer's Kindle
   * address. Resolves with the address; throws the Cloud error when it could not be sent.
   */
  /** The book's EPUB, built on this device from its ebook edition, for a copy to give. */
  async function ebook(snapshotName: string): Promise<{ data: Uint8Array; name: string } | null> {
    const v = workspace.vault
    if (!v) return null
    const edition = editions.value.find((e) => e.id === 'kdp-ebook') ?? {
      id: 'kdp-ebook',
      kind: 'book' as const,
      from: 'kdp-ebook' as const,
    }
    const s = seriesBack(await editionSettings(v.fs, edition, v.project.language))
    const [out] = await compileEdition(editionInput({ ...edition, stores: [] }, s), {
      snapshot: snapshotName,
      typstPdf,
      fonts: libraryFonts,
    })
    return out ? { data: out.data, name: out.name } : null
  }

  async function sendToKindle(snapshotName: string): Promise<string | null> {
    const v = workspace.vault
    const cloud = backend.cloud
    if (!v || !cloud || busy.value) return null
    // The book goes through Shiro Cloud readable on its way to the Kindle: an encrypted book
    // says so once first.
    if (!(await useEncryptionStore().mayShare())) return null
    busy.value = true
    try {
      const kindle = editions.value.find((e) => e.id === 'kdp-ebook') ?? {
        id: 'kdp-ebook',
        kind: 'book' as const,
        from: 'kdp-ebook' as const,
      }
      const s = seriesBack(await editionSettings(v.fs, kindle, v.project.language))
      const [out] = await compileEdition(editionInput({ ...kindle, stores: [] }, s), {
        snapshot: snapshotName,
        typstPdf,
        fonts: libraryFonts,
      })
      if (!out) return null
      return (await cloud.api.sendToKindle(out.data, out.name)).to
    } finally {
      busy.value = false
    }
  }

  // The book's copy of its pen name was written: read the details again.
  watch(
    () => penNames.bookVersion,
    () => {
      const v = workspace.vault
      if (!v) return
      info.value = { ...readPublish(v.project) }
      version.value++
    },
  )

  // The details were written from elsewhere in the book: a dedication or an epigraph typed on
  // its page in Write is Details' too (`Vault.mirrorToDetails`), saved with the page. Details
  // showed the one read when the book opened, "Add Dedication" over a dedication just written.
  watch(
    () => workspace.version,
    () => {
      const v = workspace.vault
      if (!v || savingInfo) return
      const now = readPublish(v.project)
      if (JSON.stringify(now) === JSON.stringify(info.value)) return
      info.value = { ...now }
      version.value++
    },
  )

  watch(
    () => workspace.series?.file.backMatter,
    () => {
      settings.value = seriesBack(settings.value)
      version.value++
    },
  )

  // A local project's cover replaced outside Shiro, in Finder or Explorer.
  watch(
    () => workspace.externalChange,
    () => void loadCover(),
  )

  watch(
    () => workspace.vault,
    (v) => {
      last.value = null
      error.value = null
      printPages.value = {}
      if (v) void load()
    },
    { immediate: true },
  )

  // Another device or Shiro changed the series' styles or editions.
  watch(
    () => workspace.series?.fs,
    () => void reload(),
  )

  return {
    preset,
    editions,
    seriesEditions,
    editionId,
    edition,
    copy,
    exportCopy,
    level,
    styles,
    style,
    fonts,
    fontError,
    checks,
    failed,
    editionNames,
    editionName,
    chooseStyle,
    changeElement,
    setHeadingImage,
    setBoxSetCover,
    tab,
    element,
    changeStyle,
    saveStyle,
    renameStyle,
    deleteStyle,
    importFont,
    updateEdition,
    createEdition,
    duplicateEdition,
    deleteEdition,
    restoreEdition,
    exportAll,
    editionInput,
    seriesMembers,
    chatTools,
    exportHost,
    reload,
    settings,
    info,
    author,
    penName,
    cover,
    coverError,
    coverBusy,
    busy,
    error,
    last,
    version,
    lang,
    series,
    kdpFormat,
    kdpChecks,
    markersLeft,
    printPages,
    choose,
    update,
    reset,
    saveInfo,
    saveOwn,
    choosePenName,
    newPenName,
    saveProject,
    setCover,
    removeCover,
    undoRemoveCover,
    coverRemoved,
    exportBook,
    sendToKindle,
    ebook,
  }
})
