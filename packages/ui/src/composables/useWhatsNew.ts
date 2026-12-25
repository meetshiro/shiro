import { langOf } from '@shiro/core'
import { whatsNew, type AvailableTemplate, type BookTemplate, type WhatsNew } from '@shiro/core'
import { computed, shallowRef, watch } from 'vue'
import { useTemplatesStore } from '../stores/templates'
import { useWorkspaceStore } from '../stores/workspace'

/**
 * What's new in the open book's template (docs/templates/README.md, “What's new”): the template the
 * book was made from as installed now (the writer's library, then Shiro's own), and what a newer
 * version of it brings, or null when it is not newer, has nothing new, or is gone. Read again
 * whenever the book changes.
 */
export function useWhatsNew() {
  const workspace = useWorkspaceStore()
  const templates = useTemplatesStore()
  const template = computed<AvailableTemplate<BookTemplate> | null>(() => {
    void workspace.version
    const v = workspace.vault
    if (!v || typeof v.project.template !== 'string') return null
    const lang = langOf(v.project.language)
    return templates.forNewProject(lang).projects.find((x) => x.id === v.project.template) ?? null
  })
  const news = shallowRef<WhatsNew | null>(null)
  let asked = 0
  async function read() {
    const n = ++asked
    const v = workspace.vault
    const t = template.value
    const r =
      v && t
        ? await whatsNew(v, t, { world: workspace.world ?? undefined }).catch(() => null)
        : null
    if (n === asked) news.value = r?.items.length ? r : null
  }
  watch([template, () => workspace.version, () => workspace.vault], () => void read(), {
    immediate: true,
  })
  return { template, news, read }
}
