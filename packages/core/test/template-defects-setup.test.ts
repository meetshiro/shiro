import { describe, expect, it } from 'vitest'
import {
  addFromTemplate,
  builtinTemplates,
  MemoryFs,
  templateStructures,
  Vault,
  World,
  type BookTemplate,
} from '../src'

// Known defects from the template review of 14 November 2026 (docs/templates/README.md,
// “Set up again”): each `it.fails` passes once its defect is fixed, and then becomes a plain `it`.

const answers = {
  premise: 'A wedding baker fakes a romance with the grumpy rival next door.',
  'lead-1': 'Nell',
  'lead-1-type': 'sunshine',
  'lead-2': 'Theo',
  'lead-2-type': 'grumpy',
  together: 'competition',
  tropes: 'fake-dating',
  heat: 'open',
}
type N = { kind: string; title: string; meta: Record<string, unknown>; children: N[]; id: string }
const scenes = (n: N[]): N[] => n.flatMap((c) => (c.kind === 'scene' ? [c] : scenes(c.children)))

describe('Set up again, known defects (templates-review)', () => {
  it('adds back a trashed card without doubling the scenes of its sequence', async () => {
    const t = builtinTemplates('en').find((x) => x.id === 'romance') as BookTemplate
    const { book } = templateStructures(t, 'en')
    const v = await Vault.create(new MemoryFs(), {
      title: 'Sugar Rush',
      book: { genre: 'romance', fiction: true, shape: 'book', format: 'prose' },
      language: 'en',
      start: true,
      starter: { chapter: 'Chapter 1', scene: 'Scene 1' },
      setup: { answers },
    })
    const kiss = scenes(v.manuscript.children as never).find(
      (s) => s.meta.slot === 'beat.first-kiss',
    )!
    await v.trash(kiss.id)
    await addFromTemplate(v, { template: t, answers, book, world: await World.open(v.fs, 'World') })
    const titles = scenes(v.manuscript.children as never).map((s) => s.title)
    // "Too close" and "The morning after the kiss" were still in the book: only the kiss comes back.
    expect(titles.filter((x, i) => titles.indexOf(x) !== i)).toEqual([])
  })
})
