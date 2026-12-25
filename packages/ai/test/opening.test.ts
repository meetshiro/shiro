import { passFromTemplate, savePasses, startPass } from '@shiro/core'
import { describe, expect, it } from 'vitest'
import {
  BUILT_IN,
  CLOUD_DEFAULTS,
  chatStatus,
  checkDescription,
  checkOpening,
  describeConversation,
  HOSTED_MODELS,
  nameConversation,
  needsDescription,
  newConversation,
  openingHash,
  openingSummary,
  phaseHint,
  savedChain,
  ScriptedAdapter,
  suggestOpening,
  type ModelHandle,
  type ModelRef,
  type Task,
  type Turn,
  migrateModelSettings,
} from '../src'
import { makeBook, sceneId } from './helpers'

/** The first model an action runs on from the saved settings, or null when Shiro builds it. */
const resolveModel = (...a: Parameters<typeof savedChain>) => savedChain(...a)[0] ?? null

const profile = HOSTED_MODELS.find((m) => m.id === 'claude-haiku-5-5')!.profile
const handle = (adapter: ScriptedAdapter): ModelHandle => ({ adapter, id: 'm', name: 'M', profile })

describe('The opening summary', () => {
  it('reads the outline and never the text', async () => {
    const b = await makeBook()
    const s = openingSummary(b, { language: 'en', lastScene: sceneId(b, 'The Harbour') })
    expect(s.book.title).toBe('Salt and Silence')
    expect(s.scenes.map((n) => n.title)).toEqual(['The Harbour', 'The Wheelhouse', 'Empty'])
    const harbour = s.scenes[0]!
    expect(harbour.chapter).toBe('Chapter 1')
    expect(harbour.status).toBe('Draft')
    expect(harbour.words).toBeGreaterThan(0)
    expect(s.book.lastScene).toBe(harbour.id)
    const json = JSON.stringify(s)
    expect(json).not.toContain('storm broke')
    expect(json).not.toContain('channel markers')
  })

  it('leaves out scenes hidden from Shiro, and a last scene that is hidden', async () => {
    const b = await makeBook()
    const id = sceneId(b, 'The Wheelhouse')
    await b.vault.updateMeta(id, { ai: 'never' })
    const s = openingSummary(b, { language: 'en', lastScene: id })
    expect(s.scenes.map((n) => n.title)).not.toContain('The Wheelhouse')
    expect(s.book.lastScene).toBeNull()
  })

  it('carries the active pass and each scene’s step in it', async () => {
    const b = await makeBook()
    const def = passFromTemplate('line', 'en')
    await savePasses(b.vault, [def])
    await startPass(b.vault, def.id)
    const s = openingSummary(b, { language: 'en' })
    expect(s.book.pass).toMatchObject({ id: `pass:${def.id}`, name: def.name, done: 0 })
    expect(s.scenes.every((n) => n.pass === 'todo')).toBe(true)
    expect(phaseHint(s)).toBe('revising')
  })

  it('hints the phase from the outline', async () => {
    const b = await makeBook()
    const s = openingSummary(b, { language: 'en' })
    expect(phaseHint(s)).toBe('drafting')
    expect(phaseHint({ ...s, scenes: [] })).toBe('empty')
    const outlined = s.scenes.map((n, i) => ({
      ...n,
      words: i === 0 ? 10 : 0,
      synopsis: 'Something happens.',
    }))
    const many = [...outlined, ...outlined, ...outlined, ...outlined].map((n, i) => ({
      ...n,
      id: `${n.id}-${i}`,
      words: i === 0 ? 10 : 0,
    }))
    expect(phaseHint({ ...s, scenes: many })).toBe('outlining')
  })

  it('hashes the same summary the same way', async () => {
    const b = await makeBook()
    const a = openingSummary(b, { language: 'en' })
    expect(openingHash(a)).toBe(openingHash(openingSummary(b, { language: 'en' })))
    expect(openingHash(a)).not.toBe(openingHash(openingSummary(b, { language: 'fr' })))
  })
})

describe('The opening answer', () => {
  it('keeps suggestions about what the summary names, and drops the rest', async () => {
    const b = await makeBook()
    const s = openingSummary(b, { language: 'en' })
    const harbour = s.scenes[0]!.id
    const o = checkOpening(
      {
        phase: 'drafting',
        headline: 'Mara is still on the quay.',
        suggestions: [
          { text: '1. What happens next in The Harbour?', why: '40 words, Draft', about: harbour },
          { text: 'Read Léa’s comments', why: 'Three new', about: 'comments:9' },
          { text: 'what happens next in the harbour?', why: 'again', about: harbour },
          { text: 'x'.repeat(80), why: 'too long', about: harbour },
          { text: 'Is the book’s middle too long?', why: 'Three scenes', about: 'book' },
        ],
      },
      s,
    )
    expect(o?.suggestions.map((x) => x.text)).toEqual([
      'What happens next in The Harbour?',
      'Is the book’s middle too long?',
    ])
    expect(o?.headline).toBe('Mara is still on the quay.')
    // A list mark goes, a number that starts the reason stays.
    expect(o?.suggestions[0]?.why).toBe('40 words, Draft')
  })

  it('gives nothing with fewer than two, or no headline; a bad phase becomes the hint', async () => {
    const b = await makeBook()
    const s = openingSummary(b, { language: 'en' })
    const one = [{ text: 'Go on', why: '', about: 'book' }]
    expect(checkOpening({ phase: 'drafting', headline: 'Hi', suggestions: one }, s)).toBeNull()
    const two = [...one, { text: 'Stop', why: '', about: 'book' }]
    expect(checkOpening({ phase: 'drafting', headline: '', suggestions: two }, s)).toBeNull()
    expect(checkOpening({ phase: 'party', headline: 'Hi', suggestions: two }, s)?.phase).toBe(
      phaseHint(s),
    )
    // The goal is only something to talk about when there is one today.
    const goal = [...one, { text: 'Plan tonight', why: '', about: 'goal' }]
    expect(checkOpening({ phase: 'drafting', headline: 'Hi', suggestions: goal }, s)).toBeNull()
    const today = openingSummary(b, { language: 'en', today: { goal: 500, written: 0 } })
    expect(
      checkOpening({ phase: 'drafting', headline: 'Hi', suggestions: goal }, today),
    ).not.toBeNull()
  })

  it('asks once, in the writer’s language, from the summary alone', async () => {
    const b = await makeBook()
    const s = openingSummary(b, { language: 'fr' })
    const a = new ScriptedAdapter([
      {
        text: JSON.stringify({
          phase: 'drafting',
          headline: 'Mara attend toujours sur le quai.',
          suggestions: [
            { text: 'Que se passe-t-il ensuite ?', why: 'Brouillon', about: s.scenes[0]!.id },
            { text: 'Le milieu est-il trop long ?', why: 'Trois scènes', about: 'book' },
          ],
        }),
      },
    ])
    const o = await suggestOpening(handle(a), s)
    expect(o.suggestions).toHaveLength(2)
    expect(a.requests).toHaveLength(1)
    const prompt = JSON.stringify(a.requests[0]!.messages)
    expect(prompt).toContain('French')
    expect(prompt).toContain('The Harbour')
    expect(prompt).not.toContain('storm broke')
  })

  it('throws on a reply it cannot use', async () => {
    const b = await makeBook()
    const s = openingSummary(b, { language: 'en' })
    await expect(
      suggestOpening(handle(new ScriptedAdapter([{ text: 'Sure!' }])), s),
    ).rejects.toThrow()
  })

  it('has its own model, Haiku on Shiro Cloud, and follows the small jobs otherwise', () => {
    expect(CLOUD_DEFAULTS.open).toBe('claude-haiku-5-5')
    const main: ModelRef = { route: 'key', provider: 'anthropic', modelId: 'big' }
    const quick: ModelRef = { route: 'key', provider: 'openai', modelId: 'small' }
    const own: ModelRef = { route: 'key', provider: 'openai', modelId: 'mine' }
    const m = (x: object) => migrateModelSettings(x as never)
    expect(resolveModel(BUILT_IN.opening, m({ main, quick }))).toEqual(quick)
    expect(
      resolveModel(BUILT_IN.opening, m({ main, quick, actions: { 'shiro/suggestions': own } })),
    ).toEqual(quick)
    expect(
      resolveModel(BUILT_IN.opening, m({ main, quick, actions: { 'shiro/opening': main } })),
    ).toEqual(main)
  })
})

// ---------------------------------------------------------------- statuses

const user = (id: string): Turn => ({ type: 'user', id, text: 'Hi', at: '', sees: [] })
const reply = (id: string, extra: Partial<Extract<Turn, { type: 'assistant' }>> = {}): Turn => ({
  type: 'assistant',
  id,
  text: 'Hello',
  at: '',
  receipts: [],
  cards: [],
  model: 'm',
  ...extra,
})
const task = (state: Task['state'], extra: Partial<Task> = {}) =>
  ({ state, needsOk: false, items: [], ...extra }) as unknown as Task

describe('Chat statuses', () => {
  it('is nothing for an ordinary chat', () => {
    expect(chatStatus({ turns: [user('u'), reply('a')] })).toBeNull()
    expect(chatStatus({ turns: [] })).toBeNull()
  })

  it('reads the task, the changes waiting and the last reply', () => {
    const at = (t: Partial<Extract<Turn, { type: 'assistant' }>>) => ({
      turns: [user('u'), reply('a', t)],
    })
    expect(chatStatus(at({ task: task('running') }))).toBe('running')
    expect(chatStatus(at({ task: task('paused', { waitingFor: 'question' }) }))).toBe('question')
    expect(chatStatus(at({ task: task('paused', { waitingFor: 'stuck' }) }))).toBe('question')
    expect(chatStatus(at({ task: task('paused', { waitingFor: 'gate' }) }))).toBe('review')
    expect(chatStatus(at({ task: task('waiting', { needsOk: true }) }))).toBe('review')
    expect(chatStatus(at({ changes: { state: 'proposed' } as never }))).toBe('review')
    expect(chatStatus(at({ task: task('paused', { waitingFor: 'limit' }) }))).toBe('paused')
    expect(chatStatus(at({ task: task('paused') }))).toBe('paused')
    expect(chatStatus(at({ task: task('failed') }))).toBe('failed')
    expect(chatStatus(at({ error: 'Network' }))).toBe('failed')
    expect(chatStatus(at({ task: task('done') }))).toBeNull()
    expect(chatStatus(at({ task: task('stopped') }))).toBeNull()
  })

  it('takes the first that applies, and a failure only while it is the last word', () => {
    const turns = [
      user('u1'),
      reply('a1', { changes: { state: 'proposed' } as never }),
      user('u2'),
      reply('a2', { error: 'Network' }),
    ]
    expect(chatStatus({ turns })).toBe('review')
    const healed = [user('u1'), reply('a1', { error: 'Network' }), user('u2'), reply('a2')]
    expect(chatStatus({ turns: healed })).toBeNull()
  })
})

// ---------------------------------------------------------------- descriptions

describe('Chat descriptions', () => {
  const chat = () => {
    const c = newConversation()
    c.turns.push(
      { type: 'user', id: 'u1', text: 'Why is Joss so cold here?', at: '', sees: [] },
      reply('a1', { text: 'Joss blames her for the ferry.' }),
    )
    return c
  }

  it('names and describes a chat in one call', async () => {
    const a = new ScriptedAdapter([
      { text: '{"title": "Why Joss is cold", "description": "Joss blames Mara for the ferry"}' },
    ])
    expect(await nameConversation(handle(a), chat())).toEqual({
      title: 'Why Joss is cold',
      description: 'Joss blames Mara for the ferry',
    })
    expect(a.requests).toHaveLength(1)
  })

  it('keeps the title when the reply is not JSON', async () => {
    const a = new ScriptedAdapter([{ text: 'Title: Why Joss is cold' }])
    expect(await nameConversation(handle(a), chat())).toEqual({
      title: 'Why Joss is cold',
      description: null,
    })
  })

  it('rewrites the description after three new messages from the writer', async () => {
    const c = chat()
    c.description = 'Joss blames Mara'
    c.describedAt = 1
    expect(needsDescription(c)).toBe(false)
    for (const i of [2, 3, 4]) c.turns.push(user(`u${i}`), reply(`a${i}`))
    expect(needsDescription(c)).toBe(true)
    const a = new ScriptedAdapter([{ text: 'Joss forgives Mara at the wheelhouse' }])
    expect(await describeConversation(handle(a), c)).toBe('Joss forgives Mara at the wheelhouse')
    expect(checkDescription('x'.repeat(120))).toBeNull()
    expect(checkDescription('Description: « La tempête »')).toBe('La tempête')
  })
})
