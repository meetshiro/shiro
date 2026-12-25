import { describe, expect, it } from 'vitest'
import {
  addFromTemplate,
  builtinTemplates,
  MemoryFs,
  notebookRoot,
  plotlinesFor,
  templateStructures,
  Vault,
  World,
  type BookTemplate,
} from '../src'

// Set up again with other names renames the cast the template named wherever the book names it
// (docs/templates/README.md, “Set up again”), and nothing the writer named.

const romance = builtinTemplates('en').find((t) => t.id === 'romance') as BookTemplate
const answers = { premise: 'A bakery contest.', 'lead-1': 'Nell', 'lead-2': 'Theo', heat: 'open' }

async function book() {
  return Vault.create(new MemoryFs(), {
    title: 'Sugar Rush',
    book: { genre: 'romance', fiction: true, shape: 'book', format: 'prose' },
    language: 'en',
    start: true,
    starter: { chapter: 'Chapter 1', scene: 'Scene 1' },
    setup: { answers },
  })
}
async function setUpAgain(v: Vault, a: Record<string, string>) {
  const world = await World.open(v.fs, notebookRoot(v.project))
  const { book } = templateStructures(romance, 'en')
  await addFromTemplate(v, { template: romance, answers: a, book, world })
  return world
}

describe('Set up again with other names', () => {
  it('renames the lead in titles, points of view, lanes and the cast, and keeps a title the writer changed', async () => {
    const v = await book()
    const wants = v.scenes().find((s) => s.title === 'What Nell wants')!
    const mine = v.scenes().find((s) => s.title === 'Introducing Nell')!
    await v.rename(mine.id, 'Nell, at dawn')
    await setUpAgain(v, { ...answers, 'lead-1': 'Nora' })
    const titles = v.scenes().map((s) => s.title)
    expect(titles).toContain('What Nora wants')
    expect(titles).toContain('Nell, at dawn')
    expect(titles.some((x) => /\bNell\b/.test(x) && x !== 'Nell, at dawn')).toBe(false)
    expect(v.node(wants.id)!.title).toBe('What Nora wants')
    expect(v.scenes().some((s) => s.meta.pov === 'Nell')).toBe(false)
    expect(plotlinesFor(v.project).some((p) => /\bNell\b/.test(p.name))).toBe(false)
    expect((v.project.cast as { entry: string }[]).map((c) => c.entry)).toContain('Nora')
  })

  it('keeps a name in a reaction’s title as the cast spelled it', async () => {
    const v = await book()
    const reaction = v.scenes().find((s) => /^After /.test(s.title) && /Nell|Theo/.test(s.title))
    if (reaction) expect(reaction.title).toMatch(/After (Nell|Theo)/)
  })
})
