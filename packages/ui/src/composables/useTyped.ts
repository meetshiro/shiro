import { reactive } from 'vue'

/**
 * What the writer is typing in a field bound to a stored value, held until it is saved.
 *
 * A field bound with `:value` is put back to that value each time its component re-renders, and a
 * panel re-renders often while one types (Shiro reading the scene, a save elsewhere): what was
 * typed, not yet saved, went. Bound to `held(key, stored)` instead, with `typing` on input, the
 * field shows what was typed until `keep` has saved it, or `drop` lets it go.
 */
export function useTyped() {
  const typed = reactive<Record<string, string>>({})
  /** The fields whose save is under way: leaving them keeps what was typed until it lands. */
  const saving = new Set<string>()
  return {
    /** What the field shows: what is typed, else what is stored. */
    held: (key: string, stored: string) => typed[key] ?? stored,
    /** On input: what the field now holds. */
    typing(key: string, e: Event) {
      typed[key] = (e.target as HTMLInputElement).value
    },
    /** On change: saves, then shows the stored value again, unless more was typed meanwhile. */
    async keep(key: string, save: () => unknown) {
      const was = typed[key]
      saving.add(key)
      try {
        await save()
      } finally {
        saving.delete(key)
        if (typed[key] === was) delete typed[key]
      }
    },
    /** On blur: a field left unchanged, or whose save is done, shows what is stored. */
    left(key: string) {
      if (!saving.has(key)) delete typed[key]
    },
    /** Lets go of what was typed in one field, or in all of them. */
    drop(key?: string) {
      for (const k of key === undefined ? Object.keys(typed) : [key]) delete typed[k]
    },
  }
}
