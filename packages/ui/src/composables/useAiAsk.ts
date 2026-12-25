import { isCloudStop, type BuiltInId, type ModelHandle } from '@shiro/ai'
import { onBeforeUnmount, ref } from 'vue'
import { useAiStore } from '../stores/ai'

export type AskFailure = 'model' | 'none' | 'error'

/**
 * One AI button's run (docs/ai, "Proposals"): finds the model for the built-in action, looks once
 * more for a model on this computer when there is none, runs the call, and says why nothing came
 * back. Leaving the screen cancels it. Every proposal button uses this, so they all fail, wait and
 * stop the same way. Stopped by Shiro Cloud past the allowance, the button waits like any action:
 * the credit card says why, and the call runs again by itself once the writer takes a way on
 * (credits, a plan), its answer going where the first would have.
 */
export function useAiAsk(use: BuiltInId) {
  const ai = useAiStore()
  const busy = ref(false)
  const failed = ref<AskFailure | null>(null)
  let abort: AbortController | null = null
  let gone = false

  async function run<T>(
    fn: (m: ModelHandle, signal: AbortSignal) => Promise<T | null>,
  ): Promise<T | null> {
    if (busy.value || ai.toolsOff) return null
    failed.value = null
    busy.value = true
    const a = new AbortController()
    abort = a
    try {
      let m = await ai.handle(use)
      // A model on this computer may have started since Shiro last looked: the writer asked, so
      // look again once.
      if (!m) {
        await ai.discover()
        m = await ai.handle(use)
      }
      if (!m) {
        failed.value = 'model'
        return null
      }
      const got = await fn(m, a.signal)
      if (a.signal.aborted) return null
      if (got == null || (Array.isArray(got) && !got.length)) failed.value = 'none'
      return got
    } catch (e) {
      if (a.signal.aborted) return null
      // Shiro Cloud's stop is a question to the writer, not an error: the card is up already
      // (`watchStops`), and this run waits for the answer.
      if (isCloudStop(e) && e.kind !== 'paused')
        return new Promise<T | null>((resolve) =>
          ai.waitFor({
            what: 'action',
            resume: () => void (gone ? resolve(null) : run(fn).then(resolve)),
          }),
        )
      console.error(`Shiro: ${use} failed`, e)
      failed.value = 'error'
      return null
    } finally {
      if (abort === a) abort = null
      busy.value = false
    }
  }

  function cancel() {
    abort?.abort()
    busy.value = false
  }

  onBeforeUnmount(() => {
    gone = true
    cancel()
  })
  return { busy, failed, run, cancel }
}
