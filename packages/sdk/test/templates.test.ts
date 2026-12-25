import { describe, expect, it } from 'vitest'
import {
  checkPluginCode,
  manifestFiles,
  parseManifest,
  pluginCategories,
  pluginLayers,
  usesAi,
} from '../src'

const base = {
  id: 'com.example.noir',
  name: 'Noir kit',
  version: '0.1.0',
  description: 'Templates.',
  author: 'Shiro',
  repository: 'https://github.com/example/noir',
  permissions: [],
  contributes: {},
}

describe('templates in the manifest (docs/templates)', () => {
  it('reads a plugin of templates: files and book template folders, no AI', () => {
    const r = parseManifest({ ...base, templates: ['templates/letter.md', 'templates/casebook/'] })
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(pluginLayers(r.manifest)).toEqual(['templates'])
    expect(pluginCategories(r.manifest)).toEqual(['templates'])
    expect(usesAi(r.manifest)).toBe(false)
    expect(manifestFiles(r.manifest)).toEqual([
      'templates/letter.md',
      'templates/casebook/template.md',
    ])
    const bad = parseManifest({ ...base, templates: ['../out.md', 'letter.txt'] })
    expect(bad.ok).toBe(false)
  })

  it('checks templates like the gallery does', () => {
    const r = parseManifest({ ...base, templates: ['t/letter.md', 't/casebook'] })
    if (!r.ok) throw new Error('manifest')
    const problems = checkPluginCode({
      manifest: r.manifest,
      files: {
        't/letter.md': '---\ntemplate: scene\nname: Letter\n---\n\n> Who? {{scene.body}}\n',
        't/casebook/template.md': '---\ntemplate: book\nname: Casebook\nformat: play\n---\n',
      },
    })
    expect(problems).toEqual([
      {
        level: 'error',
        code: 'template',
        file: 't/casebook',
        detail: '"format: play" must be one of prose, screenplay, stage-play, poetry',
      },
      {
        level: 'error',
        code: 'template',
        file: 't/letter.md',
        detail:
          'Only {{pov}}, {{synopsis}}, {{title}}, {{chapter}}, {{book.title}}, {{author}}, {{date}} and {{cast.<slot>}} can be used in a template',
      },
    ])
  })
})

describe('the gallery’s Templates filter', () => {
  it('lists the kinds of template a plugin brings', async () => {
    const { templateCategories } = await import('../src')
    const r = parseManifest({ ...base, templates: ['t/letter.md', 't/rival.md', 't/book'] })
    if (!r.ok) throw new Error('manifest')
    expect(
      templateCategories({
        manifest: r.manifest,
        files: {
          't/letter.md': '---\ntemplate: scene\nname: Letter\n---\n',
          't/rival.md': '---\ntemplate: entry\nname: Rival\nkind: character\n---\n',
          't/book/template.md': '---\ntemplate: book\nname: Book\n---\n',
        },
      }),
    ).toEqual(['template-books', 'template-scenes', 'template-entries'])
  })

  it('lists a book template’s subtemplates, so each can be found on its own (docs/templates/README.md, “In the gallery”)', async () => {
    const { templateCategories, templateSubtemplates } = await import('../src')
    const r = parseManifest({ ...base, templates: ['t/harbour'] })
    if (!r.ok) throw new Error('manifest')
    const pkg = {
      manifest: r.manifest,
      files: {
        't/harbour/template.md': [
          '---',
          'template: book',
          'name: Harbour',
          'subtemplates:',
          '  notes: [premise]',
          'ask:',
          '  - id: timeline',
          '    question: One timeline or two?',
          '    choices:',
          '      - { id: one, label: One }',
          '      - { id: two, label: Two, subtemplates: { scenes: [then] } }',
          '---',
          '',
        ].join('\n'),
        't/harbour/scenes/storm.md': '---\ntemplate: scene\nname: Storm\n---\n',
        't/harbour/scenes/storm.fr.md': '---\ntemplate: scene\nname: Tempête\n---\n',
        't/harbour/scenes/then.md': '---\ntemplate: scene\nname: Then\n---\n',
      },
    }
    // Its own scenes and Shiro's premise note: a book, scenes and notes.
    expect(templateCategories(pkg)).toEqual(['template-books', 'template-scenes', 'template-notes'])
    expect(templateSubtemplates(pkg)).toEqual({
      scenes: [
        { id: 'storm', name: 'Storm', nameFr: 'Tempête' },
        { id: 'then', name: 'Then' },
      ],
      notes: [{ id: 'premise', name: 'Premise', nameFr: 'Prémisse' }],
    })
  })
})
