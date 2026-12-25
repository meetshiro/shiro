import { earlierOf, isRun, type LedgerFile, type Reading } from '@shiro/core'
import { describe, expect, it } from 'vitest'
import {
  actionsFromFiles,
  filledBySource,
  settingsOf,
  analyzersOf,
  builtinAction,
  builtinActions,
  checkAnalyzers,
  callsOf,
  definitionId,
  emptyAnalysisFile,
  HOSTED_MODELS,
  jobOf,
  LeaseView,
  leaseStep,
  LEASE_TTL_MS,
  mirror,
  parseAction,
  readScene,
  resolveActions,
  Scheduler,
  ScriptedAdapter,
  seedFromAiHash,
  setPrefs,
  setSyncedInBook,
  shiroBase,
  staleFor,
  wouldRead,
  textHash,
  type Book,
  type ModelHandle,
} from '../src'
import { makeBook, sceneId } from './helpers'

const profile = HOSTED_MODELS.find((m) => m.id === 'claude-sonnet-5-5')!.profile
const handle = (adapter: ScriptedAdapter): ModelHandle => ({
  adapter,
  id: 'm',
  name: 'Test model',
  profile,
})

const synopsis = () => builtinAction('synopsis')
const sceneInfo = () => builtinAction('scene-info')
const analyzers = () => [synopsis(), sceneInfo()]

/** The model's answer for both of Shiro's analyzers, merged in one call. */
const answer = (o: { synopsis?: string; quote?: string; pov?: string } = {}) =>
  JSON.stringify({
    synopsis: {
      synopsis: [
        {
          value: o.synopsis ?? 'Mara reaches the harbour in a storm; the ferry has gone.',
          quote: o.quote ?? 'Mara reached the harbour as the storm broke.',
        },
      ],
    },
    'scene-info': {
      pov: [{ value: o.pov ?? 'Mara Vey', quote: 'She looked everywhere for the ferry' }],
      cast: [
        { value: 'Mara', quote: 'Mara reached the harbour' },
        { value: 'Joss', quote: '“You’re late,” Joss said.' },
        { value: 'Old Pell', quote: 'the storm broke' },
      ],
      mentioned: [],
      location: [{ value: 'Port Laurent', quote: 'a quote that is not in the scene' }],
      story_time: [],
    },
  })

async function readAll(b: Book, scene: string, adapter: ScriptedAdapter) {
  const stale = await staleFor(b, scene, analyzers(), emptyAnalysisFile(), { definitionToo: true })
  const calls = callsOf(stale, analyzers())
  const out = []
  for (const jobs of calls) out.push(...(await readScene(handle(adapter), b, scene, jobs)).outcomes)
  return out
}

const readingsOf = (f: LedgerFile, key: string) =>
  f.readings.filter((r): r is Reading => !isRun(r) && r.key === key)

describe('the analyzer format', () => {
  it('reads run, settings, outputs, merge and the version of Shiro’s own analyzers', () => {
    const s = synopsis()
    expect(s.run).toMatchObject({ on: 'settle', scope: 'scene', delay: 30, policy: 'inherit' })
    expect(s.settings.map((f) => f.id)).toEqual(['length', 'person', 'guide'])
    expect(s.settings[0]!.optionsFr).toContain('une liste de temps forts')
    expect(s.outputs[0]).toMatchObject({ to: 'fields', fields: ['synopsis'], write: 'fill' })
    expect(s.merge).toBe('scene-info')
    expect(s.version).toBe(1)
    expect(s.surfaces).toEqual([])
    expect(sceneInfo().outputs[0]!.fields).toEqual([
      'pov',
      'cast',
      'mentioned',
      'location',
      'story_time',
    ])
  })

  it('refuses inputs the writer did not keep, a report that runs by itself and a schema too big', () => {
    const r = parseAction(
      `---\nid: x\nkind: analyze\ntitle: X\nrun:\n  on: settle\n  reads: [found.wounds, previous]\noutput:\n  - to: report\n  - to: data\n    keys:\n      - id: curve\n        schema:\n          type: object\n          properties:\n            a: { type: object, properties: { b: { type: object, properties: { c: { type: object, properties: { d: { type: string } } } } } } }\n---\nRead {{settings.nope}} {{scene | numbered}}`,
      { plugin: 'project' },
    )
    expect(r.ok).toBe(false)
    const messages = r.problems.map((p) => p.message).join('\n')
    expect(messages).toContain('found.wounds')
    expect(messages).toContain('only runs by hand')
    expect(messages).toContain('four levels deep')
    expect(messages).toContain('{{settings.nope}}')
  })

  it('a copy that extends Shiro’s keeps its handler and what it leaves out', () => {
    const r = parseAction(
      `---\nextends: shiro/continuity@1\ntitle: My continuity\n---\nCheck only the names. {{scene}}`,
      { plugin: 'project', base: shiroBase },
    )
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.action.id).toBe('continuity')
    expect(r.action.title).toBe('My continuity')
    expect(r.action.steps.at(-1)).toMatchObject({
      handler: 'continuity',
      prompt: 'Check only the names. {{scene}}',
    })
    expect(r.action.extends).toEqual({ id: 'continuity', version: 1 })
    expect(r.action.kind).toBe('analyze')
    // A file that does not extend one cannot name a handler.
    const bad = parseAction(
      `---\nid: mine\nkind: analyze\ntitle: Mine\nsteps:\n  - id: check\n    handler: continuity\n---\n`,
      { plugin: 'project' },
    )
    expect(bad.ok).toBe(false)
  })

  it('a copy of the synopsis inherits its settings, run and outputs, with its own prompt', () => {
    const r = parseAction(
      `---\nextends: shiro/synopsis@1\n---\nIn {{settings.length}}, in the past tense.\n\n{{scene | numbered}}`,
      {
        plugin: 'project',
        base: shiroBase,
      },
    )
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.action.settings).toHaveLength(3)
    expect(r.action.run?.on).toBe('settle')
    expect(r.action.merge).toBe('scene-info')
    expect(r.action.steps.at(-1)!.promptFr).toBeUndefined()
    expect(definitionId(r.action, {})).toMatch(/^shiro\/synopsis@1\+project:/)
  })
})

describe('which copy runs', () => {
  const copy = parseAction(`---\nextends: shiro/synopsis@1\n---\nShort. {{scene}}`, {
    plugin: 'project',
    base: shiroBase,
  })
  const lib = parseAction(`---\nextends: shiro/synopsis@1\n---\nFrom the library. {{scene}}`, {
    plugin: 'library',
    base: shiroBase,
  })
  if (!copy.ok || !lib.ok) throw new Error('copies')

  it('the project’s copy replaces Shiro’s, and says it is edited', () => {
    const map = resolveActions([
      { origin: 'shiro', actions: builtinActions() },
      { origin: 'project', actions: [copy.action] },
    ])
    const r = map.get('synopsis')!
    expect(r.origin).toBe('project')
    expect(r.edited).toBe(true)
    expect(r.background).toBe(true)
    expect(r.replaces?.origin).toBe('shiro')
  })

  it('background reading skips the library: Shiro’s own runs there', () => {
    const sources = [
      { origin: 'library' as const, actions: [lib.action] },
      { origin: 'shiro' as const, actions: builtinActions() },
    ]
    expect(resolveActions(sources).get('synopsis')!.origin).toBe('library')
    expect(resolveActions(sources).get('synopsis')!.background).toBe(false)
    expect(resolveActions(sources, { background: true }).get('synopsis')!.origin).toBe('shiro')
  })

  it('Shiro’s analyzers are synopsis, scene-info, where the beats are, Knowledge and its review, the World rules check and the rate template, and a circle in after is refused', () => {
    const list = analyzersOf(resolveActions([{ origin: 'shiro', actions: builtinActions() }]))
    expect(list.map((r) => r.action.id).sort()).toEqual([
      'beat-places',
      'knowledge',
      'knowledge-review',
      'rate',
      'scene-info',
      'synopsis',
      'world-rules',
    ])
    expect(checkAnalyzers(list)).toEqual([])
    const a = parseAction(
      `---\nid: a\nkind: analyze\ntitle: A\nrun: { on: settle, after: [b] }\n---\n{{scene}}`,
      { plugin: 'project' },
    )
    const b = parseAction(
      `---\nid: b\nkind: analyze\ntitle: B\nrun: { on: settle, after: [a] }\n---\n{{scene}}`,
      { plugin: 'project' },
    )
    if (!a.ok || !b.ok) throw new Error('parse')
    const problems = checkAnalyzers(
      analyzersOf(resolveActions([{ origin: 'project', actions: [a.action, b.action] }])),
    )
    expect(problems.map((p) => p.id).sort()).toEqual(['a', 'b'])
  })
})

describe('reading a scene', () => {
  it('one call for both analyzers; readings carry their quotes; fields are mirrored with the dot', async () => {
    const b = await makeBook()
    const id = sceneId(b, 'The Harbour')
    await b.vault.updateMeta(id, { pov: undefined, location: undefined })
    const adapter = new ScriptedAdapter([{ text: answer() }])
    const out = await readAll(b, id, adapter)
    expect(adapter.requests).toHaveLength(1)
    const req = adapter.requests[0]!
    const prompt = JSON.stringify(req.messages)
    expect(prompt).toContain('## synopsis')
    expect(prompt).toContain('## scene-info')
    expect(prompt).toContain('two sentences')
    // The scene is sent once.
    expect(prompt.split('Mara reached the harbour').length - 1).toBe(1)
    expect(out.map((o) => o.id).sort()).toEqual(['scene-info', 'synopsis'])
    const n = b.vault.node(id)!
    expect(n.meta.synopsis).toBe('Mara reaches the harbour in a storm; the ferry has gone.')
    expect(n.meta.pov).toBe('[[Mara Vey]]')
    expect(n.meta.cast).toEqual(['[[Mara Vey]]', '[[Joss Tamberlane]]'])
    // A quote not in the text drops the item: no location.
    expect(n.meta.location).toBeUndefined()
    expect(n.meta.ai_filled).toEqual(expect.arrayContaining(['synopsis', 'pov', 'cast']))
    const f = await b.vault.ledger.read(id)
    const syn = readingsOf(f, 'synopsis')[0]!
    expect(syn).toMatchObject({
      by: 'synopsis',
      state: 'found',
      quote: 'Mara reached the harbour as the storm broke.',
    })
    expect(syn.context).toContain('storm')
    // A name the World does not have is kept as raw, never made an entry.
    expect(readingsOf(f, 'cast').find((r) => r.raw)?.raw).toBe('Old Pell')
    expect(b.world!.list().some((e) => e.name === 'Old Pell')).toBe(false)
    expect(
      f.readings
        .filter(isRun)
        .map((r) => r.by)
        .sort(),
    ).toEqual(['scene-info', 'synopsis'])
  })

  it('never replaces what the writer set: a different reading is a proposal', async () => {
    const b = await makeBook()
    const id = sceneId(b, 'The Harbour')
    await b.vault.updateMeta(id, { synopsis: 'My own words.' })
    const adapter = new ScriptedAdapter([{ text: answer({ pov: 'Joss' }) }])
    const out = await readAll(b, id, adapter)
    const n = b.vault.node(id)!
    expect(n.meta.synopsis).toBe('My own words.')
    expect(n.meta.pov).toBe('[[Mara Vey]]')
    expect(out.find((o) => o.id === 'synopsis')!.proposals[0]!.key).toBe('synopsis')
    expect(out.find((o) => o.id === 'scene-info')!.proposals.map((p) => p.key)).toContain('pov')
  })

  it('a value Shiro replaces goes to the field’s earlier values', async () => {
    const b = await makeBook()
    const id = sceneId(b, 'The Harbour')
    await readAll(b, id, new ScriptedAdapter([{ text: answer() }]))
    await b.vault.saveScene(id, `${b.vault.bodyOf(id)}\n\nThe gulls came back.`)
    await readAll(
      b,
      id,
      new ScriptedAdapter([{ text: answer({ synopsis: 'The gulls come back to the harbour.' }) }]),
    )
    expect(b.vault.node(id)!.meta.synopsis).toBe('The gulls come back to the harbour.')
    const was = earlierOf(await b.vault.ledger.read(id), 'synopsis')
    expect(was).toMatchObject([
      { value: 'Mara reaches the harbour in a storm; the ferry has gone.', by: 'shiro' },
    ])
  })

  it('a field kept in sync in no scene is only offered, unless a scene was handed back', async () => {
    const b = await makeBook()
    const id = sceneId(b, 'The Harbour')
    await b.vault.updateMeta(id, { synopsis: undefined })
    await readAll(b, id, new ScriptedAdapter([{ text: answer() }]))
    expect(b.vault.node(id)!.meta.ai_filled).toContain('synopsis')

    // Off in every scene: the value stays, as the writer's, and the next reading is offered.
    expect(await setSyncedInBook(b, 'synopsis', false)).toBe(1)
    expect(b.vault.project.details?.unsynced).toEqual(['synopsis'])
    expect(b.vault.node(id)!.meta.ai_filled ?? []).not.toContain('synopsis')
    await b.vault.updateMeta(id, { synopsis: undefined })
    await b.vault.saveScene(id, `${b.vault.bodyOf(id)}\n\nThe gulls came back.`)
    const out = await readAll(
      b,
      id,
      new ScriptedAdapter([{ text: answer({ synopsis: 'The gulls come back to the harbour.' }) }]),
    )
    expect(b.vault.node(id)!.meta.synopsis).toBeUndefined()
    expect(out.find((o) => o.id === 'synopsis')!.proposals).toMatchObject([
      { key: 'synopsis', value: 'The gulls come back to the harbour.' },
    ])

    // On again: the empty field takes Shiro's latest reading, without a call.
    expect(await setSyncedInBook(b, 'synopsis', true)).toBe(1)
    expect(b.vault.project.details?.unsynced).toBeUndefined()
    expect(b.vault.node(id)!.meta.synopsis).toBe('The gulls come back to the harbour.')
    expect(b.vault.node(id)!.meta.ai_filled).toContain('synopsis')
  })

  it('asked to read now, a current scene is read again', async () => {
    const b = await makeBook()
    const id = sceneId(b, 'The Harbour')
    await readAll(b, id, new ScriptedAdapter([{ text: answer() }]))
    expect(await staleFor(b, id, analyzers())).toEqual([])
    expect(
      (await staleFor(b, id, analyzers(), undefined, { now: true })).map((s) => s.why),
    ).toEqual(['asked', 'asked'])
  })

  it('a scene hidden from Shiro never reaches the model', async () => {
    const b = await makeBook()
    const id = sceneId(b, 'The Harbour')
    await b.vault.updateMeta(id, { ai: 'never' })
    const adapter = new ScriptedAdapter([{ text: answer() }])
    expect(await staleFor(b, id, analyzers())).toEqual([])
    const r = await readScene(handle(adapter), b, id, [jobOf(b, synopsis(), id)])
    expect(r.outcomes).toEqual([])
    expect(adapter.requests).toHaveLength(0)
  })

  it('a failed call keeps the readings from before and marks the run failed', async () => {
    const b = await makeBook()
    const id = sceneId(b, 'The Harbour')
    await readAll(b, id, new ScriptedAdapter([{ text: answer() }]))
    await b.vault.saveScene(id, `${b.vault.bodyOf(id)}\n\nThe gulls came back.`)
    const out = await readAll(b, id, new ScriptedAdapter([{ text: 'nope' }, { text: 'nope' }]))
    expect(out.every((o) => !o.ok)).toBe(true)
    const f = await b.vault.ledger.read(id)
    expect(readingsOf(f, 'synopsis')).toHaveLength(1)
    expect(f.readings.filter(isRun).every((r) => !r.ok)).toBe(true)
    // Failed runs are stale, to be tried again.
    expect((await staleFor(b, id, analyzers())).map((s) => s.why)).toEqual(['failed', 'failed'])
  })
})

describe('staleness', () => {
  it('a read scene is current; a change to its text or to a setting makes it stale', async () => {
    const b = await makeBook()
    const id = sceneId(b, 'The Harbour')
    await readAll(b, id, new ScriptedAdapter([{ text: answer() }]))
    expect(
      await staleFor(b, id, analyzers(), emptyAnalysisFile(), { definitionToo: true }),
    ).toEqual([])
    // The writer wants a list of beats: the definition changed, but "Not now" reads nothing...
    const file = setPrefs(emptyAnalysisFile(), 'synopsis', (p) => ({
      ...p,
      settings: { length: 'a list of beats' },
    }))
    expect(await staleFor(b, id, analyzers(), file)).toEqual([])
    expect(
      (await staleFor(b, id, analyzers(), file, { definitionToo: true })).map((s) => s.why),
    ).toEqual(['definition'])
    // The question counts the scenes Shiro read before, not the ones it never read.
    expect((await wouldRead(b, analyzers(), file)).scenes).toEqual([id])
    // ...until the scene changes: then it is read with the new settings.
    await b.vault.saveScene(id, `${b.vault.bodyOf(id)}\n\nThe gulls came back.`)
    const stale = await staleFor(b, id, analyzers(), file)
    expect(stale.map((s) => [s.job.action.id, s.why])).toEqual([
      ['synopsis', 'text'],
      ['scene-info', 'text'],
    ])
    expect(stale[0]!.job.settings.length).toBe('a list of beats')
    // Changing the model re-reads nothing: it is not part of the definition.
    expect(definitionId(synopsis(), stale[0]!.job.settings)).toBe(stale[0]!.job.def)
  })

  it('a run record from a newer Shiro is left alone', async () => {
    const b = await makeBook()
    const id = sceneId(b, 'The Harbour')
    await b.vault.ledger.update(id, (f) => ({
      ...f,
      readings: [
        {
          key: '_run',
          by: 'synopsis',
          text: 'x',
          def: 'shiro/synopsis@9:abc',
          inputs: '',
          when: 'now',
          ok: true,
        },
      ],
    }))
    expect((await staleFor(b, id, [synopsis()], undefined, { definitionToo: true })).length).toBe(0)
  })
})

describe('moving from ai_hash', () => {
  it('upgrading a 60-scene book reads nothing again, and imports what Shiro filled', async () => {
    const b = await makeBook()
    const ch = b.vault.manuscript.children[0]!
    const ids: string[] = []
    for (let i = 0; i < 60; i++) {
      const s = await b.vault.createScene(ch.id, `Scene ${i}`)
      const body = `Mara walked the pier for the ${i}th time.`
      await b.vault.saveScene(s.id, body, {
        synopsis: `Mara walks, ${i}.`,
        cast: ['[[Mara Vey]]'],
        ai_filled: ['synopsis', 'cast'],
        ai_hash: textHash(`${body}\n`),
      })
      ids.push(s.id)
    }
    const seedOf = (a: ReturnType<typeof synopsis>) => ({
      id: a.id,
      keys: a.outputs.flatMap((o) => o.fields ?? []),
      def: jobOf(b, a, ids[0]!).def,
      inputs: (scene: string) => jobOf(b, a, scene).inputs,
    })
    const r = await seedFromAiHash(b, [seedOf(synopsis()), seedOf(sceneInfo())])
    expect(r.scenes).toBe(60)
    expect(r.imported).toBe(120)
    for (const id of ids)
      expect(
        await staleFor(b, id, analyzers(), emptyAnalysisFile(), { definitionToo: true }),
      ).toEqual([])
    const f = await b.vault.ledger.read(ids[3]!)
    expect(readingsOf(f, 'synopsis')[0]).toMatchObject({
      source: 'none',
      state: 'found',
      value: 'Mara walks, 3.',
    })
    expect(readingsOf(f, 'cast')[0]!.value).toMatch(/^entry:/)
    // A second open seeds nothing more.
    expect((await seedFromAiHash(b, [seedOf(synopsis()), seedOf(sceneInfo())])).scenes).toBe(0)
  })
})

describe('mirroring', () => {
  it('a field with the dot whose reading is rejected or gone is emptied', () => {
    const def = { key: 'synopsis', name: 'Synopsis', type: 'text' as const }
    const ledger: LedgerFile = { v: 1, scope: 's', readings: [] }
    const m = mirror(
      { meta: { synopsis: 'Old', ai_filled: ['synopsis'] } },
      ledger,
      'synopsis',
      [{ def, write: 'fill' }],
      [],
    )
    expect(m.meta).toEqual({ synopsis: undefined, ai_filled: undefined })
    const kept = mirror(
      { meta: { synopsis: 'Mine' } },
      ledger,
      'synopsis',
      [{ def, write: 'fill' }],
      [],
    )
    expect(kept.meta).toEqual({})
  })
})

describe('the scheduler', () => {
  it('runs the open scene first, one at a time, and tries a failed job once more', async () => {
    const order: string[] = []
    let fail = true
    let go = false
    const s = new Scheduler({
      concurrency: () => 1,
      priority: (scene) => (scene === 'open' ? 0 : 1),
      allowed: () => go,
      run: async (job) => {
        order.push(job.scene)
        if (job.scene === 'bad' && fail) return 'failed'
        return 'ok'
      },
    })
    s.enqueue([
      { scene: 'a', analyzers: ['synopsis'] },
      { scene: 'open', analyzers: ['synopsis'] },
      { scene: 'bad', analyzers: ['synopsis'] },
    ])
    expect(s.status()).toMatchObject({ waiting: 3, total: 3, done: 0 })
    expect(s.status().scenes.map((x) => x.state)).toEqual(['waiting', 'waiting', 'waiting'])
    go = true
    s.pump()
    await s.idle()
    expect(order).toEqual(['open', 'a', 'bad'])
    s.enqueue([{ scene: 'bad', analyzers: ['synopsis'] }])
    await s.idle()
    expect(s.failed('bad', 'synopsis')).toBe(true)
    // Failed twice: left alone until the writer asks again.
    s.enqueue([{ scene: 'bad', analyzers: ['synopsis'] }])
    await s.idle()
    expect(order.filter((x) => x === 'bad')).toHaveLength(2)
    fail = false
    s.retry('bad')
    s.enqueue([{ scene: 'bad', analyzers: ['synopsis'] }])
    await s.idle()
    expect(s.failed('bad', 'synopsis')).toBe(false)
  })

  it('stops: what runs is aborted, what waits is dropped, and the batch is forgotten', async () => {
    const aborted: string[] = []
    let release: () => void = () => {}
    const s = new Scheduler({
      concurrency: () => 1,
      priority: () => 0,
      allowed: () => true,
      run: (job, signal) =>
        new Promise((resolve) => {
          release = () => resolve('ok')
          signal.addEventListener('abort', () => {
            aborted.push(job.scene)
            resolve('failed')
          })
        }),
    })
    s.enqueue([
      { scene: 'a', analyzers: ['x'] },
      { scene: 'b', analyzers: ['x'] },
    ])
    expect(s.status().scenes).toEqual([
      { scene: 'a', state: 'reading' },
      { scene: 'b', state: 'waiting' },
    ])
    s.cancel()
    await s.idle()
    release()
    expect(aborted).toEqual(['a'])
    expect(s.status()).toMatchObject({ running: 0, waiting: 0, total: 0 })
    // A stopped read is not a failure: the scene is read again at its next change.
    expect(s.failed('a', 'x')).toBe(false)
  })

  it('waits while the policy says no', async () => {
    let ok = false
    const ran: string[] = []
    const s = new Scheduler({
      concurrency: () => 2,
      priority: () => 0,
      allowed: () => ok,
      run: async (j) => (ran.push(j.scene), 'ok'),
    })
    s.enqueue([{ scene: 'a', analyzers: ['x'] }])
    await s.idle()
    expect(ran).toEqual([])
    ok = true
    s.pump()
    await s.idle()
    expect(ran).toEqual(['a'])
  })
})

describe('the cloud lease', () => {
  it('one device reads; when it goes, another takes over', () => {
    const view = new LeaseView()
    // Two devices claim at once: the lower client id holds it.
    view.observe(
      [
        { client: 7, n: 1 },
        { client: 3, n: 1 },
      ],
      0,
    )
    expect(leaseStep(view, 7, true, true, 10)).toBe('release')
    expect(leaseStep(view, 3, true, true, 10)).toBe('run')
    // Device 3 goes: its state leaves awareness, and 7 may claim.
    view.observe([{ client: 7, n: 1 }], 20)
    expect(leaseStep(view, 7, true, false, 20)).toBe('run')
    // A claim not renewed lapses, even while its state stays.
    view.observe([{ client: 2, n: 1 }], 30)
    expect(view.holder(30)).toBe(2)
    expect(view.holder(30 + LEASE_TTL_MS)).toBe(null)
    // A device whose writer may not edit never claims.
    expect(leaseStep(new LeaseView(), 5, false, false, 0)).toBe('wait')
  })
})

describe('Filled by Shiro (docs/analysis 6.4)', () => {
  it('makes a copy of the rate analyzer that fills one field from the question', () => {
    const src = filledBySource(
      { key: 'tension', name: 'Tension' },
      'How tense is the scene for its POV character?',
    )
    expect(src.id).toBe('rate-tension')
    const { actions, problems } = actionsFromFiles(
      { [src.file]: src.text },
      { plugin: 'project', base: shiroBase },
    )
    expect(problems).toEqual([])
    const a = actions[0]!
    expect(a.kind).toBe('analyze')
    expect(a.output.fields).toEqual(['tension'])
    expect(a.run?.on).toBe('settle')
    expect(settingsOf(a).question).toBe('How tense is the scene for its POV character?')
    expect(a.steps[0]!.prompt).toContain('{{settings.question}}')
    // The field's help goes along, so its scale is the one the writer set.
    const helped = filledBySource(
      { key: 'tension', name: 'Tension', help: 'From 1, calm, to 5, can’t breathe.' },
      'How tense is it?',
    )
    const b = actionsFromFiles(
      { [helped.file]: helped.text },
      { plugin: 'project', base: shiroBase },
    )
    expect(settingsOf(b.actions[0]!).question).toBe(
      'How tense is it?\n\nTension: From 1, calm, to 5, can’t breathe.',
    )
    // Shiro's own template runs for no field until a copy names one.
    expect(builtinAction('rate').run?.on).toBe('off')
  })
})
