import type { Task } from '@shiro/ai'
import type { Backend } from './backend/types'

/**
 * While a Max task runs (docs/ai/max.md, "While a task runs"): the computer stays awake, and the
 * writer is told when the task needs them or is done while Shiro is not in front. The desktop
 * app does both natively; a browser holds the screen awake while the tab shows, keeps a tab left
 * in the background from being frozen, and notifies once the writer has allowed it.
 */

/** What a task that just stopped running has to tell the writer; null when they stopped it. */
export type TaskNews = 'done' | 'failed' | 'gate' | 'question' | 'limit' | 'credits'

export function taskNews(task: Task): { key: TaskNews; body: string } | null {
  if (task.state === 'done') return { key: 'done', body: task.goal }
  if (task.state === 'failed') return { key: 'failed', body: task.goal }
  if (task.state !== 'paused') return null
  switch (task.waitingFor) {
    case 'gate':
      return { key: 'gate', body: task.items.find((it) => it.id === task.gate)?.text ?? task.goal }
    case 'question':
    case 'stuck':
      return { key: 'question', body: task.question?.text ?? task.goal }
    case 'limit':
      return { key: 'limit', body: task.goal }
    case 'credits':
    case 'plan':
      return { key: 'credits', body: task.goal }
    default:
      // The writer pressed Pause: they know.
      return null
  }
}

interface WakeLock {
  release(): Promise<void>
}

export function taskPresence(backend: Pick<Backend, 'keepAwake' | 'notify'>) {
  let lock: WakeLock | null = null
  let wanted = false
  const wakeLock = () =>
    (navigator as Navigator & { wakeLock?: { request(type: 'screen'): Promise<WakeLock> } })
      .wakeLock

  async function hold() {
    if (lock || document.hidden) return
    const got =
      (await wakeLock()
        ?.request('screen')
        .catch(() => null)) ?? null
    // The task ended while the browser was answering: nothing is left held.
    if (!wanted || lock) return void got?.release().catch(() => {})
    lock = got
  }
  // A tab that holds a Web Lock is one the browser does not freeze in the background, so the
  // task goes on in a tab the writer left. It is let go when the task ends.
  let unfreeze: (() => void) | null = null
  function stayLive(on: boolean) {
    if (!on) {
      unfreeze?.()
      unfreeze = null
      return
    }
    const locks = (navigator as Navigator & { locks?: LockManager }).locks
    if (unfreeze || !locks) return
    const until = new Promise<void>((done) => (unfreeze = done))
    void locks.request('shiro-task', { mode: 'shared' }, () => until).catch(() => {})
  }
  // A browser lets go of the lock when the tab is hidden: taken again when it shows.
  const onShow = () => {
    lock = null
    if (wanted) void hold()
  }

  /** Holds sleep off while `on`; a no-op where neither the app nor the browser can. */
  async function awake(on: boolean) {
    if (backend.keepAwake) return void (await backend.keepAwake(on).catch(() => false))
    if (on === wanted) return
    wanted = on
    stayLive(on)
    if (on) {
      document.addEventListener('visibilitychange', onShow)
      await hold()
    } else {
      document.removeEventListener('visibilitychange', onShow)
      const held = lock
      lock = null
      await held?.release().catch(() => {})
    }
  }

  /** The writer is elsewhere: another window, another tab, the window put away. */
  const away = () => document.hidden || !document.hasFocus()

  /** Asked once, when the writer starts a task: a browser needs their yes to notify. */
  async function allow() {
    if (backend.notify || typeof Notification === 'undefined') return
    if (Notification.permission === 'default')
      await Notification.requestPermission().catch(() => {})
  }

  /** Tells the writer, only when they are elsewhere. */
  async function tell(title: string, body: string) {
    if (!away()) return
    if (backend.notify) return void (await backend.notify(title, body).catch(() => {}))
    if (typeof Notification !== 'undefined' && Notification.permission === 'granted')
      new Notification(title, { body })
  }

  return { awake, allow, tell, away }
}
