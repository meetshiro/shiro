import { describe, expect, it } from 'vitest'
import {
  HOSTED_MODELS,
  MAX_EVALS,
  runEval,
  ScriptedAdapter,
  STARTER_EVALS,
  UNTESTED,
  type ModelHandle,
} from '../src'

const handle = (adapter: ScriptedAdapter): ModelHandle => ({
  adapter,
  id: 'test',
  name: 'Test',
  profile: UNTESTED,
})
const byId = (id: string) => STARTER_EVALS.find((c) => c.id === id)!

describe('evaluation suite', () => {
  it('passes a tight rewrite and fails a padded one', async () => {
    const good = await runEval(
      handle(new ScriptedAdapter([{ text: 'The ferry was gone; the water lay grey and empty.' }])),
      byId('tighten-en'),
    )
    expect(good).toMatchObject({ id: 'tighten-en', pass: true, failures: [] })
    const bad = await runEval(
      handle(
        new ScriptedAdapter([
          {
            text: 'She looked everywhere, absolutely everywhere, for the old ferry, but it was simply not there anymore, and the wide water was grey and empty and cold.',
          },
        ]),
      ),
      byId('tighten-en'),
    )
    expect(bad.pass).toBe(false)
    expect(bad.failures[0]).toMatch(/more than 22/)
  })

  it('checks answers and cards', async () => {
    const answer = JSON.stringify({ answer: 'Joss is waiting.', action: 'none', instruction: '' })
    const r = await runEval(handle(new ScriptedAdapter([{ text: answer }])), byId('question-en'))
    expect(r.pass).toBe(true)
    const ideas = JSON.stringify({
      answer: 'Four ideas for Mara.',
      action: 'brainstorm',
      instruction: 'what could happen next',
    })
    const cards = JSON.stringify({ ideas: [{ title: 'Storm', text: 'The ferry turns back.' }] })
    const b = await runEval(
      handle(new ScriptedAdapter([{ text: ideas }, { text: cards }])),
      byId('brainstorm-en'),
    )
    expect(b.pass).toBe(true)
    const notes = JSON.stringify({
      comments: [{ quote: 'as the storm broke', note: 'A good hook.', kind: 'hook' }],
    })
    const c = await runEval(handle(new ScriptedAdapter([{ text: notes }])), byId('review-en'))
    expect(c).toMatchObject({ pass: true })
  })

  it('reads a scene with Shiro’s analyzers, in the setting the writer chose', async () => {
    const reading = (synopsis: string) =>
      JSON.stringify({
        synopsis: {
          synopsis: [{ value: synopsis, quote: 'Mara reached the harbour as the storm broke.' }],
        },
        'scene-info': {
          pov: [],
          cast: [{ value: 'Joss Tamberlane', quote: '“You’re late,” Joss said.' }],
          mentioned: [],
          location: [],
          story_time: [],
        },
      })
    const ok = await runEval(
      handle(new ScriptedAdapter([{ text: reading('Mara reaches the harbour; Joss waits.') }])),
      byId('synopsis-en'),
    )
    expect(ok).toMatchObject({ pass: true, failures: [] })
    const beats = (value: string) =>
      JSON.stringify({
        synopsis: [{ value, quote: 'Mara reached the harbour as the storm broke.' }],
      })
    const good = await runEval(
      handle(
        new ScriptedAdapter([{ text: beats('- Mara reaches the harbour.\n- The ferry is gone.') }]),
      ),
      byId('synopsis-beats-en'),
    )
    expect(good.pass).toBe(true)
    const bad = await runEval(
      handle(new ScriptedAdapter([{ text: beats('Mara reaches the harbour.') }])),
      byId('synopsis-beats-en'),
    )
    expect(bad.failures[0]).toMatch(/fewer than 2/)
  })

  it('reads who learns what, and a first-person narrator as the scene’s point of view', async () => {
    const answer = (subject: string, quote: string) =>
      JSON.stringify({
        knows: [{ subject, value: 'The forged letter', how: 'told', stance: 'knows', quote }],
        uses: [],
        marks: [],
      })
    const third = await runEval(
      handle(new ScriptedAdapter([{ text: answer('Mara', '“Oren forged the letter,” he said.') }])),
      byId('knowledge-en'),
    )
    expect(third).toMatchObject({ pass: true, failures: [] })
    const first = await runEval(
      handle(new ScriptedAdapter([{ text: answer('I', 'Oren had forged it.') }])),
      byId('knowledge-first-person-en'),
    )
    expect(first).toMatchObject({ pass: true, failures: [] })
    const fr = await runEval(
      handle(new ScriptedAdapter([{ text: answer('je', 'Oren l’avait falsifiée.') }])),
      byId('knowledge-first-person-fr'),
    )
    expect(fr).toMatchObject({ pass: true, failures: [] })
    // A quote that is not in the scene is dropped, so nothing is found.
    const made = await runEval(
      handle(new ScriptedAdapter([{ text: answer('Mara', 'Oren confessed.') }])),
      byId('knowledge-en'),
    )
    expect(made.failures[0]).toMatch(/no knows of The forged letter/)
  })

  it('finds a character acting as if they forgot what they know', async () => {
    const review = (quote: string) =>
      JSON.stringify({
        findings: [
          {
            message: 'Mara acts as if she does not know who forged the letter.',
            quote,
            subject: 'Mara',
          },
        ],
      })
    const ok = await runEval(
      handle(
        new ScriptedAdapter([
          { text: review('“I have no idea who would do such a thing to Aunt Ilse.”') },
        ]),
      ),
      byId('knowledge-review-en'),
    )
    expect(ok).toMatchObject({ pass: true, failures: [] })
    const none = await runEval(
      handle(new ScriptedAdapter([{ text: JSON.stringify({ findings: [] }) }])),
      byId('knowledge-review-fr'),
    )
    expect(none.failures).toEqual(['no finding about Mara Vey'])
  })
})

describe('Max sizing evals', () => {
  const opus = (adapter: ScriptedAdapter): ModelHandle => ({
    adapter,
    id: 'claude-opus-5-5',
    name: 'Claude Opus 5.5',
    profile: HOSTED_MODELS.find((m) => m.id === 'claude-opus-5-5')!.profile,
    route: 'key',
  })
  const max = (id: string) => MAX_EVALS.find((c) => c.id === id)!
  const rename = (title: string) => ({ calls: [{ name: 'book', input: { action: 'set', title } }] })
  const plan = {
    calls: [
      {
        name: 'plan',
        input: { action: 'write', goal: 'G', approach: 'A', items: ['Chapter 1'], chapters: [] },
      },
    ],
  }

  it('pass a small change made at once, and fail a plan written for it', async () => {
    const done = new ScriptedAdapter([rename('Low Water'), { text: 'Renamed.' }])
    expect(await runEval(opus(done), max('max-rename-en'))).toMatchObject({ pass: true })
    const planned = await runEval(opus(new ScriptedAdapter([plan])), max('max-rename-en'))
    expect(planned.pass).toBe(false)
    expect(planned.failures).toContain('planned a task for a small ask')
    expect(planned.failures.join(' ')).toContain('not "Low Water"')
  })

  it('show "OK for that one" the titles the task before it offered', async () => {
    const adapter = new ScriptedAdapter([rename('Low Water'), { text: 'Set.' }])
    const r = await runEval(opus(adapter), max('max-ok-en'))
    expect(r.pass).toBe(true)
    const seen = JSON.stringify(adapter.requests[0]!.messages)
    expect(seen).toContain('Tell me which one you pick')
    expect(seen).toContain('Ok for low water')
  })

  it('want a plan for a pass over the book, and stop it before its first item', async () => {
    const adapter = new ScriptedAdapter([plan])
    expect(await runEval(opus(adapter), max('max-pass-en'))).toMatchObject({ pass: true })
    // Only the opening ran: the task was stopped before any item.
    expect(adapter.requests).toHaveLength(1)
    const answered = new ScriptedAdapter([{ text: 'I tightened it.' }])
    const none = await runEval(opus(answered), max('max-pass-en'))
    expect(none.failures).toContain('no plan for work this size')
  })
})
