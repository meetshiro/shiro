import { describe, expect, it } from 'vitest'
import {
  builtinAction,
  DEFAULT_GUARDS,
  HOSTED_MODELS,
  runAction,
  setLock,
  ScriptedAdapter,
  type ChatRequest,
  type ModelHandle,
} from '../src'
import { makeBook, sceneId } from './helpers'

const profile = HOSTED_MODELS.find((m) => m.id === 'claude-sonnet-5-5')!.profile
const handle = (adapter: ScriptedAdapter): ModelHandle => ({
  adapter,
  id: 'test-model',
  name: 'Test model',
  profile,
})
const promptOf = (r: ChatRequest) =>
  r.messages
    .flatMap((m) => m.content)
    .map((c) => (c.type === 'text' ? c.text : ''))
    .join('\n')

const HARD =
  'She looked everywhere for the ferry but it was not there anymore, and the water was grey and empty.'

/** "Make it easier to read" on a hard sentence of the prose report (docs/book, readers). */
describe('make it easier to read', () => {
  it('asks for the book’s reading level, with the paragraph for context', async () => {
    const b = await makeBook()
    await b.vault.saveProject({ audience: 'middle-grade' })
    const id = sceneId(b, 'The Harbour')
    const ad = new ScriptedAdapter([
      { text: 'She looked for the ferry everywhere. It was gone. The water was grey and empty.' },
    ])
    const r = await runAction({
      action: builtinAction('easier'),
      model: () => handle(ad),
      book: b,
      place: { scene: id, selection: 'She looked everywhere for the ferry but it was not there' },
      locale: 'en',
      skills: [],
      guards: DEFAULT_GUARDS,
    })
    const prompt = promptOf(ad.requests[0]!)
    expect(prompt).toContain('Readers: middle grade (about ages 8 to 12).')
    expect(prompt).toContain('US school grade 3 to 6')
    expect(prompt).toContain('You may split it')
    expect(prompt).toMatch(/Add no fact/)
    expect(prompt).toMatch(/tense and the person/)
    expect(prompt).toContain('Write in American English')
    // The paragraph is the selection's whole paragraph, and only it.
    expect(prompt).toContain(HARD)
    expect(prompt).not.toContain('the storm broke')
    expect(prompt).toContain('Return only the rewritten passage.')
    expect(r).toMatchObject({
      kind: 'rewrite',
      mode: 'replace',
      scene: id,
      variants: ['She looked for the ferry everywhere. It was gone. The water was grey and empty.'],
    })
  })

  it('takes the paragraph the editor sends, and the level the writer set', async () => {
    const b = await makeBook()
    await b.vault.saveProject({ audience: 'specialist', prose: { targetGrade: 11 } } as never)
    const ad = new ScriptedAdapter([{ text: 'Plainer.' }])
    await runAction({
      action: builtinAction('easier'),
      model: () => handle(ad),
      book: b,
      place: { scene: sceneId(b, 'The Harbour'), selection: HARD, paragraph: 'From the editor.' },
      locale: 'en',
      skills: [],
      guards: DEFAULT_GUARDS,
    })
    const prompt = promptOf(ad.requests[0]!)
    expect(prompt).toContain('Readers: specialists of the field.')
    expect(prompt).toContain('US school grade 11 or lower')
    expect(prompt).toContain('From the editor.')
  })

  it('says nothing of readers the writer has not set', async () => {
    const b = await makeBook()
    const ad = new ScriptedAdapter([{ text: 'Plainer.' }])
    await runAction({
      action: builtinAction('easier'),
      model: () => handle(ad),
      book: b,
      place: { scene: sceneId(b, 'The Harbour'), selection: HARD },
      locale: 'en',
      skills: [],
      guards: DEFAULT_GUARDS,
    })
    const prompt = promptOf(ad.requests[0]!)
    expect(prompt).not.toContain('Readers:')
    expect(prompt).toMatch(/US school grade \d+ or lower/)
  })

  it('writes the prompt in French for a French book', async () => {
    const b = await makeBook('fr')
    await b.vault.saveProject({ audience: 'young-adult' })
    const id = sceneId(b, 'The Harbour')
    const ad = new ScriptedAdapter([{ text: 'Elle chercha le ferry. Il n’était plus là.' }])
    await runAction({
      action: builtinAction('easier'),
      model: () => handle(ad),
      book: b,
      place: { scene: id, selection: HARD },
      locale: 'fr',
      skills: [],
      guards: DEFAULT_GUARDS,
    })
    const prompt = promptOf(ad.requests[0]!)
    expect(prompt).toContain('Lecteurs : jeunes adultes')
    expect(prompt).toMatch(/niveau scolaire américain \d+ (à \d+|ou moins)/)
    expect(prompt).toContain('Renvoie seulement le passage réécrit.')
  })

  it('never reads a hidden scene, nor changes a locked one', async () => {
    const b = await makeBook()
    const id = sceneId(b, 'The Harbour')
    const ad = new ScriptedAdapter([{ text: 'Plainer.' }])
    const run = () =>
      runAction({
        action: builtinAction('easier'),
        model: () => handle(ad),
        book: b,
        place: { scene: id, selection: HARD, paragraph: HARD },
        locale: 'en',
        skills: [],
        guards: DEFAULT_GUARDS,
      })
    const body = b.vault.bodyOf(id)
    await b.vault.saveScene(id, body, { ai: 'never' })
    await expect(run()).rejects.toMatchObject({ code: 'hidden' })
    await b.vault.saveScene(id, body, { ai: 'always' })
    await setLock(b.vault, id, true)
    await expect(run()).rejects.toMatchObject({ code: 'locked' })
    expect(ad.requests).toHaveLength(0)
  })

  it('shows in the selection menus as a Rewrite action', () => {
    const a = builtinAction('easier')
    expect(a).toMatchObject({
      key: 'com.meetshiro.core/easier',
      kind: 'rewrite',
      title: 'Make it easier to read',
      titleFr: 'Rendre plus facile à lire',
      input: { selection: 'required' },
    })
    expect(a.surfaces).toContain('selection')
  })
})
