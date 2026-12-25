import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { pageRect } from '../src/uiZoom'

const root = resolve(__dirname, '..')

// The interface size is a zoom on <html>, and a viewport unit is not divided by it: at 125 %,
// `max-height: calc(100vh - 64px)` is taller than the window and the dialog's last button cannot be
// reached. base.css gives the same lengths in the interface's own pixels (--vh, --vw, --dvh,
// --dvw), and every style is written with those.
describe('viewport lengths', () => {
  it('are written with the zoom-aware units, never a plain vh or vw', () => {
    const offenders: string[] = []
    const walk = (dir: string) => {
      for (const f of readdirSync(dir)) {
        const p = join(dir, f)
        if (statSync(p).isDirectory()) walk(p)
        else if (/\.(vue|ts|css)$/.test(f) && !/tokens\.css$/.test(f)) {
          readFileSync(p, 'utf8')
            .split('\n')
            .forEach((line, i) => {
              // base.css defines the units from the plain ones, and an @property's first value
              // must be a plain length.
              if (/^\s*--d?v[hw]:/.test(line) || /initial-value/.test(line)) return
              if (/(?<![\w.-])\d+(?:\.\d+)?d?v[hw]\b/.test(line)) {
                offenders.push(`${p.slice(root.length + 1)}:${i + 1}`)
              }
            })
        }
      }
    }
    walk(join(root, 'src'))
    expect(offenders).toEqual([])
  })

  it('are defined once, divided by the interface zoom', () => {
    const css = readFileSync(join(root, 'src/styles/base.css'), 'utf8')
    for (const unit of ['vw', 'vh', 'dvw', 'dvh']) {
      expect(css).toContain(`--${unit}: calc(1${unit} / var(--ui-zoom, 1));`)
    }
  })
})

// The editor's coordsAtPos gives a place in the text as four edges, with no size: pageRect takes it
// as it is, so a pop-up at the caret is placed by the same reading as one beside an element.
describe('pageRect', () => {
  it('gives a box read without a size its width and height', () => {
    expect(pageRect({ left: 10, top: 20, right: 12, bottom: 44 })).toEqual({
      left: 10,
      top: 20,
      right: 12,
      bottom: 44,
      width: 2,
      height: 24,
      x: 10,
      y: 20,
    })
  })

  it('keeps the size a box came with', () => {
    const r = pageRect({ left: 10, top: 20, right: 110, bottom: 70, width: 100, height: 50 })
    expect([r.width, r.height]).toEqual([100, 50])
  })
})
