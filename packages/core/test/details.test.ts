import { describe, expect, it } from 'vitest'
import { BUILTIN_DETAILS, detailsData, detailsFor } from '../src/details'

describe('scene details layout', () => {
  it('starts with Organise, Story and Writing, the fields last', () => {
    const l = detailsFor({}, ['tension'])
    expect(l.groups.map((g) => g.id)).toEqual(['organise', 'story', 'writing'])
    expect(l.groups[0]!.fields).toEqual(['status', 'label', 'keywords', 'inBook'])
    expect(l.groups[2]!.fields.at(-1)).toBe('field:tension')
    expect(l.groups.flatMap((g) => g.fields)).toHaveLength(BUILTIN_DETAILS.length + 1)
  })

  it('keeps the writer’s categories and order, and places what is missing', () => {
    const l = detailsFor(
      {
        details: {
          groups: [
            { id: 'story', fields: ['field:tension', 'pov', 'pov', 'nope', 'field:gone'] },
            { id: 'group-1', name: 'Craft', fields: ['target'] },
            { id: 'group-2', fields: ['frame'] },
          ],
          names: { pov: 'Narrator', bogus: 'x' },
          hidden: ['frame', 'nope'],
          offCards: ['synopsis', 'frame'],
        },
      },
      ['tension', 'goal'],
    )
    // A category of the writer's own with no name is dropped; its details find a home again.
    expect(l.groups.map((g) => g.id)).toEqual(['story', 'group-1'])
    expect(l.groups[0]!.fields.slice(0, 2)).toEqual(['field:tension', 'pov'])
    expect(l.groups[0]!.fields).toContain('frame')
    // Organise and Writing were deleted: their details go to the last category, as new fields do.
    expect(l.groups[1]!.fields).toEqual(
      expect.arrayContaining(['target', 'status', 'sees', 'field:goal']),
    )
    expect(l.groups.flatMap((g) => g.fields)).not.toContain('field:gone')
    expect(l.names).toEqual({ pov: 'Narrator' })
    expect(l.hidden).toEqual(['frame'])
    expect(l.offCards).toEqual(['synopsis'])
  })

  it('writes only what differs', () => {
    const data = detailsData(detailsFor({}, []))
    expect(data).not.toHaveProperty('names')
    expect(data).not.toHaveProperty('hidden')
    expect(detailsFor({ details: data }, [])).toEqual(detailsFor({}, []))
  })
})

describe('property help', () => {
  it('comes with the properties Shiro’s templates add, in each language', async () => {
    const { builtinTemplates } = await import('../src/templates')
    for (const lang of ['en', 'fr', 'de', 'es', 'hi', 'ja'] as const) {
      const named: { key: string; help?: string }[] = []
      const walk = (x: unknown): void => {
        if (Array.isArray(x)) return x.forEach(walk)
        if (!x || typeof x !== 'object') return
        const o = x as Record<string, unknown>
        if (
          typeof o.type === 'string' &&
          ['tension', 'heat', 'dread', 'reveal'].includes(o.key as string)
        )
          named.push(o as { key: string; help?: string })
        Object.values(o).forEach(walk)
      }
      walk(builtinTemplates(lang))
      expect(named.length).toBeGreaterThan(0)
      for (const f of named) expect(f.help, `${lang} ${f.key}`).toBeTruthy()
    }
  })
  it('keeps Shiro’s own details’ help Shiro’s: a project cannot rewrite it', () => {
    const l = detailsFor(
      { details: { groups: [], helps: { inBook: 'Part of the book' } } } as never,
      [],
    )
    expect(l).not.toHaveProperty('helps')
    expect(detailsData(l)).not.toHaveProperty('helps')
  })
  it('reads and writes a field’s help', async () => {
    const { fieldsFor, fieldData, HELP_MAX } = await import('../src/fields')
    const [f] = fieldsFor({
      fields: [{ key: 'mood', name: 'Mood', type: 'text', help: ' How it   feels ' }],
    })
    expect(f!.help).toBe('How it feels')
    expect(fieldData(f!).help).toBe('How it feels')
    expect(fieldData({ ...f!, help: '' }).help).toBeUndefined()
    expect(fieldData({ ...f!, help: 'a'.repeat(400) }).help).toHaveLength(HELP_MAX)
  })
})
