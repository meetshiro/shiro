import { describe, expect, it } from 'vitest'
import {
  highlightCitation,
  highlightData,
  highlightQuote,
  highlights,
  MemoryFs,
  pageLocator,
  pageOffset,
  sourcePdf,
  World,
  type Highlight,
} from '../src'

async function source(data: Record<string, unknown>) {
  const fs = new MemoryFs({ 'Research/.keep': '' })
  const w = await World.open(fs, 'Research')
  const e = await w.create('source', 'Lamps and Lamplighters', { key: 'harlow2019', ...data })
  return { w, e }
}

describe('highlights', () => {
  it('reads colour, note, page and boxes, and writes them back the same', async () => {
    const h: Highlight = {
      text: 'not one lamp was lit',
      locator: 'p. 301',
      color: 'evidence',
      note: 'The strike',
      page: 57,
      rects: [[0.1, 0.2, 0.5, 0.02]],
    }
    const { w, e } = await source({ highlights: [highlightData(h)] })
    expect(highlights(w.get(e.id)!)).toEqual([h])
    // Quote is the default colour and is not written.
    expect(highlightData({ text: 'x', locator: '', color: 'quote' })).toEqual({
      text: 'x',
      locator: '',
    })
  })

  it('drops boxes and colours it cannot read', async () => {
    const { e } = await source({
      highlights: [{ text: 'a', locator: '1', color: 'red', rects: [[1, 2]], page: 0 }],
    })
    expect(highlights(e)).toEqual([{ text: 'a', locator: '1' }])
  })

  it('finds the PDF and turns pages into locators', async () => {
    const { w, e } = await source({ page_offset: 244 })
    const withPdf = await w.addMedia(e.id, 'Lamps.pdf', new Uint8Array([37, 80, 68, 70]))
    expect(sourcePdf(withPdf)).toBe('Research/Sources/assets/Lamps.pdf')
    expect(pageOffset(withPdf)).toBe(244)
    expect(pageLocator(57, null, 244)).toBe('p. 301')
    expect(pageLocator(3, 'xii')).toBe('p. xii')
    expect(pageLocator(5, '5', 10)).toBe('p. 15')
  })

  it('cites a highlight, alone or as a quote', () => {
    const h = { text: 'not one lamp\nwas lit', locator: 'p. 301' }
    expect(highlightCitation('harlow2019', h)).toBe('[@harlow2019, p. 301]')
    expect(highlightCitation('harlow2019', { text: 'x', locator: '12' })).toBe(
      '[@harlow2019, p. 12]',
    )
    expect(highlightQuote('harlow2019', h)).toBe('> not one lamp was lit [@harlow2019, p. 301]')
  })
})
