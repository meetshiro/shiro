import { describe, expect, it } from 'vitest'
import {
  checkEntryStart,
  entryStartPrompt,
  HOSTED_MODELS,
  proposeEntry,
  ScriptedAdapter,
  type EntryStartRequest,
  type ModelHandle,
} from '../src'

const profile = HOSTED_MODELS.find((m) => m.id === 'claude-sonnet-5-5')!.profile
const handle = (adapter: ScriptedAdapter): ModelHandle => ({ adapter, id: 'm', name: 'M', profile })

const request: EntryStartRequest = {
  kindName: 'character',
  description:
    'Étienne Ravel, Lucie’s older brother. Police inspector in Rouen, very good at his job, terrible at his family.',
  fields: [
    { key: 'role', label: 'Role' },
    { key: 'age', label: 'Age' },
    { key: 'wants', label: 'Wants' },
  ],
  templates: [
    {
      id: 'detective',
      name: 'Detective',
      description: 'The one who works out what happened.',
      fields: [
        { key: 'method', prompt: 'How do they find the truth?' },
        { key: 'blind_spot', prompt: 'What do they refuse to see?' },
      ],
    },
    {
      id: 'victim',
      name: 'Victim',
      fields: [{ key: 'last_day', prompt: 'What did they do on their last day?' }],
    },
  ],
  language: 'en',
  book: 'The Ferry (mystery)',
}

describe('A new entry, with AI', () => {
  it('shows the model the description, the kind’s fields and each template’s questions', () => {
    const p = entryStartPrompt(request)
    expect(p).toContain('Book: The Ferry (mystery)')
    expect(p).toContain('Police inspector in Rouen')
    expect(p).toContain('- age: Age')
    expect(p).toContain('- detective: Detective, The one who works out what happened.')
    expect(p).toContain('    blind_spot: What do they refuse to see?')
    expect(p).toContain('Never invent')
  })

  it('keeps a known template and only the fields it or the kind has', () => {
    const r = checkEntryStart(
      {
        name: ' “Étienne Ravel” ',
        template: 'detective',
        fields: [
          { key: 'role', value: 'Police inspector in Rouen.' },
          { key: 'blind_spot', value: 'His own family.' },
          { key: 'last_day', value: 'Not his template.' },
          { key: 'secret_lair', value: 'Not a field.' },
          { key: 'age', value: '   ' },
          { key: 'role', value: 'A second role.' },
        ],
      },
      request,
    )
    expect(r).toEqual({
      name: 'Étienne Ravel',
      template: 'detective',
      fields: { role: 'Police inspector in Rouen.', blind_spot: 'His own family.' },
    })
  })

  it('drops an unknown template, an empty name and a name that is a sentence', () => {
    expect(checkEntryStart({ name: '', template: 'wizard', fields: [] }, request)).toEqual({
      name: null,
      template: null,
      fields: {},
    })
    expect(
      checkEntryStart({ name: 'x'.repeat(120), template: '', fields: [] }, request)!.name,
    ).toBeNull()
    expect(checkEntryStart('nope', request)).toBeNull()
  })

  it('asks once, with the schema, and returns what it keeps', async () => {
    const a = new ScriptedAdapter([
      {
        text: JSON.stringify({
          name: 'Étienne Ravel',
          template: 'detective',
          fields: [{ key: 'method', value: 'Procedure and patience.' }],
        }),
      },
    ])
    const r = await proposeEntry(handle(a), request)
    expect(r).toEqual({
      name: 'Étienne Ravel',
      template: 'detective',
      fields: { method: 'Procedure and patience.' },
    })
    expect(a.requests).toHaveLength(1)
    expect(a.requests[0]!.schema?.name).toBe('entry_start')
  })

  it('asks again once when the reply is not JSON, then gives up', async () => {
    const a = new ScriptedAdapter([{ text: 'Sure! Here he is.' }, { text: 'Still not JSON' }])
    expect(await proposeEntry(handle(a), request)).toBeNull()
    expect(a.requests).toHaveLength(2)
  })

  it('sends nothing for an empty description', async () => {
    const a = new ScriptedAdapter([])
    expect(await proposeEntry(handle(a), { ...request, description: '  ' })).toBeNull()
    expect(a.requests).toHaveLength(0)
  })
})
