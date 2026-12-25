import { describe, expect, it } from 'vitest'
import {
  browseRows,
  filterCommands,
  matchRange,
  matchScore,
  type SlashCommand,
  type SlashFamily,
  type SlashGroup,
} from '../src/components/write/slashCommands'

const cmd = (title: string, group: SlashGroup, keywords: string[] = []) => ({
  title,
  group,
  keywords,
})
const list = [
  cmd('Continue', 'shiro'),
  cmd('Plan beats', 'shiro', ['outline']),
  cmd('Section break', 'insert', ['hr', '***']),
  cmd('New scene', 'scene'),
  cmd('Split scene here', 'scene', ['cut']),
  cmd('Heading 1', 'turn', ['h1', 'title']),
  cmd('Heading 2', 'turn', ['h2']),
  cmd('Titre 1', 'turn', ['h1', 'heading']),
]

describe('slash menu matching', () => {
  it('keeps the menu order with no query', () => {
    expect(filterCommands(list, '').map((c) => c.title)).toEqual(list.map((c) => c.title))
  })

  it('puts a title that starts with the query first, then other words, then keywords', () => {
    expect(filterCommands(list, 'sc').map((c) => c.title)).toEqual([
      'New scene',
      'Split scene here',
    ])
    expect(filterCommands(list, 'h1').map((c) => c.title)).toEqual(['Heading 1', 'Titre 1'])
    expect(filterCommands(list, 'head')[0]!.title).toBe('Heading 1')
    expect(filterCommands(list, '***').map((c) => c.title)).toEqual(['Section break'])
  })

  it('ignores case and accents, and finds letters in order', () => {
    expect(matchScore(cmd('Résumé', 'shiro'), 'resu')).toBe(5)
    expect(matchScore(cmd('Rest of scene', 'shiro'), 'rsc')).toBe(1)
    expect(matchScore(cmd('Continue', 'shiro'), 'xyz')).toBe(0)
  })

  it('finds where the typed word shows in the title, to underline it', () => {
    expect(matchRange('New scene', 'new')).toEqual([0, 3])
    expect(matchRange('Split scene here', 'sce')).toEqual([6, 9])
    expect(matchRange('Footnote', 'not')).toEqual([4, 7])
    expect(matchRange('Résumé', 'resu')).toEqual([0, 4])
    // A keyword or letters here and there: nothing to underline.
    expect(matchRange('Section break', 'hr')).toBeNull()
    expect(matchRange('Rest of scene', 'rsc')).toBeNull()
  })
})

describe('slash menu before a query', () => {
  const icon = {} as SlashCommand['icon']
  const run = () => {}
  const c = (id: string, group: SlashGroup, extra: Partial<SlashCommand> = {}): SlashCommand => ({
    id,
    group,
    title: id,
    icon,
    run,
    ...extra,
  })
  const families: Record<string, SlashFamily> = {
    heading: { id: 'heading', group: 'turn', title: 'Heading', icon },
    diagram: { id: 'diagram', group: 'insert', title: 'Diagram', icon },
    language: { id: 'language', group: 'format', title: 'Language', icon },
  }
  const commands = [
    c('continue', 'shiro'),
    c('ask-diagram', 'shiro', { family: 'diagram' }),
    c('section-break', 'insert'),
    c('flowchart', 'insert', { family: 'diagram' }),
    c('timeline', 'insert', { family: 'diagram' }),
    c('text', 'turn', { bar: true }),
    c('h1', 'turn', { family: 'heading', bar: true }),
    c('h2', 'turn', { family: 'heading', bar: true }),
    c('h4', 'turn', { family: 'heading' }),
    c('lang-fr', 'format', { family: 'language' }),
    c('undo', 'format', { searchOnly: true }),
  ]
  const ids = (bar = false) => browseRows(commands, families, { bar }).map((r) => r.id)

  it('folds a family into one row where its group shows, members from any group', () => {
    expect(ids()).toEqual([
      'continue',
      'section-break',
      'family:diagram',
      'text',
      'family:heading',
      'lang-fr',
    ])
    const diagram = browseRows(commands, families).find((r) => r.id === 'family:diagram')
    expect(diagram?.kind === 'family' && diagram.members.map((m) => m.id)).toEqual([
      'ask-diagram',
      'flowchart',
      'timeline',
    ])
  })

  it('shows a family of one as its command, and leaves out what only typing finds', () => {
    expect(ids()).toContain('lang-fr')
    expect(ids()).not.toContain('undo')
  })

  it('leaves the bar’s commands to the bar on an empty line', () => {
    // H4 alone is left of the headings: no submenu for one.
    expect(ids(true)).toEqual(['continue', 'section-break', 'family:diagram', 'h4', 'lang-fr'])
  })
})
