import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import type { NoticeAction } from '../stores/notices'
import { useWorkspaceStore } from '../stores/workspace'

/**
 * A place in Settings a message sends the writer to: the section (its id in the You dialog, or a
 * book setting, which opens in the book's Publish lens), and the card on that page to bring into
 * view, for the pages that read `show` (Local models: `speech`).
 */
export interface SettingsPlace {
  section: string
  show?: string
  /** More of the page's query: Models reads `setup`, the setup it opens on. */
  query?: Record<string, string>
}

/** Opens Settings at a place, over the book that is open, so closing it lands back here. */
export function useOpenSettings() {
  const router = useRouter()
  const workspace = useWorkspaceStore()
  return (place: SettingsPlace) =>
    router.push({
      name: 'settings',
      params: { section: place.section },
      query: {
        ...(workspace.currentId ? { from: workspace.currentId } : {}),
        ...(place.show ? { show: place.show } : {}),
        ...place.query,
      },
    })
}

/** Where a voice for read aloud is added: Editor's Read aloud card says how, per language. */
export const READ_ALOUD_FIX: SettingsPlace = { section: 'editor', show: 'readAloud' }

/** A notice's action that opens a place in Settings, named as Settings' menu names the page. */
export function useSettingsAction() {
  const { t } = useI18n()
  const open = useOpenSettings()
  return (place: SettingsPlace): NoticeAction => ({
    label: t('settings.openPage', { page: t(`settings.sections.${place.section}`) }),
    run: () => void open(place),
  })
}
