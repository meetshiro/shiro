import { describe, expect, it } from 'vitest'
import {
  bookTemplateFiles,
  builtinTemplates,
  parseBookTemplate,
  splitScene,
  takeTemplate,
  type BookTemplate,
  type ItemTemplate,
} from '../src'
import { bookFrom, everything, library, words } from './fixtures/save-template'

// A book the writer has worked on, saved as a template (docs/templates/README.md,
// “Save project as template”): scenes added, deleted, split, a library template taken. The saved
// template reads, holds none of the writer's names, and gives each scene one slot.

const template = (id: string) => builtinTemplates('en').find((t) => t.id === id) as BookTemplate

async function worked(t: BookTemplate, answers: Record<string, string> = {}) {
  const v = await bookFrom(t, answers)
  const first = v.outline().chapters[0]!
  // Added at the top of the first chapter: it pushes the template's scenes down.
  await v.createScene(first.id, 'Marguerite at the market', 0, 'She haggles.\n')
  // One of the template's scenes deleted, another split.
  const scenes = v.scenes()
  await v.trash(scenes[scenes.length - 1]!.id)
  const cut = scenes[2]!
  await v.saveScene(cut.id, 'The first half.\n\n***\n\nThe second half.\n')
  await splitScene(v, cut.id, 'The first half.\n', 'The second half.\n', {
    title: 'The second half',
    snapshot: 'Before',
  })
  // A script's scene template taken into a prose book.
  const coldOpen = library('en').find((x) => x.kind === 'scene' && x.id === 'cold-open')
  if (coldOpen) await takeTemplate(v, coldOpen as ItemTemplate, library('en'))
  return v
}

const slots = (t: BookTemplate) => {
  const out: string[] = []
  const walk = (fs: NonNullable<BookTemplate['binder']>['folders']) => {
    for (const f of fs) {
      for (const s of f.scenes) if (s.slot) out.push(s.slot)
      walk(f.folders)
    }
  }
  walk(t.binder?.folders ?? [])
  return out
}

describe('a book the writer has worked on, saved as a template', () => {
  for (const id of ['how-to-book', 'romance'])
    it(`${id}: reads with no problem, names no one, and gives each scene one slot`, async () => {
      const t = template(id)
      const v = await worked(t, id === 'romance' ? { 'lead-1': 'Marguerite' } : {})
      const { files } = await bookTemplateFiles(
        v,
        { id: 'saved', name: 'Saved' },
        everything,
        words,
        t,
      )
      const r = parseBookTemplate(files, 'saved', 'en')
      expect(r.problems, JSON.stringify(r.problems)).toEqual([])
      // A cast member's name never: a title of the writer's own in a binder is kept, as written.
      if (id === 'romance')
        expect(Object.values(files).join('\n').toLowerCase()).not.toContain('marguerite')
      const all = slots(r.template!)
      expect(all.filter((x, i) => all.indexOf(x) !== i)).toEqual([])
    })
})
