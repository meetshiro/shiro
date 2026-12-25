import { watchEffect } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import { useDecksStore } from '../stores/decks'
import { clock, useSprintStore } from '../stores/sprint'
import { useWorkspaceStore } from '../stores/workspace'
import { useNotebookName } from './useNotebookName'

/**
 * The window's title, which the browser tab and the desktop window show: where the writer is,
 * always ending "- Shiro". Home is "Home - Shiro"; in a book, "<Book> · Write - Shiro"; You over
 * Home or a book, "<Page> · You - Shiro". It follows the app's language. While a sprint runs, the
 * time left comes first, so it shows from other apps and the Dock: "8:07 · Low Tide · Write - Shiro".
 */
export function useDocumentTitle() {
  if (typeof document === 'undefined') return
  const { t, te } = useI18n()
  const route = useRoute()
  const workspace = useWorkspaceStore()
  const notebookName = useNotebookName()
  const decks = useDecksStore()
  const sprint = useSprintStore()

  const lensLabel = (l: string) =>
    l === 'world' || l === 'research' ? notebookName.value : te(`lens.${l}`) ? t(`lens.${l}`) : ''

  const where = (): string => {
    switch (route.name) {
      case 'home':
        return t('home.title')
      case 'sign-in':
        return t('app.tab.signIn')
      case 'connect':
        return t('connect.tab')
      case 'passkey':
        return t('app.tab.passkey')
      // You opens on Appearance when no page is named (UserView).
      case 'settings':
      case 'lens-settings': {
        const s = String(route.params.section || 'appearance')
        const you = t('settings.title')
        return te(`settings.sections.${s}`)
          ? t('app.tab.you', { section: t(`settings.sections.${s}`), you })
          : you
      }
      case 'lens': {
        const id = String(route.params.projectId)
        const p =
          workspace.current?.id === id
            ? workspace.current
            : workspace.projects.find((x) => x.id === id)
        const book = p?.title.trim() || (p ? t('home.create.untitled') : '')
        const lens = lensLabel(String(route.params.lens))
        if (!book) return lens
        return lens ? t('app.tab.inBook', { book, lens }) : book
      }
      case 'deck': {
        const d = decks.pack(String(route.params.deckId))
        return d ? decks.edition(d).title : ''
      }
      case 'decks-add':
        return t('decks.add.title')
      default:
        return ''
    }
  }

  watchEffect(() => {
    const page = where()
    const title = page ? t('app.tab.page', { page }) : t('app.name')
    const r = sprint.here ? sprint.run : null
    document.title = !r
      ? title
      : sprint.paused
        ? t('app.tab.sprintPaused', { title })
        : r.phase === 'break'
          ? t('app.tab.sprintBreak', { time: clock(sprint.left), title })
          : t('app.tab.sprint', { time: clock(sprint.left), title })
  })
}
