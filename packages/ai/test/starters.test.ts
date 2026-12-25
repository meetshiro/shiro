import { describe, expect, it } from 'vitest'
import {
  BUILT_IN,
  checkStarters,
  lastReply,
  HOSTED_MODELS,
  savedChain,
  ScriptedAdapter,
  startersContext,
  suggestStarters,
  type ModelHandle,
  type ModelRef,
  type Turn,
  migrateModelSettings,
} from '../src'
import { makeBook, sceneId } from './helpers'

/** The first model an action runs on from the saved settings, or null when Shiro builds it. */
const resolveModel = (...a: Parameters<typeof savedChain>) => savedChain(...a)[0] ?? null

const profile = HOSTED_MODELS.find((m) => m.id === 'claude-sonnet-5-5')!.profile
const handle = (adapter: ScriptedAdapter): ModelHandle => ({ adapter, id: 'm', name: 'M', profile })

describe('Conversation starters', () => {
  it('before a reply, reads the open scene and the pass', async () => {
    const b = await makeBook()
    const scene = sceneId(b, 'The Harbour')
    const ctx = startersContext(b, {
      focus: { view: 'write', scene },
      pass: 'Dialogue',
      language: 'en',
      turns: [{ type: 'user', id: 'u1', text: 'Is Joss too cold here?', at: '', sees: [] }],
    })!
    expect(ctx).toContain('on the scene "The Harbour"')
    expect(ctx).toContain('in the pass "Dialogue"')
    expect(ctx).toContain('“You’re late,” Joss said.')
    expect(ctx).toContain('Writer: Is Joss too cold here?')
  })

  it('reads nothing from a scene hidden from Shiro', async () => {
    const b = await makeBook()
    const scene = sceneId(b, 'The Harbour')
    await b.vault.updateMeta(scene, { ai: 'never' })
    expect(startersContext(b, { focus: { view: 'write', scene }, language: 'en' })).toBeNull()
    const a = new ScriptedAdapter([])
    expect(
      await suggestStarters(handle(a), b, { focus: { view: 'write', scene }, language: 'en' }),
    ).toEqual([])
    expect(a.requests).toHaveLength(0)
  })

  it('reads the World entry open, and the outline on the Board', async () => {
    const b = await makeBook()
    const mara = b.world!.list().find((e) => e.name === 'Mara Vey')!
    expect(
      startersContext(b, { focus: { view: 'world', entry: mara.id }, language: 'en' }),
    ).toContain('World entry "Mara Vey" (character)')
    const board = startersContext(b, { focus: { view: 'board', scenes: [] }, language: 'en' })!
    expect(board).toContain('- The Harbour\n- The Wheelhouse')
  })

  it('asks in the interface language and keeps short distinct lines', async () => {
    const b = await makeBook()
    const scene = sceneId(b, 'The Harbour')
    const a = new ScriptedAdapter([
      {
        text: JSON.stringify({
          starters: [
            'Pourquoi Joss est-il si froid avec Mara',
            '  pourquoi joss est-il si froid avec mara ',
            'x'.repeat(80),
            '- Où est passé le ferry',
            'Que sait Mara de la tempête',
          ],
        }),
      },
    ])
    const list = await suggestStarters(handle(a), b, {
      focus: { view: 'write', scene },
      language: 'fr',
    })
    expect(list).toEqual([
      'Pourquoi Joss est-il si froid avec Mara',
      'Où est passé le ferry',
      'Que sait Mara de la tempête',
    ])
    expect(JSON.stringify(a.requests[0]!.messages)).toContain('Write them in French')
  })

  it('fails when the reply is not JSON or has fewer than two usable starters', async () => {
    const b = await makeBook()
    const scene = sceneId(b, 'The Harbour')
    const ask = (text: string) =>
      suggestStarters(handle(new ScriptedAdapter([{ text }])), b, {
        focus: { view: 'write', scene },
        language: 'en',
      })
    await expect(ask('Sure! Here are some ideas.')).rejects.toThrow('not JSON')
    await expect(
      ask(JSON.stringify({ starters: ['Why is Joss so cold', 'x'.repeat(80)] })),
    ).rejects.toThrow('1 usable')
    expect(checkStarters(['a', 'b', 'c', 'd'])).toEqual(['a', 'b', 'c'])
  })

  it('after a reply, follows up on the last exchange and the text it changed', async () => {
    const b = await makeBook()
    const scene = sceneId(b, 'The Harbour')
    const turns: Turn[] = [
      { type: 'user', id: 'u0', text: 'Who is Joss to Mara?', at: '', sees: [] },
      {
        type: 'assistant',
        id: 'a0',
        text: 'Her brother.',
        at: '',
        receipts: [],
        cards: [],
        model: 'm',
      },
      { type: 'user', id: 'u1', text: 'Make Joss warmer when she arrives', at: '', sees: [] },
      {
        type: 'assistant',
        id: 'a1',
        text: 'Joss now smiles before he speaks. Tell me if you want it longer.',
        at: '',
        receipts: [],
        cards: [],
        model: 'm',
        changes: {
          id: 'c1',
          title: 'Warmer Joss',
          ops: [
            {
              kind: 'text',
              scene,
              title: 'The Harbour',
              old: '“You’re late,” Joss said.',
              new: 'Joss smiled. “You’re late.”',
              origin: 'assisted',
            },
          ],
          opState: ['applied'],
          state: 'applied',
          model: 'm',
          skills: [],
          at: '',
          findings: [],
          snapshots: [],
        },
      },
    ]
    expect(lastReply(turns)?.id).toBe('a1')
    expect(lastReply(turns.slice(0, 3))).toBeNull()
    const ctx = startersContext(b, { focus: { view: 'write', scene }, language: 'en', turns })!
    expect(ctx).toContain('The writer asked:\nMake Joss warmer when she arrives')
    expect(ctx).toContain('Shiro answered:\nJoss now smiles before he speaks.')
    expect(ctx).toContain(
      'In the scene "The Harbour", Shiro replaced:\n“You’re late,” Joss said.\nwith:\nJoss smiled.',
    )
    expect(ctx).toContain('Earlier in the conversation:\nWriter: Who is Joss to Mara?')
    const a = new ScriptedAdapter([
      { text: JSON.stringify({ starters: ['Make the smile longer', 'Show Mara noticing it'] }) },
    ])
    await suggestStarters(handle(a), b, { focus: { view: 'write', scene }, language: 'en', turns })
    const sent = JSON.stringify(a.requests[0]!.messages)
    expect(sent).toContain('carry on from Shiro')
    expect(sent).not.toContain('about what they are looking at now')
    expect(JSON.stringify(a.requests[0]!.system)).toContain(
      'might ask their writing assistant next',
    )
  })

  it('follows the background model until it is given its own', () => {
    const main: ModelRef = { route: 'key', provider: 'anthropic', modelId: 'big' }
    const quick: ModelRef = { route: 'local', provider: 'ollama', modelId: 'small' }
    const own: ModelRef = { route: 'key', provider: 'openai', modelId: 'mine' }
    const m = (x: object) => migrateModelSettings(x as never)
    const s = BUILT_IN.suggestions
    expect(resolveModel(s, m({ main, quick: null }))).toBeNull()
    expect(resolveModel(s, m({ main, quick }))).toEqual(quick)
    expect(resolveModel(s, m({ main, quick, actions: { [s.key]: own } }))).toEqual(own)
  })
})
