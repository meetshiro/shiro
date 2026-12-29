import {
  bookOf,
  builtinStructures,
  defaultChapterTemplate,
  defaultEntryTemplate,
  defaultNoteTemplate,
  defaultSceneTemplate,
  setFolderTemplate,
  takeTemplate,
  templateAction,
  templateGroups,
  type CastRole,
  type KindId,
  type TemplateGroups,
  builtinTemplates,
  mergeStructures,
  mergeTemplates,
  pluginStructures,
  readPluginTemplates,
  readOwnTemplates,
  type AvailableStructure,
  type AvailableTemplate,
  type BookStructure,
  type EntryTemplate,
  type ItemTemplate,
  type BookTemplate,
  type ChapterTemplate,
  type RefusedTemplate,
  type SceneStructure,
  type TextTemplate,
} from '@shiro/core'
import { defineStore } from 'pinia'
import { computed, ref, shallowRef, watch } from 'vue'
import { usePluginsStore, type InstalledPlugin } from './plugins'
import { useWorkspaceStore } from './workspace'

/**
 * Templates (docs/templates): what creates a project, a scene, a World entry or a note once. The
 * open project's own (`Templates/`), its plugins', then Shiro's own; for New project, with no
 * project open, the plugins in the writer's library and Shiro's own. A template with a problem,
 * such as a variable Shiro does not know, is never offered: it is kept in `refused` with its
 * problems, for the writer to see what to fix.
 */
export const useTemplatesStore = defineStore('templates', () => {
  const workspace = useWorkspaceStore()
  const plugins = usePluginsStore()

  const language = computed(() => workspace.vault?.project.language ?? 'en')
  const project = shallowRef<AvailableTemplate<ItemTemplate>[]>([])
  const projectRefused = shallowRef<RefusedTemplate[]>([])
  async function load() {
    const v = workspace.vault
    // The book's own templates' variants can name its plugins' too (docs/templates/README.md,
    // “Questions when an item is made”).
    const more = v
      ? (fromPlugins(plugins.active, v.project.language).filter(
          (t) => t.kind !== 'book',
        ) as ItemTemplate[])
      : []
    const r = v ? await readOwnTemplates(v.fs, v.project.language, more).catch(() => null) : null
    project.value = r?.templates ?? []
    projectRefused.value = r?.refused ?? []
  }

  const readPlugins = (list: InstalledPlugin[], lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja') =>
    list.flatMap((p) =>
      p.manifest.templates?.length
        ? [
            readPluginTemplates(
              p.files,
              p.manifest.templates,
              // Its version is its book templates' (docs/templates/README.md, “What's new”).
              { id: p.manifest.id, name: p.manifest.name, version: p.manifest.version },
              lang,
            ),
          ]
        : [],
    )
  const fromPlugins = (list: InstalledPlugin[], lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja') =>
    readPlugins(list, lang).flatMap((r) => r.templates)
  watch(
    () => [workspace.vault, workspace.version] as const,
    () => void load(),
    { immediate: true },
  )

  /** Templates for the open project, once per kind and id. */
  const available = computed(() =>
    mergeTemplates(
      project.value,
      fromPlugins(plugins.active, language.value),
      builtinTemplates(language.value),
    ),
  )
  /** The open project's templates and its plugins' that are not offered, each with its problems. */
  const refused = computed<RefusedTemplate[]>(() => [
    ...projectRefused.value,
    ...readPlugins(plugins.active, language.value).flatMap((r) => r.refused),
  ])
  const ofKind = <T extends ItemTemplate>(kind: T['kind']) =>
    available.value.filter((t) => t.kind === kind) as AvailableTemplate<T>[]
  /**
   * The chapter, scene, entry and note templates the book can use, its own first: where a choice's
   * variant is found (docs/templates/README.md, “Questions when an item is made”), as a subtemplate
   * is.
   */
  const items = computed(
    () => available.value.filter((t) => t.kind !== 'book') as AvailableTemplate<ItemTemplate>[],
  )
  const scenes = computed(() => ofKind<TextTemplate>('scene'))
  const notes = computed(() => ofKind<TextTemplate>('note'))
  const entries = computed(() => ofKind<EntryTemplate>('entry'))

  /** The plugins on in the writer's library: what New project can use with no project open. */
  const library = computed(() =>
    [...plugins.builtins, ...plugins.installed].filter((p) => p.enabled && !p.held && !p.blocked),
  )

  /** Everything New project offers for a book in `lang`: book templates and the rest. */
  function forNewProject(lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja') {
    const all = mergeTemplates(fromPlugins(library.value, lang), builtinTemplates(lang))
    return {
      projects: all.filter((t) => t.kind === 'book') as AvailableTemplate<BookTemplate>[],
      items: all.filter((t) => t.kind !== 'book') as AvailableTemplate<ItemTemplate>[],
    }
  }

  /** The structures a new book in `lang` can use: the library plugins', then Shiro's own. */
  function structuresForNewProject(lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja') {
    const fromLib = library.value.flatMap((p) =>
      p.manifest.structures?.length
        ? pluginStructures(
            Object.fromEntries(
              p.manifest.structures.flatMap((f) => (p.files[f] ? [[f, p.files[f]!]] : [])),
            ),
            { id: p.manifest.id, name: p.manifest.name },
            lang,
          )
        : [],
    )
    const all = mergeStructures(fromLib, builtinStructures(lang))
    return {
      books: all.filter((s) => s.kind === 'book') as (BookStructure & AvailableStructure)[],
      scenes: all.filter((s) => s.kind === 'scene') as (SceneStructure & AvailableStructure)[],
    }
  }

  // ------------------------------------------------ the menus and the defaults
  // (docs/templates/README.md, “Template menus” and “Defaults”)
  // Every place that offers templates reads its two groups here, so none can drift: This book
  // (the book's own, the default first) and More templates (the plugins' and Shiro's own, the
  // book's genre first). Taking one from More templates copies it into the book first.

  /** The open book's genre, which orders More templates; null for a book of none. */
  const genre = computed(() => {
    void workspace.version
    const v = workspace.vault
    return v ? bookOf(v.project, v.series).genre : null
  })
  const grouped = <T extends ItemTemplate>(
    kind: T['kind'],
    defaultId: string | null,
    entryKind?: KindId,
  ): TemplateGroups<T> =>
    templateGroups<T>(available.value, {
      kind,
      genre: genre.value,
      defaultId,
      ...(entryKind ? { entryKind } : {}),
    })
  /** The default's id among the book's own templates; null for the plain item or no book. */
  const ownDefault = (pick: (v: NonNullable<typeof workspace.vault>) => { id: string | null }) => {
    void workspace.version
    const v = workspace.vault
    return v ? pick(v).id : null
  }
  /** New scene from a template, in `folderId` (the deepest folder's default, then the book's). */
  function sceneGroups(folderId?: string): TemplateGroups<TextTemplate> {
    return grouped<TextTemplate>(
      'scene',
      ownDefault((v) => defaultSceneTemplate(v, folderId, project.value)),
    )
  }
  /**
   * New chapter from a template, in `parentId` (a part, or the manuscript): the part's chapter
   * template, then the book's, marked Default (docs/templates/README.md, “Chapter templates”).
   */
  function chapterGroups(parentId?: string): TemplateGroups<ChapterTemplate> {
    return grouped<ChapterTemplate>(
      'chapter',
      ownDefault((v) => defaultChapterTemplate(v, parentId, project.value)),
    )
  }
  /** New note from a template. */
  function noteGroups(): TemplateGroups<TextTemplate> {
    return grouped<TextTemplate>(
      'note',
      ownDefault((v) => defaultNoteTemplate(v, project.value)),
    )
  }
  /** New entry of a kind from a template, for a cast role when it is made for one. */
  function entryGroups(entryKind: KindId, role?: CastRole): TemplateGroups<EntryTemplate> {
    return grouped<EntryTemplate>(
      'entry',
      ownDefault((v) => defaultEntryTemplate(v, entryKind, role, project.value)),
      entryKind,
    )
  }
  /** The book's own template New note uses with none picked; null for a plain note. */
  function defaultNote(): AvailableTemplate<TextTemplate> | null {
    const g = noteGroups()
    return (g.defaultId && g.book[0]) || null
  }
  /** The book's own template New entry of a kind uses with none picked; null for none. */
  function defaultEntry(
    entryKind: KindId,
    role?: CastRole,
  ): AvailableTemplate<EntryTemplate> | null {
    const g = entryGroups(entryKind, role)
    return (g.defaultId && g.book[0]) || null
  }
  /**
   * The template to use once the writer picks one: the book's own as it is, or one from More
   * templates copied into the book's `Templates/` first (`takeTemplate`), so it is in This book
   * from then on, and the book's copy used.
   */
  async function take<T extends ItemTemplate>(
    t: AvailableTemplate<T>,
  ): Promise<AvailableTemplate<T>> {
    const v = workspace.vault
    if (!v || t.where === 'own') return t
    // A chapter template brings the scene and note templates it names.
    const copy = await takeTemplate(v, t, available.value)
    await load()
    return copy
  }
  /**
   * A template action from the app as one entry of the book's history (docs/templates/README.md,
   * “History”): the template taken into the book, its properties, what it makes, its defaults. Its
   * questions are asked before, so nothing the writer does meanwhile joins it.
   */
  function action<T>(t: { id: string; name: string }, fn: () => Promise<T>): Promise<T> {
    const v = workspace.vault
    return v ? templateAction(v, t, fn, workspace.world ?? undefined) : fn()
  }
  /** The book's own scene templates, for a folder's New scenes here use…, by name. */
  const ownScenes = computed(() =>
    (project.value.filter((x) => x.kind === 'scene') as AvailableTemplate<TextTemplate>[])
      .slice()
      .sort((a, b) => a.name.localeCompare(b.name)),
  )
  /** The scene template a chapter or part names for its new scenes; null when it names none. */
  function folderScene(folderId: string): string | null {
    return folderTemplate(folderId, 'scene')
  }
  /** New scenes here use…: a template of the book's own, or null for the book's default. */
  async function setFolderScene(folderId: string, id: string | null) {
    await setFolder(folderId, 'scene', id)
  }
  /** The book's own chapter templates, for a part's New chapters here use…, by name. */
  const ownChapters = computed(() =>
    (project.value.filter((x) => x.kind === 'chapter') as AvailableTemplate<ChapterTemplate>[])
      .slice()
      .sort((a, b) => a.name.localeCompare(b.name)),
  )
  /**
   * The template a folder names for what is made in it: `scene`, a chapter's or part's for its
   * new scenes (`template`); `chapter`, a part's for its new chapters (`chapter_template`). Null
   * when it names none.
   */
  function folderTemplate(folderId: string, kind: 'scene' | 'chapter'): string | null {
    void workspace.version
    const id =
      workspace.vault?.node(folderId)?.meta[kind === 'scene' ? 'template' : 'chapter_template']
    return typeof id === 'string' && id ? id : null
  }
  /** New scenes or New chapters here use…: one of the book's own, or null for the book's default. */
  async function setFolder(folderId: string, kind: 'scene' | 'chapter', id: string | null) {
    const v = workspace.vault
    if (!v) return
    await setFolderTemplate(v, folderId, kind, id)
    workspace.touch()
  }
  /**
   * The chapter Save as template is asked for, by id, from its menu or its page: the dialog is
   * mounted once (SceneMenuHost), so it stays once the menu closes.
   */
  const savingChapter = ref<string | null>(null)

  return {
    sceneGroups,
    ownScenes,
    folderScene,
    setFolderScene,
    chapterGroups,
    ownChapters,
    folderTemplate,
    setFolder,
    savingChapter,
    noteGroups,
    entryGroups,
    defaultNote,
    defaultEntry,
    take,
    action,
    available,
    items,
    scenes,
    notes,
    entries,
    refused,
    forNewProject,
    structuresForNewProject,
    reload: load,
  }
})
