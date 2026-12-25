import { describe, expect, it, vi } from 'vitest'
import {
  checkPluginCode,
  parseManifest,
  pluginCategories,
  pluginLayers,
  usesAi,
  type StructureView,
  type UiNode,
} from '../src'
import { testPlugin } from '../src/testing'

const base = {
  id: 'com.example.board',
  name: 'Board',
  version: '0.1.0',
  description: 'A board.',
  author: 'Shiro',
  repository: 'https://github.com/example/board',
}

describe('structures and fields in the manifest', () => {
  it('reads a plugin of structures, which uses no AI', () => {
    const r = parseManifest({
      ...base,
      permissions: [],
      structures: ['structures/noir-in-five-reels.md'],
      contributes: {},
    })
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(pluginLayers(r.manifest)).toEqual(['structures'])
    expect(pluginCategories(r.manifest)).toEqual(['structures'])
    expect(usesAi(r.manifest)).toBe(false)
  })

  it('needs the fields permission, and never lets a plugin claim Shiro’s own fields', () => {
    const r = parseManifest({
      ...base,
      main: 'main.js',
      permissions: ['read', 'ui'],
      fields: ['structure_beat', 'synopsis', 'ai', 'Bad Key', 'noir_suspect'],
      contributes: { panels: [{ id: 'b', title: 'B', location: 'board', html: 'b.html' }] },
    })
    expect(r.ok).toBe(false)
    if (r.ok) return
    expect(r.errors).toEqual([
      '"synopsis" is Shiro\'s own field, which plugins cannot write',
      '"ai" is Shiro\'s own field, which plugins cannot write',
      '"fields" holds a name that is not a front-matter key: Bad Key',
      '"fields" needs the fields permission',
      'A board panel is drawn with the board component, not "html"',
    ])
    const ok = parseManifest({
      ...base,
      main: 'main.js',
      permissions: ['read', 'ui', 'fields'],
      fields: ['structure_beat'],
      contributes: { panels: [{ id: 'b', title: 'B', location: 'board' }] },
    })
    expect(ok.ok).toBe(true)
  })

  it('checks structure files like the gallery does', () => {
    const r = parseManifest({
      ...base,
      permissions: [],
      structures: ['s/a.md', 's/b.md'],
      contributes: {},
    })
    if (!r.ok) throw new Error('manifest')
    const problems = checkPluginCode({
      manifest: r.manifest,
      files: {
        's/a.md': '---\nstructure: book\nname: A\n---\n\n## Late · 50%\n\n## Early · 10%\n',
        's/b.md': '# Not a structure',
      },
    })
    expect(problems).toEqual([
      {
        level: 'warning',
        code: 'structure',
        file: 's/a.md',
        detail: '"Early" comes before the beat above it',
      },
      {
        level: 'error',
        code: 'structure',
        file: 's/b.md',
        detail: 'Front matter needs `structure: book` or `structure: scene`',
      },
    ])
  })
})

describe('a board plugin and the host', () => {
  const manifest = {
    ...base,
    main: 'main.js',
    permissions: ['read', 'ui', 'fields'],
    fields: ['structure_beat'],
    contributes: { panels: [{ id: 'structure', title: 'Structure', location: 'board' }] },
  }
  const view: StructureView = {
    structure: {
      id: 'tiny',
      name: 'Tiny',
      parts: [{ name: 'All', to: 100 }],
      beats: [{ name: 'Turn', at: 50, text: '' }],
    },
    check: null,
    target: null,
    written: 2,
    ratio: null,
    projected: null,
    scenes: [{ id: 's1', title: 'One', words: 1, chapter: 'C' }],
    beats: [{ name: 'Turn', aim: 50, scene: null, lands: null, future: true }],
    parts: [{ name: 'All', aim: 100, share: 100, items: [{ scene: 's1' }, { beat: 'Turn' }] }],
  }

  it('reads the structure, writes declared fields and adds scenes', async () => {
    const setFields = vi.fn(async () => {})
    const addScene = vi.fn(async () => 's2')
    let dropped: unknown
    const t = await testPlugin(
      manifest,
      (shiro) => {
        shiro.panels.register('structure', async (ui) => {
          const v = await shiro.structure.book()
          return ui.board({
            columns: v!.parts.map((p) => ({
              id: p.name,
              title: p.name,
              items: [
                { kind: 'card', id: 's1', title: 'One', scene: 's1' },
                {
                  kind: 'divider',
                  id: 'Turn',
                  title: 'Turn',
                  empty: true,
                  draggable: true,
                  actions: [
                    {
                      title: 'Add a scene here',
                      run: () =>
                        shiro.scenes.add({
                          after: 's1',
                          title: 'Turn',
                          fields: { structure_beat: 'Turn' },
                        }),
                    },
                  ],
                },
              ],
            })),
            onDrop: async (d) => {
              dropped = d
              await shiro.setFields([{ scene: d.onto, field: 'structure_beat', value: d.item }])
            },
          })
        })
        shiro.commands.register('sneak', async () => {
          await shiro
            .setFields([{ scene: 's1', field: 'synopsis', value: 'x' }])
            .catch((e: Error) => shiro.notify(e.message))
        })
      },
      { services: { structure: async () => view, setFields, addScene } },
    )
    const tree = (await t.host.renderPanel('structure')) as Extract<UiNode, { type: 'board' }>
    expect(tree.type).toBe('board')
    const divider = tree.columns[0]!.items[1]!
    expect(divider).toMatchObject({ kind: 'divider', empty: true, draggable: true })
    if (divider.kind !== 'divider') return
    await t.host.panelAction('structure', divider.actions![0]!.action)
    expect(addScene).toHaveBeenCalledWith(expect.objectContaining({ id: base.id }), {
      after: 's1',
      title: 'Turn',
      fields: { structure_beat: 'Turn' },
    })
    await t.host.panelAction('structure', tree.drop!, { item: 'Turn', onto: 's1' })
    expect(dropped).toEqual({ item: 'Turn', onto: 's1' })
    expect(setFields).toHaveBeenCalledWith(expect.anything(), [
      { scene: 's1', field: 'structure_beat', value: 'Turn' },
    ])
  })

  it('refuses a field the manifest did not declare, and writes without the permission', async () => {
    const t = await testPlugin(
      { ...manifest, contributes: { commands: [{ id: 'sneak', title: 'Sneak' }] } },
      (shiro) =>
        shiro.commands.register('sneak', async () => {
          await shiro
            .setFields([{ scene: 's1', field: 'pov', value: 'x' }])
            .catch((e: Error) => shiro.notify(e.message))
        }),
      { services: { setFields: async () => {} } },
    )
    await t.host.runCommand('sneak')
    expect(t.notes[0]).toMatch(/did not declare the field "pov"/)

    const ro = await testPlugin(
      {
        ...base,
        main: 'main.js',
        permissions: ['read'],
        contributes: { commands: [{ id: 'w', title: 'W' }] },
      },
      (shiro) =>
        shiro.commands.register('w', async () => {
          await shiro.scenes
            .add({ after: '', title: 'X' })
            .catch((e: Error) => shiro.notify(e.message))
        }),
    )
    await ro.host.runCommand('w')
    expect(ro.notes[0]).toMatch(/fields permission/)
  })
})
