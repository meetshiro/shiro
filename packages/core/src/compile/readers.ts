/**
 * Reading devices for the ebook preview. Each has its screen (CSS pixels at the device's own
 * scale), the margins, type and colours its reading app uses when a book leaves them to the
 * reader, as Shiro's EPUBs do, and its light and dark reading themes. The colours are the
 * device's screen, not Shiro's.
 */
export const READERS = [
  'kindle-paperwhite',
  'kindle-fire',
  'phone',
  'tablet',
  'apple-books',
] as const
export type ReaderId = (typeof READERS)[number]

export const READER_THEMES = ['light', 'dark'] as const
export type ReaderTheme = (typeof READER_THEMES)[number]

/** The reader's text size setting, around the app's default. */
export const READER_SIZES = ['small', 'medium', 'large'] as const
export type ReaderSize = (typeof READER_SIZES)[number]

export interface ReaderDevice {
  screen: { width: number; height: number }
  /** What the app keeps above the text (the title) and below it (the page). */
  bars: { top: number; bottom: number }
  /** Margins around the text, inside the bars. */
  margin: { x: number; y: number }
  font: string
  /** Text size in pixels at the medium setting, and the line height. */
  size: number
  leading: number
  themes: Record<ReaderTheme, { paper: string; ink: string; muted: string }>
  /** E-ink shows greys only. */
  eink: boolean
  /** The book title above the text. */
  title: boolean
  /** Below the text: Kindle says "Page 12 of 340" on the left, the others "12 of 340" centred. */
  progress: 'page' | 'count'
}

export const READER_DEVICES: Record<ReaderId, ReaderDevice> = {
  'kindle-paperwhite': {
    screen: { width: 412, height: 550 },
    bars: { top: 22, bottom: 26 },
    margin: { x: 26, y: 8 },
    font: 'Bookerly, Georgia, "Times New Roman", serif',
    size: 17,
    leading: 1.45,
    themes: {
      light: { paper: '#efeee9', ink: '#141414', muted: '#5a5a5a' },
      dark: { paper: '#0b0b0b', ink: '#ededed', muted: '#a0a0a0' },
    },
    eink: true,
    title: false,
    progress: 'page',
  },
  'kindle-fire': {
    screen: { width: 600, height: 960 },
    bars: { top: 40, bottom: 36 },
    margin: { x: 40, y: 12 },
    font: 'Bookerly, Georgia, "Times New Roman", serif',
    size: 20,
    leading: 1.45,
    themes: {
      light: { paper: '#ffffff', ink: '#000000', muted: '#6b6b6b' },
      dark: { paper: '#000000', ink: '#d6d6d6', muted: '#8a8a8a' },
    },
    eink: false,
    title: true,
    progress: 'page',
  },
  phone: {
    screen: { width: 412, height: 892 },
    bars: { top: 52, bottom: 40 },
    margin: { x: 22, y: 8 },
    font: 'Literata, Georgia, "Times New Roman", serif',
    size: 18,
    leading: 1.5,
    themes: {
      light: { paper: '#ffffff', ink: '#202124', muted: '#5f6368' },
      dark: { paper: '#121212', ink: '#e3e3e3', muted: '#9aa0a6' },
    },
    eink: false,
    title: true,
    progress: 'count',
  },
  tablet: {
    screen: { width: 820, height: 1180 },
    bars: { top: 48, bottom: 44 },
    margin: { x: 72, y: 16 },
    font: 'Georgia, "Times New Roman", serif',
    size: 21,
    leading: 1.5,
    themes: {
      light: { paper: '#ffffff', ink: '#1c1c1e', muted: '#6e6e73' },
      dark: { paper: '#1c1c1e', ink: '#e5e5e7', muted: '#98989d' },
    },
    eink: false,
    title: true,
    progress: 'count',
  },
  'apple-books': {
    screen: { width: 393, height: 852 },
    bars: { top: 88, bottom: 52 },
    margin: { x: 28, y: 8 },
    font: '"Iowan Old Style", Palatino, "Palatino Linotype", Georgia, serif',
    size: 19,
    leading: 1.45,
    themes: {
      light: { paper: '#ffffff', ink: '#000000', muted: '#8e8e93' },
      dark: { paper: '#121212', ink: '#c8c8c8', muted: '#7c7c80' },
    },
    eink: false,
    title: true,
    progress: 'count',
  },
}

const SCALE: Record<ReaderSize, number> = { small: 0.85, medium: 1, large: 1.25 }

/**
 * The reading app's stylesheet, after the book's own: the text laid out in columns one screen
 * wide, so each column is a page and turning a page scrolls by the width of the screen.
 */
export function readerCss(
  id: ReaderId,
  theme: ReaderTheme,
  size: ReaderSize = 'medium',
  /** A Japanese book: its own faces, not the device's Latin one. Vertical pages follow downwards. */
  japanese?: 'horizontal' | 'vertical',
): string {
  const d = READER_DEVICES[id]
  const c = d.themes[theme]
  const px = Math.round(d.size * SCALE[size] * 10) / 10
  return `
html { height: 100%;${japanese === 'vertical' ? ' width: 100vw;' : ''} overflow: hidden; background: ${c.paper}; }
body { margin: 0; height: 100%; box-sizing: border-box; padding: ${d.margin.y}px ${d.margin.x}px;
  ${japanese === 'vertical' ? `width: 100vw; column-width: 100vh; column-gap: ${d.margin.y * 2}px` : `column-width: 100vw; column-gap: ${d.margin.x * 2}px`}; column-fill: auto; overflow: hidden;
  ${japanese ? `font-size: ${px}px` : `font: ${px}px/${d.leading} ${d.font}`}; color: ${c.ink}; background: ${c.paper}; }
section + section { break-before: column; }
a { color: inherit; }
img { max-width: 100%; max-height: calc(100vh - ${d.margin.y * 2}px); object-fit: contain; }
${d.eink ? 'img { filter: grayscale(1); }\n' : ''}`.trimStart()
}
