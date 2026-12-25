import { describe, expect, it } from 'vitest'
import {
  bookTemplateFiles,
  MemoryFs,
  parseBookTemplate,
  TEMPLATE_ICONS,
  Vault,
  type TemplateKeep,
} from '../src'

// The template library (docs/templates/README.md, “The library”): a book template's shelf group and
// icon are read and checked like every other key, and Save project as template keeps them.

const head = (extra: string) => ({
  'template.md': `---\ntemplate: book\nname: Tide book\n${extra}---\n`,
})
const nothing: TemplateKeep = {
  binder: false,
  extensions: false,
  labels: false,
  compile: false,
  structures: false,
}

describe('category and icon', () => {
  it('reads a category and an icon of the set', () => {
    const r = parseBookTemplate(head('category: Sea stories\nicon: compass\n'), 'tide-book')
    expect(r.problems).toEqual([])
    expect(r.template?.category).toBe('Sea stories')
    expect(r.template?.icon).toBe('compass')
  })

  it('has neither when the template says nothing', () => {
    const r = parseBookTemplate(head(''), 'tide-book')
    expect(r.problems).toEqual([])
    expect(r.template).toMatchObject({ category: null, icon: null })
  })

  it('refuses an icon outside the set, and a category that is not a short name', () => {
    expect(parseBookTemplate(head('icon: anchor\n'), 'tide-book').problems).toEqual([
      `"icon: anchor" is not one of Shiro's icons: ${TEMPLATE_ICONS.join(', ')}`,
    ])
    expect(parseBookTemplate(head('category: [a, b]\n'), 'tide-book').problems).toEqual([
      '`category` is the name of a shelf group',
    ])
    expect(
      parseBookTemplate(head(`category: ${'Long '.repeat(10)}\n`), 'tide-book').problems,
    ).toEqual(['`category` is at most 40 characters'])
  })

  it('survives Save project as template', async () => {
    const v = await Vault.create(new MemoryFs(), {
      title: 'Low Water',
      type: 'novel',
      language: 'en',
    })
    const { files } = await bookTemplateFiles(
      v,
      { id: 'tide-book', name: 'Tide book', category: 'Sea: stories', icon: 'compass' },
      nothing,
    )
    const r = parseBookTemplate(files, 'tide-book')
    expect(r.problems).toEqual([])
    expect(r.template).toMatchObject({ category: 'Sea: stories', icon: 'compass' })
  })
})
