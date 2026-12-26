import {
  archetypeSuggestions,
  langOf,
  retemplate,
  type Entry,
  type EntryTemplate,
} from '@shiro/core'
import { useWorld } from './useWorld'
import { useTemplatesStore } from '../stores/templates'
import { useWorkspaceStore } from '../stores/workspace'

/**
 * Moves an entry to another archetype of its template's base, or back to the base itself
 * (docs/world, "A new entry"): its `template`, the new prompts in the fields still empty, a field
 * the new one adds left empty, and its Try ideas. What the writer wrote is never touched.
 */
export function useArchetype() {
  const w = useWorld()
  const workspace = useWorkspaceStore()
  const templates = useTemplatesStore()
  return async function toArchetype(entry: Entry, to: EntryTemplate) {
    if (entry.data.template === to.id) return
    const patch = retemplate(entry.data, to, templates.entries)
    const v = workspace.vault
    const lang = langOf(v?.project.language)
    const book =
      v && typeof v.project.template === 'string'
        ? (templates.forNewProject(lang).projects.find((x) => x.id === v.project.template) ?? null)
        : null
    const tries = archetypeSuggestions(book, to.id)
    // Only the Try ideas the fields still empty can take.
    const empty = (k: string) => {
      const x = entry.data[k]
      return x === undefined || x === null || (typeof x === 'string' && !x.trim())
    }
    const kept = Object.fromEntries(Object.entries(tries).filter(([k]) => empty(k)))
    patch.suggestions = Object.keys(kept).length ? kept : undefined
    await w.update(entry.id, patch)
  }
}
