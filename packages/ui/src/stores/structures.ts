import {
  builtinStructures,
  mergeStructures,
  pluginStructures,
  projectStructures,
  restoreStructure,
  saveStructureCopy,
  setBookStructure,
  setDefaultSceneStructure,
  setSlot,
  skillStructure,
  STRUCTURES_DIR,
  structureLayout,
  bookProgress,
  tagBeat,
  type AvailableStructure,
  type BinderNode,
  type BookStructure,
  type SceneStructure,
  type StructureUndo,
} from '@shiro/core'
import type { StructureView } from '@shiro/sdk'
import { defineStore } from 'pinia'
import { computed, ref, shallowRef, watch } from 'vue'
import { usePluginsStore } from './plugins'
import { useSkillsStore } from './skills'
import { useWorkspaceStore } from './workspace'

/**
 * Structures (docs/structures): metadata that describes how a book or a scene is organised, and is
 * only ever an indication. The open book's own copies, the structures its plugins bring and
 * Shiro's own, merged by id with the project first; the book's structures; and changes to them,
 * each with one Undo.
 */
export const useStructuresStore = defineStore('structures', () => {
  const workspace = useWorkspaceStore()
  const plugins = usePluginsStore()

  const language = computed(() => workspace.vault?.project.language ?? 'en')
  const project = shallowRef<AvailableStructure[]>([])
  async function load() {
    const v = workspace.vault
    project.value = v ? await projectStructures(v.fs, v.project.language).catch(() => []) : []
  }
  watch(
    () => [workspace.vault, workspace.version] as const,
    () => void load(),
    { immediate: true },
  )

  /** Structures the plugins on in this project bring. */
  const fromPlugins = computed(() =>
    (plugins.active ?? []).flatMap((p) =>
      p.manifest.structures?.length
        ? pluginStructures(
            Object.fromEntries(
              p.manifest.structures.flatMap((f) => (p.files[f] ? [[f, p.files[f]!]] : [])),
            ),
            { id: p.manifest.id, name: p.manifest.name },
            language.value,
          )
        : [],
    ),
  )
  const builtin = computed(() => builtinStructures(language.value))
  /**
   * Structures the writer learned from a text ("Make a skill from this"): a `structure.md` in one
   * of their skills, in the library or this book. Read from the skills themselves, not the merged
   * list, which holds the structures in turn.
   */
  const fromSkills = computed(() => {
    const skills = useSkillsStore()
    return [...skills.project, ...skills.account].flatMap((k) => {
      const text = k.files?.['structure.md']
      const s = text ? skillStructure(k.name, text, language.value) : null
      return s ? [s] : []
    })
  })
  /** Every structure the writer can use here, once per id. */
  const available = computed(() =>
    mergeStructures(project.value, fromSkills.value, fromPlugins.value, builtin.value),
  )
  const books = computed(
    () =>
      available.value.filter((s) => s.kind === 'book') as (BookStructure & AvailableStructure)[],
  )
  const scenes = computed(
    () =>
      available.value.filter((s) => s.kind === 'scene') as (SceneStructure & AvailableStructure)[],
  )
  /** The book's structure, from its own copy. */
  const book = computed<BookStructure | null>(() => {
    void workspace.version
    const id = workspace.vault?.project.structure
    if (typeof id !== 'string' || !id) return null
    return (
      (project.value.find((s) => s.kind === 'book' && s.id === id) as BookStructure | undefined) ??
      null
    )
  })
  /** The scene structure every scene uses unless it has its own. */
  const defaultScene = computed<SceneStructure | null>(() => {
    void workspace.version
    const id = workspace.vault?.project.scene_structure
    return typeof id === 'string' && id ? (scenes.value.find((s) => s.id === id) ?? null) : null
  })
  /** The scene structure a scene uses. */
  function sceneStructureOf(node: Pick<BinderNode, 'meta'>): SceneStructure | null {
    const own = node.meta.scene_structure
    if (typeof own === 'string' && own) return scenes.value.find((s) => s.id === own) ?? null
    return defaultScene.value
  }
  /** How much of the book exists, part by part, and each scene's aim in words. */
  const progress = computed(() => {
    void workspace.version
    const v = workspace.vault
    return v ? bookProgress(v, book.value) : null
  })
  /** The book laid out by its structure; null when it has none. */
  const layout = computed(() => {
    void workspace.version
    const v = workspace.vault
    return v && book.value ? structureLayout(v, book.value) : null
  })

  // ---------------------------------------------------------------- the check

  /**
   * A check of the draft against a structure, showing on the Structure board until it is closed.
   * Nothing in it is saved: its tags stand in for the scenes' own.
   */
  const check = shallowRef<{
    structure: BookStructure
    tags: Record<string, string[]>
    notes: Record<string, string>
    summary: string
    own: boolean
  } | null>(null)
  watch(
    () => workspace.vault,
    () => (check.value = null),
  )

  /** Shows what a check found: `matches` are scene ids by beat name, `notes` a line per beat. */
  function showCheck(
    structure: BookStructure,
    matches: Record<string, string | null>,
    notes: Record<string, string>,
    summary = '',
  ) {
    const tags: Record<string, string[]> = {}
    for (const b of structure.beats) {
      const scene = matches[b.name]
      if (scene) (tags[scene] ??= []).push(b.name)
    }
    check.value = { structure, tags, notes, summary, own: book.value?.id === structure.id }
  }
  function closeCheck() {
    check.value = null
  }

  /** The book as the Structure board shows it: by its structure, or by the check's. */
  function view(): StructureView | null {
    const v = workspace.vault
    const c = check.value
    const s = c?.structure ?? book.value
    if (!v || !s) return null
    const l = structureLayout(v, s, c?.tags)
    return {
      structure: {
        id: s.id,
        name: s.name,
        ...(s.by ? { by: s.by } : {}),
        parts: s.parts.map((p) => ({ name: p.name, to: p.to })),
        beats: s.beats.map((b) => ({ name: b.name, at: b.at, text: b.text })),
      },
      check: c ? { notes: { ...c.notes }, summary: c.summary, own: c.own } : null,
      target: l.target,
      written: l.written,
      ratio: l.ratio,
      projected: l.projected,
      scenes: v.scenes().map((sc) => ({
        id: sc.id,
        title: sc.title,
        words: sc.words,
        chapter: v.parentOf(sc.id)?.title ?? '',
      })),
      beats: l.beats.map((b) => ({
        name: b.beat.name,
        aim: b.beat.at,
        scene: b.scene,
        lands: b.lands,
        future: b.future,
      })),
      parts: l.parts.map((p) => ({
        name: p.part.name,
        aim: p.aim,
        share: p.share,
        items: p.items.map((x) => ('beat' in x ? { beat: x.beat } : { scene: x.scene })),
      })),
    }
  }

  // ---------------------------------------------------------------- changes, with Undo

  /** The last change, with its Undo, shown where it was made. */
  const notice = ref<{ text: string; undo: () => Promise<void> } | null>(null)

  async function change(text: string, run: () => Promise<StructureUndo>) {
    const v = workspace.vault
    if (!v) return
    const undo = await run()
    workspace.touch()
    await load()
    notice.value = {
      text,
      undo: async () => {
        await restoreStructure(v, undo)
        workspace.touch()
        await load()
        notice.value = null
      },
    }
  }

  const setBook = (s: BookStructure | null) =>
    change(s ? `book:${s.name}` : 'book:', () => setBookStructure(workspace.vault!, s))
  const setDefaultScene = (s: SceneStructure | null) =>
    change(s ? `scene:${s.name}` : 'scene:', () => setDefaultSceneStructure(workspace.vault!, s))
  const saveCopy = (id: string, text: string) =>
    change('saved', () => saveStructureCopy(workspace.vault!, id, text))
  const tag = (beat: string, scene: string | null) =>
    change(scene ? `tagged:${beat}` : `untagged:${beat}`, () =>
      tagBeat(workspace.vault!, beat, scene),
    )

  /** The text of the book's copy of a structure, for Edit this book's copy. */
  async function copyText(id: string): Promise<string> {
    const v = workspace.vault
    const path = `${STRUCTURES_DIR}/${id}.md`
    return v && (await v.fs.exists(path)) ? v.fs.read(path) : ''
  }

  /** Writes one slot of a scene's beats. */
  async function setSceneSlot(sceneId: string, index: number, value: string) {
    const v = workspace.vault
    if (!v) return
    await setSlot(v, sceneId, index, value)
    workspace.touch()
  }

  return {
    available,
    books,
    scenes,
    book,
    defaultScene,
    sceneStructureOf,
    layout,
    progress,
    check,
    showCheck,
    closeCheck,
    view,
    notice,
    setBook,
    setDefaultScene,
    saveCopy,
    tag,
    copyText,
    setSceneSlot,
    reload: load,
  }
})
