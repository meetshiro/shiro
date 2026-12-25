import type { WriteWay } from './composables/useWriteWay'
import { editorFontCss, hindiFontCss, japaneseFontCss } from './fonts/editor'
import type { EditorPrefs } from './stores/ui'

const LEADING: Record<EditorPrefs['leading'], string> = {
  tight: '1.45',
  normal: '1.65',
  loose: '2',
}
const MEASURE: Record<EditorPrefs['width'], string> = {
  narrow: '560px',
  normal: '640px',
  wide: '760px',
}
/** Japanese lines are counted in characters: a paperback's 30, a manuscript's 40, or all there is. */
const CHARACTERS: Record<EditorPrefs['width'], number> = { narrow: 30, normal: 40, wide: 60 }
/** Japanese signs fill their square, and readings need room between the lines. */
const LEADING_JA: Record<EditorPrefs['leading'], string> = {
  tight: '1.6',
  normal: '1.85',
  loose: '2.2',
}
// Reading aids: WCAG 1.4.12 asks text to hold 0.12em between letters and 0.16em between words.
const TRACKING: Record<EditorPrefs['letterSpacing'], string> = {
  normal: 'normal',
  wide: '0.05em',
  wider: '0.12em',
}
const WORD_SPACING: Record<EditorPrefs['wordSpacing'], string> = {
  normal: 'normal',
  wide: '0.16em',
  wider: '0.32em',
}

/**
 * Every font is scaled so its lowercase letters stand as tall as Literata's, the default, at the
 * size set: switching font changes the voice of the page, not its size (font-size-adjust).
 */
export const MANUSCRIPT_ADJUST = 'ex-height 0.507'

/**
 * The font the text is set in: in Revise and Read, the one chosen for reading back, so the
 * writer's own words look new to them.
 */
export function manuscriptFont(p: EditorPrefs, way?: WriteWay): EditorPrefs['font'] {
  return (way === 'revise' || way === 'read') && p.reviseFont ? p.reviseFont : p.font
}

/** The writer's editor preferences as the CSS variables SceneEditor and the Write column read. */
export function manuscriptVars(p: EditorPrefs, way?: WriteWay): Record<string, string> {
  return {
    '--manuscript-font': editorFontCss(manuscriptFont(p, way)),
    // The interface size (Settings › Appearance) zooms the app; the text keeps the size set here.
    '--manuscript-size': `calc(${p.size}px / var(--ui-zoom, 1))`,
    '--manuscript-adjust': MANUSCRIPT_ADJUST,
    '--manuscript-leading': LEADING[p.leading],
    '--manuscript-measure': `calc(${MEASURE[p.width]} / var(--ui-zoom, 1))`,
    '--manuscript-japanese': japaneseFontCss(manuscriptFont(p, way)),
    '--manuscript-hindi': hindiFontCss(manuscriptFont(p, way)),
    '--manuscript-leading-japanese': LEADING_JA[p.leading],
    '--manuscript-chars': String(CHARACTERS[p.width]),
    '--manuscript-tracking': TRACKING[p.letterSpacing],
    '--manuscript-word-spacing': WORD_SPACING[p.wordSpacing],
  }
}

/** The line's measure in pixels, for what lays itself out around the text (focus's page). */
export function measurePx(p: EditorPrefs): number {
  return parseInt(MEASURE[p.width], 10)
}

// The chat reads at interface sizes, so its spacing starts closer than the manuscript's.
const CHAT_LEADING: Record<EditorPrefs['chatLeading'], string> = {
  tight: '1.3',
  normal: '1.45',
  loose: '1.75',
}

/** The chat's font: its own, or Write's when it follows Write. */
export function chatFont(p: EditorPrefs): EditorPrefs['font'] {
  return p.chatFont || p.font
}

/** Ask Shiro's text (replies and your messages) as the CSS variables `--type-chat` reads. */
export function chatVars(p: EditorPrefs): Record<string, string> {
  return {
    '--chat-font': editorFontCss(chatFont(p)),
    '--chat-size': `calc(${p.chatSize}px / var(--ui-zoom, 1))`,
    '--chat-leading': CHAT_LEADING[p.chatLeading],
  }
}
