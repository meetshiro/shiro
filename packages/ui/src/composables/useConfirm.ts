import { computed, ref } from 'vue'

/** What a ConfirmDialog asks, and what runs once the writer confirms. */
export interface Ask {
  title: string
  message?: string
  action: string
  cancel?: string
  run: () => unknown
}

/**
 * One ConfirmDialog for a page that deletes several kinds of things (docs/design/README.md,
 * "Removing, deleting"): `ask()` opens it with the words for the thing at hand, `confirm` runs it.
 *
 *   const { asking, askOpen, ask, confirmAsk } = useConfirm()
 *   <ConfirmDialog v-model:open="askOpen" :title="asking?.title ?? ''" … danger @confirm="confirmAsk" />
 */
export function useConfirm() {
  const asking = ref<Ask | null>(null)
  const askOpen = computed({
    get: () => !!asking.value,
    set: (o: boolean) => {
      if (!o) asking.value = null
    },
  })
  function ask(a: Ask) {
    asking.value = a
  }
  async function confirmAsk() {
    const a = asking.value
    asking.value = null
    await a?.run()
  }
  return { asking, askOpen, ask, confirmAsk }
}
