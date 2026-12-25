import { parseAction } from '@shiro/ai'
import {
  checkPackage,
  checkPluginCode,
  type Shiro,
  type StructureView,
  type UiNode,
} from '@shiro/sdk'
import { testPlugin } from '@shiro/sdk/test'
import { describe, expect, it, vi } from 'vitest'
import { BUNDLED_PLUGINS } from '../src/plugins/bundled'

// The Structure board (docs/structures), the Official plugin that ships with Shiro: its package is
// sound, and its script draws the book by its structure and moves beats through the host.
const pkg = BUNDLED_PLUGINS.find((p) => p.manifest.id === 'com.meetshiro.structure-board')!

/** Runs the plugin's own main.js, as the worker would. */
function setup(shiro: Shiro) {
  let fn: ((s: Shiro) => void) | null = null
  new Function('definePlugin', pkg.files['main.js']!)((f: (s: Shiro) => void) => (fn = f))
  fn!(shiro)
}

const view = (over: Partial<StructureView> = {}): StructureView => ({
  structure: {
    id: 'three-act',
    name: 'Three acts',
    parts: [
      { name: 'Act one', to: 25 },
      { name: 'Act two', to: 75 },
    ],
    beats: [
      { name: 'Inciting incident', at: 12, text: '' },
      { name: 'Midpoint', at: 50, text: 'The turn.' },
    ],
  },
  check: null,
  target: 1000,
  written: 300,
  ratio: null,
  projected: null,
  scenes: [
    { id: 's1', title: 'Quay', words: 100, chapter: 'One' },
    { id: 's2', title: 'Ferry', words: 200, chapter: 'One' },
  ],
  beats: [
    { name: 'Inciting incident', aim: 12, scene: 's2', lands: 10, future: false },
    { name: 'Midpoint', aim: 50, scene: null, lands: null, future: true },
  ],
  parts: [
    {
      name: 'Act one',
      aim: 25,
      share: 100,
      items: [{ scene: 's1' }, { beat: 'Inciting incident' }, { scene: 's2' }],
    },
    { name: 'Act two', aim: 50, share: 0, items: [{ beat: 'Midpoint' }] },
  ],
  ...over,
})

describe('the Structure board', () => {
  it('ships as a sound package', () => {
    expect(pkg).toBeTruthy()
    expect(checkPackage(pkg)).toEqual([])
    expect(checkPluginCode(pkg).filter((p) => p.level === 'error')).toEqual([])
    const r = parseAction(pkg.files['actions/structure-check.md']!, {
      plugin: pkg.manifest.id,
      fr: pkg.files['actions/structure-check.fr.md']!,
    })
    expect(r.problems).toEqual([])
  })

  it('lays the book out by its parts, and moves a beat onto another scene', async () => {
    const setFields = vi.fn(async () => {})
    const t = await testPlugin(pkg.manifest, setup, {
      services: { structure: async () => view(), setFields },
    })
    const tree = (await t.host.renderPanel('structure')) as Extract<UiNode, { type: 'board' }>
    expect(tree.type).toBe('board')
    expect(tree.columns.map((c) => c.title)).toEqual(['Act one', 'Act two'])
    expect(tree.columns[0]!.items.map((x) => `${x.kind}:${x.id}`)).toEqual([
      'card:s1',
      'divider:Inciting incident',
      'card:s2',
    ])
    const mid = tree.columns[1]!.items[0]!
    expect(mid).toMatchObject({ kind: 'divider', empty: true, draggable: true })
    if (mid.kind === 'divider') expect(mid.actions?.length).toBe(1)
    // The incident moves from Ferry to Quay: Ferry loses it, Quay gains it, in one call.
    await t.host.panelAction('structure', tree.drop!, { item: 'Inciting incident', onto: 's1' })
    expect(setFields).toHaveBeenCalledWith(expect.anything(), [
      { scene: 's2', field: 'structure_beat', value: null },
      { scene: 's1', field: 'structure_beat', value: 'Inciting incident' },
    ])
  })

  it('shows a check read-only, and tags its scenes only when asked', async () => {
    const setFields = vi.fn(async () => {})
    const closeCheck = vi.fn(async () => {})
    const t = await testPlugin(pkg.manifest, setup, {
      services: {
        structure: async () =>
          view({
            check: { notes: { Midpoint: 'Missing.' }, summary: 'Half written.', own: true },
          }),
        setFields,
        closeCheck,
      },
    })
    const tree = (await t.host.renderPanel('structure')) as Extract<UiNode, { type: 'board' }>
    expect(tree.drop).toBeUndefined()
    const dividers = tree.columns.flatMap((c) => c.items).filter((x) => x.kind === 'divider')
    expect(dividers.every((d) => d.kind === 'divider' && !d.draggable)).toBe(true)
    expect(JSON.stringify(dividers)).toContain('Missing.')
    expect(JSON.stringify(tree.header)).toContain('1 of 2 beats found. Half written.')
    const buttons = (tree.header ?? []).filter(
      (n): n is Extract<UiNode, { type: 'button' }> => n.type === 'button',
    )
    expect(buttons.map((b) => b.title)).toEqual(['Tag these scenes', 'Close'])
    await t.host.panelAction('structure', buttons[0]!.action)
    expect(setFields).toHaveBeenCalledWith(expect.anything(), [
      { scene: 's1', field: 'structure_beat', value: null },
      { scene: 's2', field: 'structure_beat', value: 'Inciting incident' },
    ])
    expect(closeCheck).toHaveBeenCalled()
  })

  it('says so when the book has no structure', async () => {
    const t = await testPlugin(pkg.manifest, setup, {
      language: 'fr',
      services: { structure: async () => null },
    })
    const tree = await t.host.renderPanel('structure')
    expect(JSON.stringify(tree)).toContain('Ce livre n’a pas de structure')
  })
})
