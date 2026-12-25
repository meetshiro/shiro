import { describe, expect, it } from 'vitest'
import {
  applyBookTemplate,
  applyWhatsNew,
  MemoryFs,
  parseBookTemplate,
  Vault,
  whatsNew,
  type BookTemplate,
} from '../src'
import { HARBOUR } from './fixtures/subtemplates'

function tpl(version: string, edit: (f: Record<string, string>) => void = () => {}): BookTemplate {
  const files = { ...HARBOUR }
  files['template.md'] = files['template.md']!.replace(
    'name: Harbour\n',
    `name: Harbour\nversion: '${version}'\n`,
  )
  edit(files)
  const r = parseBookTemplate(files, 'harbour', 'en')
  if (!r.template || r.problems.length) throw new Error(r.problems.join('; '))
  return r.template
}

describe('What’s new, known defects (templates-review)', () => {
  it('T: What’s new drops setup answers of a question the new version no longer asks', async () => {
    const mood = (f: Record<string, string>) => {
      f['template.md'] = f['template.md']!.replace(
        'ask:\n',
        'ask:\n  - id: mood\n    question: What mood?\n    type: text\n',
      )
    }
    const t1 = tpl('1.0', mood)
    const v = await Vault.create(new MemoryFs(), {
      title: 'X',
      book: { genre: 'romance', fiction: true, shape: 'book', format: 'prose' },
      language: 'en',
    })
    await applyBookTemplate(v, {
      template: t1,
      book: null,
      scene: null,
      target: 80000,
      start: 'chapters',
      starter: { chapter: 'Chapter 1', scene: 'Scene 1' },
      answers: { mood: 'grim', timeline: 'two' },
    })
    const t2 = tpl('1.1', (f) => {
      f['binder.yaml'] = f['binder.yaml']!.replace(
        '  - { title: Premise, template: premise }\n',
        '  - { title: Premise, template: premise }\n  - { title: Charts }\n',
      )
    })
    await whatsNew(v, t2)
    await applyWhatsNew(v, t2, { ids: ['note:note.charts'], copyName: (x) => x })
    expect((v.project.setup as { answers: Record<string, string> }).answers.mood).toBe('grim')
  })
})
