import { readTranslation, type Comment } from '@shiro/core'
import { describe, expect, it } from 'vitest'
import {
  ActionError,
  blurbContext,
  BUILTIN_SKILLS,
  buildContext,
  builtinAction,
  DEFAULT_GUARDS,
  findScene,
  HIDDEN_TITLE,
  HOSTED_MODELS,
  newChangeSet,
  outline,
  projectCard,
  restApi,
  runAction,
  runTool,
  ScriptedAdapter,
  threadText,
  translateInto,
  translateTitles,
  variableGetter,
  type Book,
  type ModelHandle,
  type ToolCtx,
} from '../src'
import { makeBook, sceneId } from './helpers'

// A scene the writer hid from Shiro (`ai: never`, Write's scene menu): no model, agent, plugin or
// MCP read sees its text, whatever path it would take.
const SECRET = 'as the storm broke'
const profile = HOSTED_MODELS.find((m) => m.id === 'claude-sonnet-5-5')!.profile
const handle = (adapter: ScriptedAdapter): ModelHandle => ({ adapter, id: 't', name: 'T', profile })

async function hiddenBook(): Promise<{ b: Book; id: string }> {
  const b = await makeBook()
  const id = sceneId(b, 'The Harbour')
  await b.vault.saveScene(id, b.vault.bodyOf(id), { ai: 'never' })
  return { b, id }
}
const ctx = (book: Book): ToolCtx => ({
  book,
  mode: 'manual',
  changes: newChangeSet('t', 'm'),
  guards: DEFAULT_GUARDS,
  skills: BUILTIN_SKILLS,
  loaded: [],
})

describe('a scene hidden from Shiro', () => {
  it('sends neither its selection nor the text at the cursor with a chat turn', async () => {
    const { b, id } = await hiddenBook()
    const c = buildContext(b, {
      harness: 'agent',
      focus: {
        view: 'write',
        scene: id,
        selection: SECRET,
        cursorBefore: `Mara reached ${SECRET}`,
      },
      viewOn: true,
      pinned: [],
      skills: [],
      memory: '',
      locale: 'en',
      mode: 'manual',
    })
    expect(c.focusText).toContain('hid from Shiro')
    expect(c.focusText).not.toContain('The Harbour')
    expect(c.focusText).not.toContain(SECRET)
    expect(c.marker).not.toContain('The Harbour')
  })

  it('keeps its title, synopsis, POV and story time out of the outline and the project card', async () => {
    const { b, id } = await hiddenBook()
    await b.vault.saveScene(id, b.vault.bodyOf(id), { synopsis: 'Mara finds the ferry gone.' })
    const row = outline(b).find((r) => r.id === id)!
    expect(row).toMatchObject({ title: HIDDEN_TITLE, synopsis: '', pov: null, hidden: true })
    const card = projectCard(b)
    expect(card).not.toContain('The Harbour')
    const read = await runTool('read', { what: 'outline' }, ctx(b))
    expect(read.content).not.toContain('The Harbour')
    expect(read.content).not.toContain('ferry gone')
    // Nor can the agent find it by its title.
    expect(findScene(b, 'The Harbour')).toBeUndefined()
    const guards = await runTool('check', { what: 'guards', scene: id }, ctx(b))
    expect(guards.content).not.toContain('The Harbour')
  })

  it('gives no variable its title or details, and the scene after says nothing of it', async () => {
    const { b, id } = await hiddenBook()
    const get = variableGetter({ book: b, place: { scene: id } })
    for (const name of ['scene', 'scene.title', 'scene.pov', 'scene.time', 'scene.location'])
      expect(get(name), name).toBe('')
    expect(get('outline')).not.toContain('The Harbour')
    const after = sceneId(b, 'The Wheelhouse')
    const c = buildContext(b, {
      harness: 'agent',
      focus: { view: 'write', scene: after },
      viewOn: true,
      pinned: [],
      skills: [],
      memory: '',
      locale: 'en',
      mode: 'manual',
    })
    expect(c.focusText).toContain('The Wheelhouse')
    expect(c.focusText).not.toContain('Day 1, dusk')
  })

  it('sends neither its title nor its synopsis to translate titles or to the blurb kit', async () => {
    const { b, id } = await hiddenBook()
    await b.vault.saveScene(id, b.vault.bodyOf(id), { synopsis: 'Mara finds the ferry gone.' })
    const ad = new ScriptedAdapter([{ text: JSON.stringify({ titles: {}, synopses: {} }) }])
    await translateTitles({ ...handle(ad), id: 'claude-sonnet-5-5', route: 'key' }, b, 'fr')
    expect(JSON.stringify(ad.requests)).not.toContain('The Harbour')
    expect(JSON.stringify(ad.requests)).not.toContain('ferry gone')
    expect(blurbContext(b)).not.toContain('The Harbour')
  })

  it('shows no comment thread on it to the agent', async () => {
    const { b, id } = await hiddenBook()
    const r = await runTool('comments', { action: 'list' }, ctx(b))
    expect(r.content).not.toContain('The Harbour')
    const add = await runTool('comments', { action: 'add', scene: id, text: 'Note' }, ctx(b))
    expect(add.content).toMatch(/^No scene/)
  })

  it('refuses Write and Rewrite in it, and runs nothing else on what the editor sent', async () => {
    const { b, id } = await hiddenBook()
    const ad = new ScriptedAdapter([{ text: 'More.' }])
    const run = runAction({
      action: builtinAction('continue'),
      model: () => handle(ad),
      book: b,
      place: { scene: id, before: `Mara reached ${SECRET}`, after: '' },
      locale: 'en',
      skills: [],
      guards: DEFAULT_GUARDS,
    })
    await expect(run).rejects.toBeInstanceOf(ActionError)
    await expect(run).rejects.toMatchObject({ code: 'hidden' })
    expect(ad.requests).toHaveLength(0)
  })

  it('quotes nothing from it in a comment thread', async () => {
    const { b, id } = await hiddenBook()
    const c = {
      id: 'c1',
      doc: id,
      quote: SECRET,
      text: 'Too quick?',
      author: 'Ana',
      source: 'writer',
    } as Comment
    expect(threadText(b, c)).toContain('Too quick?')
    expect(threadText(b, c)).not.toContain(SECRET)
  })

  it('stays out of the agent’s counts and replacements', async () => {
    const { b } = await hiddenBook()
    const count = await runTool('count', { what: 'phrase', phrase: 'storm' }, ctx(b))
    expect(count.content).not.toMatch(/: [1-9]/)
    const preview = await runTool(
      'replace_all',
      { find: 'storm', replace: 'gale', scope: 'book', apply: false },
      ctx(b),
    )
    expect(preview.content).toMatch(/^0 matches in 0 scenes/)
    expect(preview.content).not.toContain(SECRET)
  })

  it('is never sent to translate: its translation is left for the writer', async () => {
    const { b, id } = await hiddenBook()
    const work = new ScriptedAdapter([
      { text: JSON.stringify({ titles: {}, synopses: {} }) },
      { text: '[[1]]\nRousse gardait les yeux sur les balises.' },
    ])
    const done = await translateInto(
      { ...handle(work), id: 'claude-sonnet-5-5', route: 'key' },
      b,
      'fr',
    )
    expect(done.total).toBe(2)
    expect(JSON.stringify(work.requests)).not.toContain(SECRET)
    expect(await readTranslation(b.vault.fs, 'fr', id)).toBeNull()
  })

  it('reads as empty over the REST API, and an agent’s compile leaves it out', async () => {
    const { b, id } = await hiddenBook()
    const saved: string[] = []
    const api = restApi({
      client: 'Cursor',
      suggests: true,
      book: async () => b,
      saveExport: async (name, data) => {
        saved.push(new TextDecoder().decode(data))
        return `/tmp/${name}`
      },
    })
    const call = async (method: string, path: string, body = '') =>
      JSON.parse((await api({ method, path, headers: {}, body })).body)
    const hidden = await call('GET', `/scenes/${encodeURIComponent(id)}`)
    expect(hidden.body).toBe('')
    // Not its title, path or details either: the outline shows none of them.
    expect(hidden).toEqual({ id, hidden: true, body: '' })
    const out = await call('POST', '/tools/compile', JSON.stringify({ format: 'md' }))
    expect(JSON.stringify(out)).toContain('1 scenes hidden from Shiro were left out')
    expect(saved[0]).toContain('Rousse kept his eyes')
    expect(saved[0]).not.toContain(SECRET)
  })

  it('keeps World entries set to never out of the REST API too', async () => {
    const b = await makeBook()
    const port = b.world!.list().find((e) => e.name === 'Port Laurent')!
    await b.world!.update(port.id, { include: 'never' })
    const api = restApi({ client: 'Cursor', suggests: true, book: async () => b })
    const world = JSON.parse(
      (await api({ method: 'GET', path: '/world', headers: {}, body: '' })).body,
    )
    expect(world.map((e: { name: string }) => e.name)).not.toContain('Port Laurent')
  })

  it('goes with every chat message when set to always, within a budget and not twice', async () => {
    const b = await makeBook()
    const wheel = sceneId(b, 'The Wheelhouse')
    const harbour = sceneId(b, 'The Harbour')
    await b.vault.saveScene(wheel, b.vault.bodyOf(wheel), { ai: 'always' })
    const input = {
      harness: 'agent' as const,
      focus: { view: 'none' as const },
      viewOn: true,
      pinned: [],
      skills: [],
      memory: '',
      locale: 'en' as const,
      mode: 'manual' as const,
    }
    const c = buildContext(b, input)
    expect(c.focusText).toContain('always see these')
    expect(c.focusText).toContain('Rousse kept his eyes')
    expect(c.sees).toContainEqual({
      kind: 'scene',
      id: wheel,
      label: 'The Wheelhouse',
      why: 'always',
    })
    // In view, it is sent once; left out of this chat, not at all.
    const inView = buildContext(b, { ...input, focus: { view: 'write', scene: wheel } })
    expect(inView.focusText.split('Rousse kept his eyes').length - 1).toBe(1)
    const out = buildContext(b, { ...input, excluded: [wheel] })
    expect(out.focusText).not.toContain('Rousse kept his eyes')
    // Never and always are one setting: a hidden scene is never sent this way.
    await b.vault.saveScene(harbour, b.vault.bodyOf(harbour), { ai: 'never' })
    expect(buildContext(b, input).focusText).not.toContain(SECRET)
  })
})
