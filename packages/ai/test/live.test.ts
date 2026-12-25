import { describe, expect, it } from 'vitest'
import {
  DEFAULT_GUARDS,
  HOSTED_MODELS,
  liveEdit,
  newChangeSet,
  newConversation,
  runTool,
  type ToolCtx,
  runTurn,
  ScriptedAdapter,
  type LiveEdit,
} from '../src'
import { makeBook, sceneId } from './helpers'

const profile = HOSTED_MODELS.find((m) => m.id === 'claude-sonnet-5-5')!.profile
const OLD =
  'She looked everywhere for the ferry but it was not there anymore, and the water was grey and empty.'

describe('live edits', () => {
  it('reads an edit as it streams, once the scene and the passage are whole', async () => {
    const b = await makeBook()
    const id = sceneId(b, 'The Harbour')
    const json = JSON.stringify({
      action: 'replace',
      scene: 'The Harbour',
      old: OLD,
      new: 'The ferry was gone.',
    })
    const at = (s: string) => liveEdit(b, 'edit', json.slice(0, json.indexOf(s) + s.length))
    expect(at('The Harb')).toBeNull()
    expect(at('anymore')).toBeNull()
    expect(at('"new":"The fer')).toEqual({ scene: id, kind: 'replace', old: OLD, text: 'The fer' })
    expect(liveEdit(b, 'read', json)).toBeNull()
    expect(
      liveEdit(
        b,
        'edit',
        JSON.stringify({ action: 'replace', scene: 'Nowhere', old: 'x', new: 'y' }),
      ),
    ).toBeNull()
    expect(
      liveEdit(
        b,
        'edit',
        '{"action":"insert","scene":"' + id + '","anchor":"grey and empty.","text":"Gulls',
      ),
    ).toEqual({
      scene: id,
      kind: 'insert',
      anchor: 'grey and empty.',
      position: 'after',
      text: 'Gulls',
    })
  })

  it('shows the edit on its way during an Agent turn, and clears it once it lands', async () => {
    const b = await makeBook()
    const id = sceneId(b, 'The Harbour')
    const changed: { old: string; new: string }[][] = []
    b.hooks = { changed: (_s, _a, edits) => changed.push(edits ?? []) }
    const seen: (LiveEdit | null)[] = []
    const adapter = new ScriptedAdapter([
      {
        calls: [
          {
            name: 'edit',
            input: {
              action: 'replace',
              scene: id,
              old: OLD,
              new: 'The ferry was gone, and the water lay grey and empty.',
            },
          },
        ],
      },
      { text: 'Done.' },
    ])
    await runTurn({
      model: { adapter, id: 'm', name: 'Test model', profile },
      book: b,
      conversation: newConversation('auto'),
      text: 'Tighter',
      focus: { view: 'write', scene: id },
      locale: 'en',
      skills: [],
      active: [],
      guards: DEFAULT_GUARDS,
      onLive: (e) => seen.push(e),
    })
    const texts = seen.filter((e): e is LiveEdit => !!e).map((e) => e.text)
    expect(texts.length).toBeGreaterThan(1)
    // The words grow as they arrive.
    expect(texts[0]!.length).toBeLessThan(texts.at(-1)!.length)
    expect(seen.at(-1)).toBeNull()
    expect(changed).toEqual([
      [{ old: OLD, new: 'The ferry was gone, and the water lay grey and empty.' }],
    ])
  })
})

describe('outside agents', () => {
  it('plays an agent’s edit in the editor before it lands, in Auto only', async () => {
    const b = await makeBook()
    const id = sceneId(b, 'The Harbour')
    const played: { text: string; landed: boolean }[] = []
    const ctx = (mode: 'auto' | 'manual'): ToolCtx => ({
      book: b,
      mode,
      changes: newChangeSet('t', 'Cursor'),
      guards: DEFAULT_GUARDS,
      skills: [],
      loaded: [],
      replay: async (e) => {
        played.push({ text: e.text, landed: b.vault.bodyOf(id).includes(e.text) })
      },
    })
    await runTool(
      'edit',
      { action: 'replace', scene: id, old: OLD, new: 'The ferry was gone.' },
      ctx('manual'),
    )
    expect(played).toEqual([])
    await runTool(
      'edit',
      { action: 'replace', scene: id, old: OLD, new: 'The ferry was gone.' },
      ctx('auto'),
    )
    expect(played).toEqual([{ text: 'The ferry was gone.', landed: false }])
    expect(b.vault.bodyOf(id)).toContain('The ferry was gone.')
  })

  it('plays a take being made as a take, never as an edit of the scene (findings B2-5)', async () => {
    const b = await makeBook()
    const id = sceneId(b, 'The Harbour')
    const played: LiveEdit[] = []
    const ctx: ToolCtx = {
      book: b,
      mode: 'auto',
      changes: newChangeSet('t', 'Claude'),
      guards: DEFAULT_GUARDS,
      skills: [],
      loaded: [],
      replay: async (e) => void played.push(e),
    }
    const before = b.vault.bodyOf(id)
    const made = await runTool(
      'alternatives',
      { action: 'create', scene: id, name: 'Colder', text: 'Ice on the quay. Nobody spoke.' },
      ctx,
    )
    expect(made.isError).toBeFalsy()
    expect(played).toEqual([
      expect.objectContaining({
        scene: id,
        take: 'Colder',
        full: true,
        text: 'Ice on the quay. Nobody spoke.',
      }),
    ])
    await runTool(
      'edit',
      { action: 'full', scene: id, alternative: 'Colder', text: 'Ice. Then nothing at all.' },
      ctx,
    )
    expect(played.at(-1)).toMatchObject({ take: 'Colder', text: 'Ice. Then nothing at all.' })
    // The book's own text never changed.
    expect(b.vault.bodyOf(id)).toBe(before)
  })
})
