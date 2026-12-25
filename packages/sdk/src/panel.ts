/**
 * What an HTML panel gets from Shiro (plugins spec section 7.2): its design tokens as `--shiro-*`
 * variables, a small stylesheet, and a content security policy that allows nothing outside it.
 */

/** The tokens a page receives as `--shiro-*` variables. */
export const PANEL_TOKENS = [
  'ink',
  'ink-muted',
  'ink-faint',
  'on-ink',
  'paper',
  'paper-raised',
  'paper-sunken',
  'sheet',
  'sheet-sunken',
  'panel',
  'line',
  'line-control',
  'line-strong',
  'ai',
  'ai-soft',
  'on-ai',
  'vermilion',
  'vermilion-soft',
  'danger',
  'success',
  'warning',
  'focus',
  'font-sans',
  'font-serif',
  'font-mono',
  'radius-sm',
  'radius-md',
  'radius-lg',
  'space-1',
  'space-2',
  'space-3',
  'space-4',
  'type-ui-body',
  'type-ui-small',
  'type-ui-label',
  'type-ui-heading',
] as const

/** `@shiro/sdk/panel.css`: the basics, built into every page so it starts out looking native. */
export const PANEL_CSS = `
:root { color-scheme: light dark; }
html, body { margin: 0; background: transparent; color: var(--shiro-ink); font: var(--shiro-type-ui-body); }
body { padding: var(--shiro-space-3); }
h1, h2, h3 { font: var(--shiro-type-ui-heading); margin: 0 0 var(--shiro-space-2); }
small, .muted { font: var(--shiro-type-ui-small); color: var(--shiro-ink-muted); }
a { color: var(--shiro-ink); }
button { height: 28px; padding: 0 10px; border: 1px solid var(--shiro-line-control); border-radius: var(--shiro-radius-md); background: var(--shiro-sheet); color: var(--shiro-ink); font: 500 13px/26px var(--shiro-font-sans); cursor: pointer; }
button.primary { background: var(--shiro-ink); color: var(--shiro-on-ink); border-color: transparent; }
input, select, textarea { padding: 4px 8px; border: 1px solid var(--shiro-line-control); border-radius: var(--shiro-radius-md); background: var(--shiro-sheet); color: var(--shiro-ink); font: var(--shiro-type-ui-small); }
:focus-visible { outline: 2px solid var(--shiro-focus); outline-offset: 1px; }
`

/** No network, no frames, no forms: scripts and styles inline, images from data: and blob:. */
export const PANEL_CSP =
  "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:; font-src data:"
