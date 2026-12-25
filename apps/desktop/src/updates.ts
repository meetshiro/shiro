import type { Updates, UpdateState } from '@shiro/ui'
import { invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'

/**
 * Updates of the desktop app, done by the shell (src-tauri/src/update.rs): it looks for a newer
 * version, downloads it in the background and says when it is ready (the `update` event). The
 * page only shows the card and asks for the restart; quitting installs it too, unless `quit` is
 * false (Linux packages, which ask for the password).
 */
export function shellUpdates(version: string, quit = true): Updates {
  return {
    kind: 'restart',
    quit,
    version,
    watch(cb) {
      let stopped = false
      void invoke<UpdateState>('update_state')
        .then((s) => !stopped && cb(s))
        .catch(() => undefined)
      const off = listen<UpdateState>('update', (e) => cb(e.payload))
      return () => {
        stopped = true
        void off.then((f) => f())
      }
    },
    check: () => invoke<UpdateState>('update_check'),
    // Does not return when it works: the app restarts into the new version.
    apply: () => invoke<void>('update_install'),
  }
}
