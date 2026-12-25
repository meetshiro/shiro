import { describe, expect, it } from 'vitest'
import {
  absences,
  buildStoryData,
  computeView,
  MemoryFs,
  parseView,
  SHIPPED_VIEWS,
  Vault,
  World,
  type MatrixData,
  type LineData,
  type ShareData,
} from '../src'

const scene = (id: string, meta: string) =>
  `---\nid: ${id}\ntype: scene\n${meta}---\n\nText of ${id}.\n`

async function book() {
  const files: Record<string, string> = {
    '.shiro/project.json': JSON.stringify({
      id: 'B1',
      title: 'One',
      type: 'novel',
      language: 'en',
    }),
  }
  // Twelve chapters: Mara in each, Oren in 1, 2 and 12 only.
  for (let c = 1; c <= 12; c++) {
    const cast = c <= 2 || c === 12 ? '["[[Mara]]", "[[Oren]]"]' : '["[[Mara]]"]'
    const n = String(c).padStart(2, '0')
    files[`Manuscript/${n} Chapter ${c}/01 S.md`] = scene(
      `S${n}`,
      `pov: "[[Mara]]"\ncast: ${cast}\nlocation: "[[Harbour]]"\ntension: ${c % 10 || 1}\n${c === 3 ? 'ai_filled: [tension]\n' : ''}`,
    )
  }
  const v = await Vault.open(new MemoryFs(files))
  const w = await World.open(new MemoryFs(), 'World')
  await w.create('character', 'Mara Vey', { aliases: ['Mara'] })
  await w.create('character', 'Oren')
  await w.create('place', 'Harbour')
  return buildStoryData({
    books: [{ vault: v }],
    entries: w
      .list()
      .map((e) => ({ id: e.id, name: e.name, kind: e.kind, aliases: e.aliases, data: e.data })),
    types: [],
  })
}
const view = (id: string) => SHIPPED_VIEWS.find((v) => v.id === id)!

describe('views Shiro ships (docs/analysis 16.2)', () => {
  it('Appearances by chapter outlines an absence of more than a quarter of the book', async () => {
    const d = await book()
    const m = computeView(d, view('appearances')) as MatrixData
    expect(m.x).toHaveLength(12)
    const oren = m.rows.findIndex((r) => r.label === 'Oren')
    expect(m.cells[oren]!.slice(0, 3)).toEqual([1, 1, 0])
    expect(m.gaps).toEqual([{ row: oren, from: 2, to: 10 }])
    expect(absences([1, 0, 0, 1])).toEqual([{ from: 1, to: 2 }])
    expect(absences([1, 0, 1, 1])).toEqual([])
  })

  it('Ratings draws each rating and number field, with what Shiro filled hollow', async () => {
    const d = await book()
    const r = computeView(d, view('ratings'), {
      fields: [{ key: 'tension', name: 'Tension', type: 'rating' }],
    }) as LineData
    expect(r.series[0]!.values.slice(0, 3)).toEqual([1, 2, 3])
    expect(r.series[0]!.found.slice(0, 4)).toEqual([false, false, true, false])
  })

  it('on the Board, draws what the scenes hold, whoever filled it, with nothing hollow', async () => {
    const d = await book()
    const r = computeView(d, view('ratings'), {
      fields: [{ key: 'tension', name: 'Tension', type: 'rating' }],
      kept: true,
    }) as LineData
    // Shiro filled chapter 3's tension in the front matter: it is the scene's, so it is drawn.
    expect(r.series[0]!.values.slice(0, 3)).toEqual([1, 2, 3])
    expect(r.series[0]!.found.some(Boolean)).toBe(false)
  })

  it('Cast by scene, POV share, Places and Words', async () => {
    const d = await book()
    const cast = computeView(d, view('cast')) as MatrixData
    expect(cast.rows.map((r) => r.label)).toEqual(['Mara Vey', 'Oren'])
    expect(cast.cells[0]![0]).toBe('pov')
    expect(cast.cells[1]![0]).toBe('cast')
    expect(cast.cells[1]![5]).toBeNull()
    const pov = computeView(d, view('pov')) as ShareData
    expect(pov.values).toEqual(['Mara Vey'])
    expect(pov.counts[0]).toEqual([1])
    expect((computeView(d, view('places')) as MatrixData).rows.map((r) => r.label)).toEqual([
      'Harbour',
    ])
    expect((computeView(d, view('words')) as LineData).series[0]!.values[0]).toBe(3)
  })

  it('a view file with a query series', async () => {
    const d = await book()
    const v = parseView({
      id: 't',
      name: 'Tension',
      type: 'line',
      x: 'scenes',
      series: [{ name: 'Tension', query: 'scenes show first tension' }],
    })!
    const r = computeView(d, v) as LineData
    expect(r.series[0]!.values.slice(0, 2)).toEqual([1, 2])
    const m = computeView(
      d,
      parseView({
        id: 'm',
        name: 'M',
        type: 'heatmap',
        rows: 'entries character',
        columns: 'chapters',
        cell: 'appears',
      })!,
    ) as MatrixData
    expect(m.gaps?.length).toBe(1)
  })
})
