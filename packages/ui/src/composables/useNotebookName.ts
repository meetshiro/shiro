import { bookOf } from '@shiro/core'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useWorkspaceStore } from '../stores/workspace'

/** The names Shiro offers for the Notebook, translated; anything else is the writer's own. */
export const NOTEBOOK_NAMES = ['world', 'research', 'notebook'] as const

/**
 * What the book calls its Notebook (Settings › Notebook): World, Research, Notebook or the
 * writer's own word; World for fiction and Research for non-fiction when not set.
 */
export function notebookLabel(
  t: (key: string) => string,
  p: Parameters<typeof bookOf>[0] | null | undefined,
  series?: Parameters<typeof bookOf>[1],
): string {
  // A Carnet's Notebook is the whole Carnet: it goes by its own name (docs/specs/2026-12-06-carnet.md).
  if (p && (p as { kind?: unknown }).kind === 'carnet')
    return (
      (typeof (p as { title?: unknown }).title === 'string' && (p as { title: string }).title) ||
      t('carnet.name')
    )
  const b = p ? bookOf(p, series) : null
  const id = b?.notebook ?? (b && !b.fiction ? 'research' : 'world')
  return (NOTEBOOK_NAMES as readonly string[]).includes(id) ? t(`lens.${id}`) : id
}

/** The open book's Notebook name, kept up to date. */
export function useNotebookName() {
  const { t } = useI18n()
  const workspace = useWorkspaceStore()
  return computed(() => {
    void workspace.version
    const v = workspace.vault
    return notebookLabel(t, v?.project, v?.series)
  })
}
