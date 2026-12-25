import { defineStore } from 'pinia'
import { ref } from 'vue'
import {
  MAX_FONT_BYTES,
  deleteOwnFont,
  fontNameOf,
  isFontFile,
  listOwnFonts,
  loadOwnFont,
  ownFontsAvailable,
  putOwnFont,
  unloadOwnFont,
} from '../fonts/own'
import { EDITOR_DEFAULTS, useUiStore } from './ui'

/** The writer's own fonts on this device, loaded into the page once at start. */
export const useFontsStore = defineStore('fonts', () => {
  const own = ref<{ id: string; name: string }[]>([])
  const ready = ref(false)
  let started: Promise<void> | null = null

  function start(): Promise<void> {
    return (started ??= (async () => {
      if (!ownFontsAvailable()) return
      try {
        const all = await listOwnFonts()
        await Promise.all(all.map((f) => loadOwnFont(f)))
        own.value = all.map(({ id, name }) => ({ id, name }))
      } catch {
        // No storage here (a private window): the list stays empty.
      } finally {
        ready.value = true
      }
    })())
  }

  /** Adds a font file; the reason it was refused otherwise ('type', 'size' or 'broken'). */
  async function add(
    file: File,
  ): Promise<{ id: string } | { refused: 'type' | 'size' | 'broken' }> {
    if (!isFontFile(file)) return { refused: 'type' }
    if (file.size > MAX_FONT_BYTES) return { refused: 'size' }
    const id = Math.random().toString(36).slice(2, 10)
    const font = { id, name: fontNameOf(file.name), blob: file, added: Date.now() }
    if (!(await loadOwnFont(font))) return { refused: 'broken' }
    await putOwnFont(font)
    own.value = [...own.value, { id, name: font.name }]
    return { id }
  }

  /** Takes a font off this device; text set in it goes back to the default font. */
  async function remove(id: string) {
    await deleteOwnFont(id)
    unloadOwnFont(id)
    own.value = own.value.filter((f) => f.id !== id)
    const ui = useUiStore()
    const key = `own:${id}` as const
    if (ui.editor.font === key) ui.setEditor({ font: EDITOR_DEFAULTS.font })
    if (ui.editor.reviseFont === key) ui.setEditor({ reviseFont: '' })
  }

  const nameOf = (id: string) => own.value.find((f) => f.id === id)?.name ?? null

  return { own, ready, start, add, remove, nameOf }
})
