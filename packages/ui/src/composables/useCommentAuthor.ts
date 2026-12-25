import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useBackend } from '../backend/types'
import { useOnboardingStore } from '../stores/onboarding'
import { useWorkspaceStore } from '../stores/workspace'

/**
 * Who is writing a comment here, and whether the project is shared through Shiro Cloud (other
 * people can then see shared comments, so private ones are marked). Shared by the comments panel
 * and the comments beside the text.
 */
export function useCommentAuthor() {
  const { t } = useI18n()
  const cloud = useBackend().cloud ?? null
  const onboarding = useOnboardingStore()
  const workspace = useWorkspaceStore()
  const me = computed(
    () => cloud?.state.account?.name || onboarding.answers?.name || t('comments.me'),
  )
  const isCloud = computed(() => !!workspace.currentId && !!cloud?.isCloud(workspace.currentId))
  return { me, isCloud }
}
