import { useRoute, useRouter } from 'vue-router'
import { linkOf, type ExtrasTab } from './catalogue'

/**
 * Opens Extras over whatever is showing, on a tab and optionally an item: the `extras` query
 * parameter is the modal's state, so a link, a button and an email all open it the same way.
 */
export function useOpenExtras() {
  const route = useRoute()
  const router = useRouter()
  return (tab: ExtrasTab = 'discover', id?: string | null) =>
    router.push({ query: { ...route.query, extras: linkOf(tab, id) } })
}
