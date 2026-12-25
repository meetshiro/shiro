import { computed, ref } from 'vue'

// Which parts of the drawer's Notes (This scene) are folded, on this device: the scene's aim, its
// beats, its tips and its notes each fold to their title line, and stay folded from scene to scene
// and book to book until the writer opens them again.
const KEY = 'shiro.notesFolded'
export type NotesPart = 'step' | 'aim' | 'beats' | 'tips' | 'notes'

function read(): Partial<Record<NotesPart, true>> {
  try {
    const x = JSON.parse(globalThis.localStorage?.getItem(KEY) ?? '{}')
    return x && typeof x === 'object' ? (x as Partial<Record<NotesPart, true>>) : {}
  } catch {
    return {}
  }
}
const folded = ref(read())

export function useNotesFold(part: NotesPart) {
  return computed({
    get: () => !!folded.value[part],
    set: (on: boolean) => {
      const next = { ...folded.value }
      if (on) next[part] = true
      else delete next[part]
      folded.value = next
      try {
        globalThis.localStorage?.setItem(KEY, JSON.stringify(next))
      } catch {
        // A browser that keeps nothing folds it for this visit only.
      }
    },
  })
}
