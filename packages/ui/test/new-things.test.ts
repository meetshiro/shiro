import { mount } from '@vue/test-utils'
import { FileText } from 'lucide-vue-next'
import { describe, expect, it, vi } from 'vitest'
import {
  aliasList,
  searchThings,
  thingMatches,
  type NewGroup,
} from '../src/components/base/newThings'
import SplitNew, { type NewIds } from '../src/components/base/SplitNew.vue'
import { createShiroI18n } from '../src/i18n'

// The things a New makes (World's, Write's) and the search over them: by name, by other names
// ("toc" for Contents), accents and case aside, and a group found by its own name keeps all of it.

const thing = (id: string, label: string, aliases?: string[]) => ({
  id,
  label,
  icon: FileText,
  testid: id,
  run: () => {},
  ...(aliases ? { aliases } : {}),
})
const groups: NewGroup[] = [
  {
    id: 'front',
    label: 'Before the story',
    icon: FileText,
    aliases: ['front matter'],
    items: [
      thing('contents', 'Contents', ['table of contents', 'toc']),
      thing('dedication', 'Dedication'),
    ],
  },
  {
    id: 'back',
    label: 'After the story',
    icon: FileText,
    items: [thing('ack', 'Acknowledgements', ['thanks']), thing('epi', 'Épilogue')],
  },
]

describe('searching what New makes', () => {
  it('finds a type by its name or another name, whatever the case or accents', () => {
    expect(thingMatches(groups[0]!.items[0]!, 'TOC')).toBe(true)
    expect(thingMatches(groups[1]!.items[1]!, 'epilo')).toBe(true)
    expect(thingMatches(groups[1]!.items[0]!, 'thanks')).toBe(true)
    expect(thingMatches(groups[1]!.items[0]!, 'zebra')).toBe(false)
  })

  it('keeps only the groups with a match, in their order', () => {
    const found = searchThings(groups, 'ack')
    expect(found.map((g) => g.id)).toEqual(['back'])
    expect(found[0]!.items.map((i) => i.id)).toEqual(['ack'])
    expect(searchThings(groups, '')).toBe(groups)
  })

  it('lists a whole group found by its own name', () => {
    const found = searchThings(groups, 'front matter')
    expect(found.map((g) => g.id)).toEqual(['front'])
    expect(found[0]!.items).toHaveLength(2)
  })

  it('reads other names from a comma-separated list', () => {
    expect(aliasList('table of contents, toc ,', undefined, '')).toEqual([
      'table of contents',
      'toc',
    ])
  })
})

const IDS: NewIds = {
  bar: 'bar',
  main: 'main',
  more: 'more',
  menu: 'menu',
  search: 'search',
  group: 'group',
  browse: 'browse',
  files: 'files',
  folder: 'folder',
  filesInput: 'files-input',
  folderInput: 'folder-input',
}

describe('SplitNew', () => {
  it('makes what fits where the writer is from its main button, and says where it goes', async () => {
    const run = vi.fn()
    const w = mount(SplitNew, {
      props: {
        here: {
          label: 'New scene',
          short: 'Scene',
          where: 'After The harbour',
          testid: 'scene',
          run,
        },
        groups,
        ids: IDS,
      },
      global: { plugins: [createShiroI18n('en')] },
    })
    const main = w.get('[data-testid="main"]')
    expect(main.attributes('aria-label')).toBe('New scene')
    expect(main.attributes('title')).toContain('After The harbour')
    expect(main.attributes('data-makes')).toBe('scene')
    await main.trigger('click')
    expect(run).toHaveBeenCalledOnce()
    expect(w.find('[data-testid="files-input"]').exists()).toBe(false)
    w.unmount()
  })

  it('is the arrow alone, "+ New", with no main button', () => {
    const w = mount(SplitNew, {
      props: { here: null, groups, ids: IDS, upload: true },
      global: { plugins: [createShiroI18n('en')] },
    })
    expect(w.find('[data-testid="main"]').exists()).toBe(false)
    expect(w.get('[data-testid="more"]').text()).toContain('New')
    // Upload lives in the menu: the bar is New and its arrow, nothing beside them.
    expect(w.get('[data-testid="bar"]').findAll('button')).toHaveLength(1)
    expect(w.find('[data-testid="files-input"]').exists()).toBe(true)
    w.unmount()
  })
})
