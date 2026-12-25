import { saveLabels, vaultLabels } from '@shiro/core'
import { describe, expect, it } from 'vitest'
import {
  BUILTIN_SKILLS,
  DEFAULT_GUARDS,
  newChangeSet,
  projectCard,
  runTool,
  type ToolCtx,
} from '../src'
import { makeBook, sceneId } from './helpers'

const ctx = (
  book: Awaited<ReturnType<typeof makeBook>>,
  mode: ToolCtx['mode'] = 'auto',
): ToolCtx => ({
  book,
  mode,
  changes: newChangeSet('t', 'm'),
  guards: DEFAULT_GUARDS,
  skills: BUILTIN_SKILLS,
  loaded: [],
})

// A label Shiro sets that the project does not list joins the list, with the next colour.
describe('labels Shiro sets', () => {
  it('adds a new label to the project, once, and keeps an existing one’s spelling', async () => {
    const b = await makeBook()
    await saveLabels(b.vault, [{ name: 'Argument', color: 'moss' }])
    const id = sceneId(b, 'The Harbour')
    const set = (label: string) =>
      runTool('structure', { action: 'set', scene: 'The Harbour', fields: { label } }, ctx(b))

    expect((await set('Case study')).isError).toBeFalsy()
    expect(b.vault.node(id)!.meta.label).toBe('Case study')
    expect(vaultLabels(b.vault)).toEqual([
      { name: 'Argument', color: 'moss' },
      { name: 'Case study', color: 'ochre' },
    ])

    await set('case STUDY')
    expect(b.vault.node(id)!.meta.label).toBe('Case study')
    await set('argument')
    expect(b.vault.node(id)!.meta.label).toBe('Argument')
    expect(vaultLabels(b.vault)).toHaveLength(2)
  })

  it('adds the label only when the change is applied', async () => {
    const b = await makeBook()
    await saveLabels(b.vault, [])
    const c = ctx(b, 'manual')
    await runTool(
      'structure',
      { action: 'set', scene: 'The Harbour', fields: { label: 'Interlude' } },
      c,
    )
    expect(vaultLabels(b.vault)).toEqual([])
  })
})

describe('the labels tool', () => {
  it('lists the labels with the scenes using each', async () => {
    const b = await makeBook()
    await saveLabels(b.vault, [])
    expect((await runTool('labels', { action: 'list' }, ctx(b))).content).toContain('no labels yet')
    await saveLabels(b.vault, [
      { name: 'Then', color: 'indigo' },
      { name: 'Now', color: 'ochre' },
    ])
    await b.vault.updateMeta(sceneId(b, 'The Harbour'), { label: 'Now' })
    const r = await runTool('labels', { action: 'list' }, ctx(b))
    expect(r.content).toContain('Then (indigo): no scene yet')
    expect(r.content).toContain('Now (ochre): The Harbour')
    expect(r.content).toMatch(/Without a label: \d+ of \d+\./)
  })

  it('creates labels with their colours, once', async () => {
    const b = await makeBook()
    await saveLabels(b.vault, [{ name: 'Then', color: 'indigo' }])
    await runTool('labels', { action: 'create', name: 'Dream', color: 'plum' }, ctx(b))
    await runTool('labels', { action: 'create', names: ['Now', 'then', 'Letter'] }, ctx(b))
    expect(vaultLabels(b.vault).map((l) => `${l.name} ${l.color}`)).toEqual([
      'Then indigo',
      'Dream plum',
      'Now moss',
      'Letter slate',
    ])
  })

  it('renames a label and its scenes follow, or recolours it', async () => {
    const b = await makeBook()
    await saveLabels(b.vault, [{ name: 'Then', color: 'indigo' }])
    const id = sceneId(b, 'The Harbour')
    await b.vault.updateMeta(id, { label: 'Then' })
    const r = await runTool(
      'labels',
      { action: 'update', name: 'then', rename: 'Before', color: 'plum' },
      ctx(b),
    )
    expect(r.content).toContain('1 scene followed')
    expect(vaultLabels(b.vault)).toEqual([{ name: 'Before', color: 'plum' }])
    expect(b.vault.node(id)!.meta.label).toBe('Before')
  })

  it('asks before deleting a label, and moves its scenes when told', async () => {
    const b = await makeBook()
    await saveLabels(b.vault, [
      { name: 'Then', color: 'indigo' },
      { name: 'Now', color: 'ochre' },
    ])
    const id = sceneId(b, 'The Harbour')
    await b.vault.updateMeta(id, { label: 'Then' })
    const input = { action: 'delete', name: 'Then', move_to: 'Now' } as const
    const c = ctx(b)
    await runTool('labels', input, c)
    expect(c.pause?.question).toBe('Delete the label Then? Its 1 scene take Now.')
    expect(vaultLabels(b.vault)).toHaveLength(2)
    const yes = { ...ctx(b), approved: [{ tool: 'labels', input }] }
    await runTool('labels', input, yes)
    expect(vaultLabels(b.vault)).toEqual([{ name: 'Now', color: 'ochre' }])
    expect(b.vault.node(id)!.meta.label).toBe('Now')
  })

  it('labels several scenes at once, waiting for the writer in Manual', async () => {
    const b = await makeBook()
    await saveLabels(b.vault, [{ name: 'Sea', color: 'indigo' }])
    const titles = b.vault.scenes().map((s) => s.title)
    const two = titles.slice(0, 2)
    const c = ctx(b, 'manual')
    const r = await runTool('labels', { action: 'assign', name: 'sea', scenes: two }, c)
    expect(r.content).toContain(`Labelled ${two.join(', ')} Sea.`)
    expect(c.changes.ops).toHaveLength(2)
    expect(b.vault.scenes()[0]!.meta.label).toBeUndefined()

    const auto = ctx(b)
    await runTool('labels', { action: 'assign', name: 'Sea', scenes: [...two, 'Nowhere'] }, auto)
    expect(b.vault.scenes()[0]!.meta.label).toBe('Sea')
    expect(b.vault.scenes()[1]!.meta.label).toBe('Sea')
    await runTool('labels', { action: 'assign', name: '', scenes: [two[0]!] }, auto)
    expect(b.vault.scenes()[0]!.meta.label).toBeUndefined()
  })
})

describe('labels in what Shiro reads', () => {
  it('shows the labels and statuses on the project card, and each scene’s label in the outline', async () => {
    const b = await makeBook()
    await saveLabels(b.vault, [{ name: 'Sea', color: 'indigo' }])
    await b.vault.updateMeta(sceneId(b, 'The Harbour'), { label: 'Sea', compile: false })
    expect(projectCard(b)).toContain(
      'Labels (one per scene, the labels tool manages them): Sea (indigo).',
    )
    expect(projectCard(b)).toMatch(/Statuses, in order: .+\./)
    const r = await runTool('read', { what: 'outline' }, ctx(b))
    expect(r.content).toMatch(/The Harbour \[[^\]]+\] \([^)]*label Sea, left out of the book/)
  })

  it('leaves a scene out of the book, and puts it back', async () => {
    const b = await makeBook()
    const id = sceneId(b, 'The Harbour')
    const set = (in_book: boolean) =>
      runTool('structure', { action: 'set', scene: 'The Harbour', fields: { in_book } }, ctx(b))
    await set(false)
    expect(b.vault.node(id)!.meta.compile).toBe(false)
    await set(true)
    expect(b.vault.node(id)!.meta.compile).toBeUndefined()
  })
})
