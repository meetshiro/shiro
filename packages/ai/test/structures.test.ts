import {
  builtinStructures,
  structureBeatsOf,
  type BookStructure,
  type SceneStructure,
} from '@shiro/core'
import { describe, expect, it } from 'vitest'
import {
  BUILTIN_SKILLS,
  buildContext,
  DEFAULT_GUARDS,
  HOSTED_MODELS,
  newChangeSet,
  parseAction,
  projectCard,
  runAction,
  runTool,
  ScriptedAdapter,
  undoChangeSet,
  variableGetter,
  type ToolCtx,
} from '../src'
import { makeBook, sceneId } from './helpers'

const cat = builtinStructures('en').find((s) => s.id === 'save-the-cat') as BookStructure
const gco = builtinStructures('en').find((s) => s.id === 'goal-conflict-outcome') as SceneStructure

async function bookWithStructures() {
  const b = await makeBook()
  await b.vault.saveProject({ structure: 'save-the-cat', scene_structure: 'goal-conflict-outcome' })
  b.structures = { book: cat, scenes: [gco] }
  return b
}

const ctx = (book: Awaited<ReturnType<typeof makeBook>>): ToolCtx => ({
  book,
  mode: 'auto',
  changes: newChangeSet('t', 'm'),
  guards: DEFAULT_GUARDS,
  skills: BUILTIN_SKILLS,
  loaded: [],
})

describe("the book's structures for Shiro", () => {
  it('names the structure and where its beats are in the project card', async () => {
    const b = await bookWithStructures()
    await b.vault.updateMeta(sceneId(b, 'The Harbour'), { structure_beat: 'Catalyst' })
    const card = projectCard(b)
    expect(card).toContain(
      'Book structure: 15-beat sheet (after Blake Snyder’s Save the Cat), an indication',
    )
    expect(card).toContain('Beats placed: Catalyst (The Harbour).')
    expect(card).toContain('Not placed yet: Opening image (0%)')
  })

  it("shows a scene's book beat and its scene structure's slots in the view", async () => {
    const b = await bookWithStructures()
    const id = sceneId(b, 'The Harbour')
    await b.vault.updateMeta(id, { structure_beat: 'Catalyst', beats: ['Find the ferry'] })
    const c = buildContext(b, {
      harness: 'agent',
      focus: { view: 'write', scene: id },
      viewOn: true,
      pinned: [],
      skills: [],
      memory: '',
      locale: 'en',
      mode: 'manual',
    })
    expect(c.focusText).toContain('Carries the beat Catalyst of 15-beat sheet.')
    expect(c.focusText).toContain(
      'Scene structure Goal, conflict, outcome: Goal: Find the ferry; Conflict: (empty); Outcome: (empty)',
    )
    expect(c.focusText).not.toContain('Beats: Find the ferry')
  })

  it('gives Plan beats the slots to fill', async () => {
    const b = await bookWithStructures()
    const get = variableGetter({ book: b, place: { scene: sceneId(b, 'The Harbour') } })
    expect(get('scene.structure')).toBe(
      [
        'Goal, conflict, outcome, one beat per slot in this order:',
        '1. Goal: What the point-of-view character wants when the scene opens.',
        '2. Conflict: What stands in the way.',
        '3. Outcome: Yes, no, or yes-but.',
      ].join('\n'),
    )
    b.structures = { book: null, scenes: [] }
    expect(
      variableGetter({ book: b, place: { scene: sceneId(b, 'The Harbour') } })('scene.structure'),
    ).toBe('')
  })

  it('tags a beat from the chat, taking it off the scene that had it, with undo', async () => {
    const b = await bookWithStructures()
    const harbour = sceneId(b, 'The Harbour')
    const wheel = sceneId(b, 'The Wheelhouse')
    await b.vault.updateMeta(harbour, { structure_beat: ['Opening image', 'Catalyst'] })
    const c = ctx(b)
    const r = await runTool(
      'structure',
      { action: 'set', scene: 'The Wheelhouse', fields: { structure_beat: 'Catalyst' } },
      c,
    )
    expect(r.isError).toBeFalsy()
    expect(structureBeatsOf(b.vault.node(wheel)!)).toEqual(['Catalyst'])
    expect(structureBeatsOf(b.vault.node(harbour)!)).toEqual(['Opening image'])
    await undoChangeSet(b, c.changes)
    expect(structureBeatsOf(b.vault.node(wheel)!)).toEqual([])
    expect(structureBeatsOf(b.vault.node(harbour)!)).toEqual(['Opening image', 'Catalyst'])
  })
})

describe('the check against a structure', () => {
  const profile = HOSTED_MODELS.find((m) => m.id === 'claude-sonnet-5-5')!.profile
  const check = parseAction(
    `---
id: structure-check
kind: analyze
title: Check against a structure
description: Which scene carries each beat.
surfaces: [analyze]
input:
  selection: none
  scope: book
form:
  - id: structure
    type: structure
    label: Structure
output:
  to: structure
---

Beats of {{structure.name}}:
{{structure}}

Scenes:
{{outline}}
`,
    { plugin: 'com.meetshiro.structure-board' },
  )
  if (!check.ok) throw new Error(check.problems.map((p) => p.message).join('; '))
  const action = check.action

  it('needs a structure field for its output', () => {
    const r = parseAction(
      '---\nid: x\nkind: analyze\ntitle: X\ndescription: X\noutput:\n  to: structure\n---\n\nx',
      { plugin: 'test' },
    )
    expect(r.problems.map((p) => p.message).join(' ')).toContain('form field of type structure')
  })

  it('finds a scene for each beat by its number, and never saves', async () => {
    const b = await makeBook()
    const scenes = b.vault.scenes()
    const ad = new ScriptedAdapter([
      {
        text: JSON.stringify({
          beats: [
            { beat: 'Opening image', scene: 1, note: 'Mara alone on the quay.' },
            { beat: 'Catalyst', scene: 2, note: 'The ferry is gone.' },
            { beat: 'Catalyst', scene: 3, note: 'A second guess is ignored.' },
            { beat: 'Finale', scene: null, note: 'Not written yet.' },
            { beat: 'Not a beat', scene: 1, note: 'Ignored.' },
            { beat: 'Midpoint', scene: 99, note: 'Out of range.' },
          ],
          summary: 'The opening is in place; the second half is not written.',
        }),
      },
    ])
    const r = await runAction({
      action,
      model: () => ({ adapter: ad, id: 'test-model', name: 'Test model', profile }),
      book: b,
      place: {},
      locale: 'en',
      skills: [],
      guards: DEFAULT_GUARDS,
      structure: cat,
    })
    expect(r.kind).toBe('analyze')
    if (r.kind !== 'analyze' || r.to !== 'structure') throw new Error('not a check')
    expect(r.structure).toBe('save-the-cat')
    expect(r.matches).toEqual([
      { beat: 'Opening image', scene: scenes[0]!.id, note: 'Mara alone on the quay.' },
      { beat: 'Catalyst', scene: scenes[1]!.id, note: 'The ferry is gone.' },
    ])
    expect(r.notes.Finale).toBe('Not written yet.')
    expect(r.notes['Not a beat']).toBeUndefined()
    expect(r.summary).toContain('opening')
    // The prompt carries the structure's beats and the numbered outline.
    const sent = JSON.stringify(ad.requests[0]!.messages)
    expect(sent).toContain('Opening image (0%)')
    expect(sent).toContain(`1. ${scenes[0]!.title}`)
    // Nothing is written to the scenes.
    for (const s of b.vault.scenes()) expect(structureBeatsOf(s)).toEqual([])
  })

  it('stops without a structure', async () => {
    const b = await makeBook()
    await expect(
      runAction({
        action,
        model: () => ({
          adapter: new ScriptedAdapter([]),
          id: 'test-model',
          name: 'Test model',
          profile,
        }),
        book: b,
        place: {},
        locale: 'en',
        skills: [],
        guards: DEFAULT_GUARDS,
      }),
    ).rejects.toMatchObject({ code: 'no-structure' })
  })
})
