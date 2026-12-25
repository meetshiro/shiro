import { describe, expect, it } from 'vitest'
import {
  activePass,
  carryRevisions,
  clearPassColours,
  finishPass,
  forgetPassInScenes,
  isDue,
  matchesFilter,
  MemoryFs,
  normaliseRevisionRuns,
  passesField,
  passesOf,
  passCoverage,
  passesSummary,
  passFromTemplate,
  passId,
  passProgress,
  pausePass,
  readRevisions,
  revisedScenes,
  savePasses,
  scenePass,
  scenePasses,
  scenesInPass,
  setScenePass,
  startPass,
  tickCheck,
  Vault,
  worklist,
  writeRevisions,
  type Comment,
  PASS_TEMPLATES,
  templateQuestion,
} from '../src'

async function book() {
  const fs = new MemoryFs()
  const v = await Vault.create(fs, { title: 'The Salt Road', type: 'novel', language: 'en' })
  const ch1 = await v.createFolder(v.manuscript.id, 'Low tide')
  const ch2 = await v.createFolder(v.manuscript.id, 'Crossing')
  const a = await v.createScene(ch1.id, 'The auction')
  const b = await v.createScene(ch1.id, 'Tomas')
  const c = await v.createScene(ch2.id, 'The ferry')
  await v.saveScene(a.id, 'Mara sells the boat.')
  await v.saveScene(b.id, 'Tomas on the quay.')
  await v.saveScene(c.id, 'The ferry left at dusk.')
  return { fs, v, ch1, ch2, a: a.id, b: b.id, c: c.id }
}

describe('pass definitions', () => {
  it('makes passes from templates in both languages', () => {
    const line = passFromTemplate('line', 'en')
    expect(line).toMatchObject({ id: 'line', name: 'Line pass', color: 'ochre', state: 'todo' })
    expect(line.sentenceLevel).toBe(true)
    expect(line.checklist.length).toBeGreaterThan(3)
    const fr = passFromTemplate('dialogue', 'fr')
    expect(fr.name).toBe('Passe des dialogues')
    // French typography: a no-break space before the colon.
    expect(fr.checklist.some((c) => c.includes('\u00a0:'))).toBe(true)
  })

  it('makes ids from names, unique', () => {
    expect(passId('Sensitivity pass', [])).toBe('sensitivity-pass')
    expect(passId('Passe de récit', [])).toBe('passe-de-recit')
    expect(passId('Line', ['line'])).toBe('line-2')
    expect(passId('2nd draft', [])).toBe('nd-draft')
    expect(passId('!!!', [])).toBe('pass')
  })

  it('cleans passes a hand edit broke', () => {
    const list = passesOf({
      passes: [
        { id: 'line', name: '', checklist: ['a', 3] },
        { id: 'line' },
        { id: 'Bad Id' },
        null,
      ] as never,
    })
    expect(list).toHaveLength(1)
    expect(list[0]).toMatchObject({ name: 'line', checklist: ['a'], state: 'todo', color: 'slate' })
  })

  it('keeps one active pass, and pauses the last one when another starts', async () => {
    const { v } = await book()
    await savePasses(v, [passFromTemplate('structure', 'en'), passFromTemplate('line', 'en')])
    expect(activePass(v.project)).toBeNull()
    await startPass(v, 'structure')
    expect(activePass(v.project)?.id).toBe('structure')
    await startPass(v, 'line')
    expect(passesOf(v.project).map((d) => d.state)).toEqual(['paused', 'active'])
    await pausePass(v)
    expect(v.project.activePass).toBeNull()
    await startPass(v, 'line')
    await finishPass(v, 'line')
    expect(passesOf(v.project)[1]!.state).toBe('done')
    expect(activePass(v.project)).toBeNull()
    await expect(
      savePasses(v, [
        { ...passFromTemplate('line', 'en'), state: 'active' },
        { ...passFromTemplate('proof', 'en'), state: 'active' },
      ]),
    ).rejects.toThrow('Only one')
  })

  it('takes a named snapshot of every scene in the pass when it starts', async () => {
    const { v, ch2, c, a } = await book()
    await savePasses(v, [
      { ...passFromTemplate('line', 'en'), scope: { kind: 'chapters', ids: [ch2.id] } },
    ])
    const name = await startPass(v, 'line', { snapshot: true })
    expect(name).toBe('Before Line pass')
    expect((await v.listSnapshots(c)).map((s) => s.name)).toEqual(['Before Line pass'])
    expect(await v.listSnapshots(a)).toEqual([])
    // Resuming does not take a second one.
    await pausePass(v)
    expect(await startPass(v, 'line', { snapshot: true })).toBeNull()
    expect(passesOf(v.project)[0]!.snapshot).toBe('Before Line pass')
  })
})

describe('scenes in a pass', () => {
  it('reads both front matter shapes', () => {
    const all = scenePasses({
      meta: {
        passes: {
          structure: 'done',
          line: { step: 'doing', checks: [2, 0, 2, -1, 'x'] },
          proof: { checks: [1] },
          bad: 'maybe',
        },
      },
    })
    expect(all).toEqual({
      structure: { step: 'done', checks: [] },
      line: { step: 'doing', checks: [0, 2] },
      proof: { step: 'doing', checks: [1] },
    })
    expect(scenePass({ meta: {} }, 'line')).toEqual({ step: 'todo', checks: [] })
    expect(passesField({ a: { step: 'todo', checks: [] } })).toBeUndefined()
    expect(
      passesField({ a: { step: 'done', checks: [] }, b: { step: 'doing', checks: [1] } }),
    ).toEqual({
      a: 'done',
      b: { step: 'doing', checks: [1] },
    })
  })

  it('ticks checks, sets steps and counts progress', async () => {
    const { v, a, b, c } = await book()
    const line = passFromTemplate('line', 'en')
    await savePasses(v, [line])
    await tickCheck(v, a, 'line', 0, true)
    expect(scenePass(v.node(a)!, 'line')).toEqual({ step: 'doing', checks: [0] })
    await tickCheck(v, a, 'line', 2, true)
    await tickCheck(v, a, 'line', 0, false)
    expect(scenePass(v.node(a)!, 'line').checks).toEqual([2])
    await setScenePass(v, b, 'line', { step: 'done' })
    await setScenePass(v, c, 'line', { step: 'skip' })
    expect(passProgress(v, line)).toEqual({
      total: 3,
      todo: 0,
      doing: 1,
      done: 1,
      skip: 1,
      ratio: 2 / 3,
    })
    // The state is in the scene's file.
    expect(await v.fs.read(v.node(b)!.path)).toMatch(/passes:\n {2}line: done/)
    expect(await forgetPassInScenes(v, 'line')).toBe(3)
    expect(v.node(b)!.meta.passes).toBeUndefined()
  })

  it('scopes a pass to chapters, statuses or picked scenes', async () => {
    const { v, ch1, a, b, c } = await book()
    await v.updateMeta(c, { status: 'Revised' })
    const ids = (scope: Parameters<typeof scenesInPass>[1]['scope']) =>
      scenesInPass(v, { scope }).map((n) => n.id)
    expect(ids({ kind: 'all' })).toEqual([a, b, c])
    expect(ids({ kind: 'chapters', ids: [ch1.id] })).toEqual([a, b])
    expect(ids({ kind: 'status', values: ['Revised'] })).toEqual([c])
    expect(ids({ kind: 'scenes', ids: [c, a] })).toEqual([a, c])
  })

  it('summarises passes for agents, leaving hidden scenes out', async () => {
    const { v, a, b } = await book()
    await savePasses(v, [passFromTemplate('scene', 'en')])
    await startPass(v, 'scene')
    await setScenePass(v, a, 'scene', { step: 'done' })
    await v.updateMeta(b, { ai: 'never' })
    const s = passesSummary(v, { hidden: (n) => n.meta.ai === 'never' })
    expect(s.active).toBe('scene')
    expect(s.passes[0]!.progress.done).toBe(1)
    expect(s.scenes.map((x) => x.title)).toEqual(['The auction', 'The ferry'])
  })
})

describe('revision colours', () => {
  it('lets a later run cover an earlier one', () => {
    expect(
      normaliseRevisionRuns([
        { from: 0, to: 10, pass: 'scene' },
        { from: 4, to: 6, pass: 'line' },
        { from: 10, to: 12, pass: 'scene' },
        { from: 3, to: 3, pass: 'line' },
      ]),
    ).toEqual([
      { from: 0, to: 4, pass: 'scene' },
      { from: 4, to: 6, pass: 'line' },
      { from: 6, to: 12, pass: 'scene' },
    ])
  })

  it('carries colours over text changed elsewhere', () => {
    const before = 'The ferry left at dusk.'
    const after = 'At last the ferry left at dusk.'
    const out = carryRevisions(
      before,
      after,
      [{ from: 4, to: 9, pass: 'line' }],
      [{ id: 'd1', at: 23, text: ' She was tired.', pass: 'line' }],
    )
    expect(after.slice(out.runs[0]!.from, out.runs[0]!.to)).toBe('ferry')
    expect(out.deleted[0]!.at).toBe(after.length)
  })

  it('saves, clears per pass across the book, and removes empty records', async () => {
    const fs = new MemoryFs()
    await writeRevisions(fs, 's1', {
      text: 'abc def',
      runs: [
        { from: 0, to: 3, pass: 'scene' },
        { from: 4, to: 7, pass: 'line' },
      ],
      deleted: [{ id: 'x', at: 3, text: ' old', pass: 'line' }],
    })
    await writeRevisions(fs, 's2', {
      text: 'ghi',
      runs: [{ from: 0, to: 3, pass: 'line' }],
      deleted: [],
    })
    expect((await revisedScenes(fs)).sort()).toEqual(['s1', 's2'])
    expect(await clearPassColours(fs, 'line')).toBe(2)
    expect(await readRevisions(fs, 's1')).toMatchObject({
      runs: [{ from: 0, to: 3, pass: 'scene' }],
      deleted: [],
    })
    expect(await readRevisions(fs, 's2')).toBeNull()
    expect(await revisedScenes(fs)).toEqual(['s1'])
    expect(await clearPassColours(fs, null)).toBe(1)
    expect(await revisedScenes(fs)).toEqual([])
  })
})

describe('the worklist', () => {
  const c = (id: string, extra: Partial<Comment>): Comment => ({
    id,
    doc: 's',
    quote: '',
    text: id,
    author: 'Q',
    source: 'writer',
    at: `2026-10-0${id.length}`,
    ...extra,
  })

  it('lists tasks open first, by due day', () => {
    const list = [
      c('plain', {}),
      c('late', { task: { due: '2026-11-30' } }),
      c('done', { task: { due: '2026-11-01' }, resolved: true }),
      c('soon', { task: { due: '2026-11-08', pass: 'line' } }),
      c('none', { task: {} }),
    ]
    expect(worklist(list).map((x) => x.id)).toEqual(['soon', 'late', 'none', 'done'])
    expect(isDue(list[3]!, '2026-11-08')).toBe(true)
    expect(isDue(list[1]!, '2026-11-08')).toBe(false)
    expect(isDue(list[2]!, '2026-12-01')).toBe(false)
  })
})

describe('revision colours across a split', () => {
  it('keeps each half’s colours', async () => {
    const { carryRevisionsAcross } = await import('../src')
    const fs = new MemoryFs()
    const text = 'One line here.\nTwo more words.'
    await writeRevisions(fs, 'a', {
      text,
      runs: [
        { from: 4, to: 8, pass: 'line' },
        { from: 19, to: 23, pass: 'line' },
      ],
      deleted: [],
    })
    await carryRevisionsAcross(
      fs,
      ['a'],
      [
        { id: 'a', text: 'One line here.' },
        { id: 'b', text: 'Two more words.' },
      ],
    )
    const a = await readRevisions(fs, 'a')
    const b = await readRevisions(fs, 'b')
    expect('One line here.'.slice(a!.runs[0]!.from, a!.runs[0]!.to)).toBe('line')
    expect('Two more words.'.slice(b!.runs[0]!.from, b!.runs[0]!.to)).toBe('more')
  })
})

describe('templateQuestion', () => {
  it('asks a plain question for every template, in both languages', () => {
    for (const t of PASS_TEMPLATES) {
      expect(templateQuestion(t, 'en')).toMatch(/\?$/)
      // French typography: a non-breaking space before the question mark.
      expect(templateQuestion(t, 'fr')).toMatch(/\u00a0\?$/)
    }
  })
})

describe('the Board by pass step', () => {
  it('keeps the scenes a pass covers that are at the steps asked for', async () => {
    const { v, ch1, a, b, c } = await book()
    await savePasses(v, [
      { ...passFromTemplate('line', 'en'), scope: { kind: 'chapters', ids: [ch1.id] } },
    ])
    await setScenePass(v, b, 'line', { step: 'done' })
    const covers = passCoverage(v)
    const shown = (steps: ('todo' | 'doing' | 'done' | 'skip')[]) =>
      v
        .scenes()
        .filter((n) => matchesFilter(n, { step: { pass: 'line', steps } }, '', [], covers))
        .map((n) => n.id)
    // The ferry is outside the pass: it is at no step of it, not "not started".
    expect(shown(['todo'])).toEqual([a])
    expect(shown(['done'])).toEqual([b])
    expect(shown(['todo', 'done'])).toEqual([a, b])
    expect(shown(['skip'])).toEqual([])
    expect(covers('line', c)).toBe(false)
    // Without knowing what the pass covers, a step filter keeps nothing.
    expect(matchesFilter(v.node(a)!, { step: { pass: 'line', steps: ['todo'] } })).toBe(false)
  })
})

describe('checks about the book, and reading first', () => {
  it('splits a template into checks about the book and checks for each scene', async () => {
    const { answerBookCheck, TEMPLATE_BOOK_CHECKS } = await import('../src')
    const s = passFromTemplate('structure', 'en')
    expect(s.checklist).toEqual(['Every scene earns its place'])
    expect(s.bookChecks).toContain('The midpoint turns the story')
    expect(s.question).toBe('Does the story hold together?')
    expect(s.flow).toBe('read-first')
    // Sentence-level passes go straight to the text.
    expect(passFromTemplate('line', 'en').flow).toBe('direct')
    expect(passFromTemplate('line', 'en').bookChecks).toBeUndefined()
    // The split is by index, so every language must keep the same items in the same order.
    for (const t of PASS_TEMPLATES)
      for (const l of ['fr', 'de', 'es', 'hi', 'ja'] as const) {
        const en = passFromTemplate(t, 'en')
        const other = passFromTemplate(t, l)
        expect(other.checklist.length, `${t} ${l}`).toBe(en.checklist.length)
        expect(other.bookChecks?.length ?? 0, `${t} ${l}`).toBe(en.bookChecks?.length ?? 0)
        for (const i of TEMPLATE_BOOK_CHECKS[t])
          expect(i, `${t}`).toBeLessThan(en.checklist.length + (en.bookChecks?.length ?? 0))
      }
    const { v } = await book()
    await savePasses(v, [s])
    await answerBookCheck(v, 'structure', 2, 'not-yet')
    expect(passesOf(v.project)[0]!.answers).toEqual([null, null, 'not-yet', null])
    await expect(answerBookCheck(v, 'structure', 9, 'yes')).rejects.toThrow()
  })

  it('keeps old passes as they were: no book checks, straight to Revise', async () => {
    const { passStep } = await import('../src')
    const { v } = await book()
    await v.saveProject({
      passes: [
        {
          id: 'old',
          name: 'Old pass',
          color: 'slate',
          checklist: ['a'],
          state: 'todo',
          scope: { kind: 'all' },
        },
      ] as never,
    })
    const d = passesOf(v.project)[0]!
    expect(d.bookChecks).toBeUndefined()
    expect(d.flow).toBeUndefined()
    expect(passStep(d)).toBe('revise')
  })

  it('reads first, then revises only the scenes reading marked, and can widen again', async () => {
    const { doneReading, passStep, scenesMarked, widenPass, backToReading, passWrapUp } =
      await import('../src')
    const { v, a, b, c } = await book()
    await savePasses(v, [passFromTemplate('character', 'en')])
    await startPass(v, 'character')
    let d = passesOf(v.project)[0]!
    expect(passStep(d)).toBe('read')
    const comments = [
      { doc: b, task: { pass: 'character' } },
      { doc: c, task: { pass: 'character' } },
      { doc: a, task: { pass: 'line' } },
      { doc: a, resolved: true, task: { pass: 'character' } },
    ]
    expect(scenesMarked(v, d, comments).map((n) => n.id)).toEqual([b, c])
    // A task about several scenes marks each of them.
    expect(
      scenesMarked(v, d, [{ doc: b, task: { pass: 'character', scenes: [a] } }]).map((n) => n.id),
    ).toEqual([a, b])
    await doneReading(v, 'character', [b, c])
    d = passesOf(v.project)[0]!
    expect(passStep(d)).toBe('revise')
    expect(scenesInPass(v, d).map((n) => n.id)).toEqual([b, c])
    expect(d.readScope).toEqual({ kind: 'all' })
    const w = passWrapUp(v, d, comments)
    expect(w.scenes.total).toBe(2)
    expect(w.tasks).toEqual({ open: 2, resolved: 1 })
    await widenPass(v, 'character')
    d = passesOf(v.project)[0]!
    expect(scenesInPass(v, d)).toHaveLength(3)
    expect(d.readScope).toBeUndefined()
    await backToReading(v, 'character')
    expect(passStep(passesOf(v.project)[0]!)).toBe('read')
    // Pausing and resuming keeps the step.
    await pausePass(v)
    await startPass(v, 'character')
    expect(passesOf(v.project)[0]!.step).toBe('read')
  })

  it('names the next pass, and starts collections without a book to structure', async () => {
    const { nextPass, startingPasses } = await import('../src')
    const list = [
      { ...passFromTemplate('structure', 'en'), state: 'done' as const },
      { ...passFromTemplate('scene', 'en'), state: 'active' as const },
      passFromTemplate('line', 'en'),
    ]
    expect(nextPass(list)?.id).toBe('line')
    expect(
      startingPasses({ format: 'prose', fiction: false, genre: null, shape: 'collection' }),
    ).toEqual(['clarity', 'fact-check', 'line', 'proof'])
    expect(
      startingPasses({ format: 'prose', fiction: true, genre: null, shape: 'collection' }),
    ).not.toContain('structure')
  })
})
