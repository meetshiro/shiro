import type { ThemeChoice } from './stores/ui'

/** Whether the screen is in Ink now: chosen, or System on a computer set to dark. */
export function isInk(theme: ThemeChoice): boolean {
  if (theme === 'ink') return true
  if (theme === 'paper') return false
  return globalThis.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false
}

/** From Paper to Ink or back, whatever System shows now (the theme shortcut, Cmd+K). */
export function flipTheme(ui: { theme: ThemeChoice }): void {
  ui.theme = isInk(ui.theme) ? 'paper' : 'ink'
}
