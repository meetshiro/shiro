import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
// @ts-expect-error: plain ESM build script without types
import { loadTokens, palette, tailwindTheme, tokensCss } from '../scripts/build-tokens.mjs'
import { TINTS } from '../src/stores/ui'

const root = resolve(__dirname, '..')
const tokens = loadTokens()

function hex(v: string): [number, number, number] {
  const h = v.replace('#', '')
  const full = h.length === 3 ? [...h].map((c) => c + c).join('') : h.slice(0, 6)
  return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) / 255) as [number, number, number]
}
function luminance(v: string) {
  const [r, g, b] = hex(v).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!
}
function contrast(a: string, b: string) {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p)
  return (x! + 0.05) / (y! + 0.05)
}
/** Each theme with every reading variant: no tint or one, standard or high contrast. */
type Variant = { contrast: string | null; tint: string | null }
const variants: Variant[] = [
  null,
  ...tokens.color.variants.contrast.map((c: { id: string }) => c.id),
].flatMap((contrast) =>
  [null, ...tokens.color.variants.tints.values.map((t: { id: string }) => t.id)].map((tint) => ({
    contrast,
    tint,
  })),
)
const colours = (theme: string, v: Variant = { contrast: null, tint: null }) =>
  Object.fromEntries(palette(tokens, theme, v) as [string, string][])
const named = (v: Variant) =>
  [v.tint, v.contrast && `${v.contrast} contrast`].filter(Boolean).join(', ')

/** A translucent rgba() colour laid over an opaque ground. */
/** `share` of one colour mixed into another, as CSS color-mix in srgb does. */
function mix(a: string, b: string, share: number): string {
  const x = hex(a)
  const y = hex(b)
  const c = x.map((v, i) => Math.round((v * share + y[i]! * (1 - share)) * 255))
  return `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`
}

function over(top: string, ground: string): string {
  const m = /^rgba\((\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\)$/.exec(top)
  if (!m) return top
  const a = Number(m[4])
  const g = hex(ground)
  return `#${[1, 2, 3]
    .map((i, j) => Math.round(Number(m[i]) * a + g[j]! * 255 * (1 - a)))
    .map((c) => c.toString(16).padStart(2, '0'))
    .join('')}`
}

describe('design tokens', () => {
  it('keeps menu text readable on the lifted surface, in every reading variant', () => {
    for (const theme of ['paper', 'ink']) {
      for (const v of variants) {
        const c = colours(theme, v)
        for (const text of ['ink', 'ink-muted']) {
          expect(
            contrast(c[text]!, c.lift!),
            `${text} on lift in ${theme} ${named(v)}`,
          ).toBeGreaterThanOrEqual(4.5)
        }
      }
    }
  })

  it('generated CSS is up to date with tokens.json (run pnpm --filter @shiro/ui tokens)', () => {
    expect(readFileSync(join(root, 'src/styles/tokens.css'), 'utf8')).toBe(tokensCss(tokens))
    expect(readFileSync(join(root, 'src/styles/tailwind-theme.css'), 'utf8')).toBe(
      tailwindTheme(tokens),
    )
  })

  // Text pairs from the brand book: every one passes 4.5:1 in Paper and Ink.
  const pairs: [string, string[]][] = [
    ['ink', ['desk', 'rail', 'sheet', 'sheet-sunken', 'panel', 'card', 'card-inset']],
    ['ink-muted', ['desk', 'rail', 'sheet', 'sheet-sunken', 'panel', 'card', 'card-inset']],
    ['ink-faint', ['desk', 'sheet', 'sheet-sunken', 'panel', 'card']],
    ['rail-fg', ['rail']],
    ['ai', ['sheet', 'ai-soft', 'panel']],
    ['on-ai', ['ai']],
    ['on-ink', ['ink']],
    ['on-vermilion', ['vermilion']],
    ['success', ['sheet']],
    ['warning', ['sheet']],
    ['danger', ['sheet']],
  ]
  for (const theme of ['paper', 'ink']) {
    for (const v of variants) {
      const c = colours(theme, v)
      const label = `${theme}${named(v) ? ` (${named(v)})` : ''}`
      for (const [fg, grounds] of pairs) {
        for (const bg of grounds) {
          it(`${fg} on ${bg} passes 4.5:1 in ${label}`, () => {
            expect(contrast(c[fg]!, c[bg]!)).toBeGreaterThanOrEqual(4.5)
          })
        }
      }
      it(`control borders and the focus ring pass 3:1 in ${label}`, () => {
        for (const bg of ['sheet', 'sheet-sunken', 'panel']) {
          expect(contrast(c['line-control']!, c[bg]!)).toBeGreaterThanOrEqual(3)
          expect(contrast(c.focus!, c[bg]!)).toBeGreaterThanOrEqual(3)
        }
      })
      it(`collaborator colours stand out from the sheet at 3:1 in ${label}`, () => {
        for (const n of [1, 2, 3, 4, 5])
          for (const bg of ['sheet', 'sheet-sunken'])
            expect(contrast(c[`peer-${n}`]!, c[bg]!)).toBeGreaterThanOrEqual(3)
      })
      it(`the eight chart colours stand out from the sheet at 3:1 in ${label}`, () => {
        // BoardCharts.vue and CalendarMonths.vue draw with var(--chart-1) to var(--chart-8): a
        // colour the tokens do not define draws in black.
        const chart = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => c[`chart-${n}`]!)
        expect(new Set(chart).size).toBe(8)
        for (const colour of chart)
          for (const bg of ['sheet', 'sheet-sunken', 'card'])
            expect(contrast(colour, c[bg]!)).toBeGreaterThanOrEqual(3)
      })
      it(`a collaborator’s selection and name label keep the text at 4.5:1 in ${label}`, () => {
        // SceneEditor.vue: color-mix(in srgb, var(--peer-n) 22%, var(--sheet)).
        for (const n of [1, 2, 3, 4, 5])
          expect(contrast(c.ink!, mix(c[`peer-${n}`]!, c.sheet!, 0.22))).toBeGreaterThanOrEqual(4.5)
      })
      it(`the line ruler keeps the manuscript at 4.5:1 in ${label}`, () => {
        expect(contrast(c.ink!, over(c.ruler!, c.sheet!))).toBeGreaterThanOrEqual(4.5)
      })
    }
  }

  it('high contrast is stronger than standard for every text pair', () => {
    for (const theme of ['paper', 'ink']) {
      const base = colours(theme)
      const high = colours(theme, { contrast: 'high', tint: null })
      for (const [fg, grounds] of pairs)
        for (const bg of grounds)
          expect(contrast(high[fg]!, high[bg]!)).toBeGreaterThanOrEqual(
            contrast(base[fg]!, base[bg]!),
          )
    }
  })

  it('a tint keeps the order of surfaces, from desk to sheet', () => {
    const order = ['desk', 'rail', 'sheet']
    for (const theme of ['paper', 'ink'])
      for (const v of variants.filter((x) => x.tint)) {
        const l = order.map((k) => luminance(colours(theme, v)[k]!))
        const base = order.map((k) => luminance(colours(theme)[k]!))
        for (let i = 1; i < order.length; i++)
          expect(Math.sign(l[i]! - l[i - 1]!)).toBe(Math.sign(base[i]! - base[i - 1]!))
      }
  })

  it('Settings offers the tints the tokens define', () => {
    expect(TINTS.filter((t) => t !== 'none')).toEqual(
      tokens.color.variants.tints.values.map((t: { id: string }) => t.id),
    )
  })

  it('the stylesheet has a block for each tint and for high contrast, in both themes', () => {
    const css = tokensCss(tokens)
    for (const v of variants.filter((x) => !x.contrast && x.tint))
      for (const sel of [
        `[data-tint='${v.tint}']:not([data-theme='ink'])`,
        `[data-theme='ink'][data-tint='${v.tint}']`,
        `[data-theme='system'][data-tint='${v.tint}']`,
      ])
        expect(css).toContain(sel)
    expect(css.indexOf("[data-contrast='high']")).toBeGreaterThan(css.lastIndexOf('[data-tint='))
  })
})

describe('packages/ui', () => {
  it('has no hard-coded hex colours outside the generated token files', () => {
    const offenders: string[] = []
    const walk = (dir: string) => {
      for (const f of readdirSync(dir)) {
        const p = join(dir, f)
        if (statSync(p).isDirectory()) walk(p)
        // The sample project's image files and the painted focus scenes carry their own colours;
        // they are content, not interface. So are the invented apps a story screen draws, the
        // dawn pond painted on the update card, the credit card's pond, the night pond of a deck's
        // table, and the Practice Deck's table, its wood and its lamp, the festive glass of a new
        // plan, and the bookcloth and gilt of a pile of books, dark in both themes as bound books
        // are. So are the type set on a book cover and the white behind an account photo: both are
        // part of the picture made, and so are the flag colours of a language and of a spelling.
        else if (
          /\.(vue|ts|css)$/.test(f) &&
          !/tokens\.css$|tailwind-theme\.css$|sample-world\.ts$|stillWater\.ts$|hacker\.ts$|synthwave\.ts$|mist\.ts$|farWaters\.ts$|afterHours\.ts$|blueHour\.ts$|midnightTrain\.ts$|midnightTrainPainter\.ts$|monet\.ts$|monetPainter\.ts$|UpdatePond\.vue$|CreditPond\.vue$|story-screens\.css$|tableScene\.ts$|practiceScene\.ts$|FestiveGlass\.vue$|bookPile\.ts$|book-pile\.css$|coverType\.ts$|accountPhoto\.ts$|LanguageFlag\.vue$|SpellingFlag\.vue$/.test(
            f,
          )
        ) {
          const src = readFileSync(p, 'utf8')
          if (/#[0-9a-fA-F]{3,8}\b/.test(src.replace(/['"]#\/[^'"]*['"]/g, ''))) offenders.push(p)
        }
      }
    }
    walk(join(root, 'src'))
    expect(offenders).toEqual([])
  })
})

describe('side lists', () => {
  const files = [
    'src/components/base/SectionList.vue',
    'src/components/world/WorldOutline.vue',
    'src/components/world/WorldOutlineRows.vue',
    'src/components/write/OutlineTicks.vue',
    'src/components/whiteboard/CanvasBinder.vue',
  ]
  it.each(files)('%s takes its type and its states from the tokens', (file) => {
    const css = readFileSync(join(root, file), 'utf8').split('<style')[1] ?? ''
    expect(css).not.toMatch(/font:\s*\d/)
    expect(css).not.toMatch(/font-weight:\s*[5-9]00/)
    expect(css).not.toMatch(/background:\s*var\(--(hover|sheet-sunken)\)/)
  })
})
