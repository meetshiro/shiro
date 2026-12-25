import { inject, type InjectionKey } from 'vue'

/** What differs between the desktop shell and the browser build. */
export interface Platform {
  kind: 'desktop' | 'web'
  /** macOS shows Cmd; Windows and Linux show Ctrl. */
  mac: boolean
}

export const PlatformKey: InjectionKey<Platform> = Symbol('platform')

export function detectPlatform(): Platform {
  const w = globalThis as { __TAURI_INTERNALS__?: unknown; navigator?: Navigator }
  const ua = w.navigator?.userAgent ?? ''
  return { kind: w.__TAURI_INTERNALS__ ? 'desktop' : 'web', mac: /Mac|iPhone|iPad/.test(ua) }
}

/**
 * Whether Shiro runs inside Claude's desktop app, in its built-in browser pane: that browser adds
 * `Claude/<version>` to its user agent, before `Chrome/` (checked 2026-12-01, Claude 8.19396).
 * Anthropic does not document it, so it may change; the rail side setting holds either way.
 */
export function inClaude(ua = globalThis.navigator?.userAgent ?? ''): boolean {
  return /\bClaude\/\d/.test(ua)
}

export function usePlatform(): Platform {
  return inject(PlatformKey, detectPlatform, true)
}

const ARROWS: Record<string, string> = {
  arrowleft: '←',
  arrowright: '→',
  arrowup: '↑',
  arrowdown: '↓',
}

/**
 * Formats a shortcut for display, one key after another with a space between them: `mod+1` → "⌘ 1"
 * on a Mac and "Ctrl 1" elsewhere (decided 2026-11-03). `ctrl` is the Control key on a Mac;
 * elsewhere it is the same key as `mod`.
 */
export function formatKeys(keys: string, mac: boolean): string {
  const parts = keys.endsWith('++') ? [...keys.slice(0, -2).split('+'), '+'] : keys.split('+')
  let control = false
  return parts
    .map((k) => {
      if (k === 'mod' || k === 'ctrl') {
        if (mac) return k === 'mod' ? '⌘' : '⌃'
        if (control) return ''
        control = true
        return 'Ctrl'
      }
      if (k === 'shift') return mac ? '⇧' : 'Shift'
      if (k === 'alt') return mac ? '⌥' : 'Alt'
      if (k in ARROWS) return ARROWS[k]!
      return k.length === 1 ? k.toUpperCase() : k.charAt(0).toUpperCase() + k.slice(1)
    })
    .filter(Boolean)
    .join(' ')
}
