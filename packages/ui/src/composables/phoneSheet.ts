import { useMediaQuery } from '@vueuse/core'
import { computed } from 'vue'
import { useInboxStore } from '../stores/inbox'
import { useUiStore } from '../stores/ui'

/**
 * On a phone, the chat and the Inbox are sheets that take the screen: while one is up, the cards
 * that wait in a corner (tips, What's new) stay out of the way, and come back when it goes.
 */
export function usePhoneSheetOpen() {
  const phone = useMediaQuery('(max-width: 699px)')
  const ui = useUiStore()
  const inbox = useInboxStore()
  return computed(() => phone.value && (ui.shiroOpen || inbox.open))
}
