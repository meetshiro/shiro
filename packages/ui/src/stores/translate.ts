import { translateInto, type TranslateProgress } from '@shiro/ai'
import {
  addBookLanguage,
  bookLanguages,
  languageProgress,
  readTranslation,
  removeBookLanguage,
  writeTranslation,
  type BookLanguage,
  type TranslationDoc,
} from '@shiro/core'
import { defineStore } from 'pinia'
import { ref, shallowRef } from 'vue'
import { useAiStore } from './ai'
import { useShiroStore } from './shiro'
import { useWorkspaceStore } from './workspace'

/** A translation made before languages lived in the book: a project of its own (kept as it is). */
export interface TranslationLink {
  id: string
  to: string
  title: string
}

// Translations (docs/translations.md): languages inside the book. One run at a time, kept here so
// it goes on while the writer moves around the app; what is done is saved paragraph by paragraph,
// so Stop and a restart both pick up where they left off.
export const useTranslateStore = defineStore('translate', () => {
  const ai = useAiStore()
  const shiro = useShiroStore()
  const workspace = useWorkspaceStore()

  const running = ref<{
    project: string
    lang: BookLanguage
    scene?: string
    index?: number
  } | null>(null)
  const progress = shallowRef<TranslateProgress | null>(null)
  const error = ref<'no-model' | 'failed' | null>(null)
  /** Ticks whenever a translation file changes, so views read them again. */
  const version = ref(0)
  let ctrl: AbortController | null = null

  function languages() {
    void workspace.version
    // Shiro's translations tool says what it changed as a World change.
    void workspace.worldVersion
    return bookLanguages(workspace.vault?.project)
  }

  /** Translations made the old way, as separate projects: listed, never moved. */
  function links(): TranslationLink[] {
    const v = workspace.vault?.project.translations
    return Array.isArray(v) ? (v as TranslationLink[]).filter((l) => l && l.id) : []
  }

  async function add(code: BookLanguage) {
    const v = workspace.vault
    if (!v) return
    await addBookLanguage(v, code)
    workspace.touch()
  }

  async function remove(code: BookLanguage) {
    const v = workspace.vault
    if (!v) return
    await removeBookLanguage(v, code)
    workspace.touch()
    version.value++
  }

  async function progressOf(code: BookLanguage) {
    const v = workspace.vault
    return v ? languageProgress(v, code) : null
  }

  async function read(lang: BookLanguage, scene: string) {
    const v = workspace.vault
    return v ? readTranslation(v.fs, lang, scene) : null
  }

  async function save(doc: TranslationDoc) {
    const v = workspace.vault
    if (!v) return
    await writeTranslation(v.fs, doc)
    version.value++
  }

  /**
   * Translates what is missing or changed in a language (or in some scenes, or one paragraph).
   * Paragraphs the writer rewrote are left alone unless `changedEdited` or `only` asks for them.
   */
  async function start(
    lang: BookLanguage,
    o: { scenes?: string[]; only?: number[]; changedEdited?: boolean } = {},
  ) {
    const b = shiro.book()
    const project = workspace.currentId
    if (!b || !project || running.value) return
    error.value = null
    const m = await ai.handle('translate')
    if (!m) {
      error.value = 'no-model'
      return
    }
    ctrl = new AbortController()
    const signal = ctrl.signal
    running.value = {
      project,
      lang,
      ...(o.scenes?.length === 1 ? { scene: o.scenes[0] } : {}),
      ...(o.only?.length === 1 ? { index: o.only[0] } : {}),
    }
    progress.value = null
    try {
      await translateInto(m, b, lang, {
        ...o,
        signal,
        onProgress: (p) => {
          progress.value = p
          version.value++
        },
      })
    } catch {
      if (!signal.aborted) error.value = 'failed'
    } finally {
      running.value = null
      ctrl = null
      version.value++
    }
  }

  function stop() {
    ctrl?.abort()
  }

  return {
    running,
    progress,
    error,
    version,
    languages,
    links,
    add,
    remove,
    progressOf,
    read,
    save,
    start,
    stop,
  }
})
