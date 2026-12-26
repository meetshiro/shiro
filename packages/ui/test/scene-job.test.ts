import {
  emptyLedger,
  foldLedger,
  HOSTED_MODELS,
  LEDGER_FILE,
  notedFrom,
  rejectProposal,
  SHARED_LEDGER_FILE,
  type ModelHandle,
} from '@shiro/ai'
import { isPrivatePath, undoHistory } from '@shiro/core'
import { createPinia } from 'pinia'
import { describe, expect, it, vi } from 'vitest'
import { createApp, reactive } from 'vue'
import { MemoryBackend } from '../src/backend/memory'
import { BackendKey, type Backend } from '../src/backend/types'
import { useActionsStore } from '../src/stores/actions'
import { useAiStore } from '../src/stores/ai'
import { useAnalysisStore } from '../src/stores/analysis'
import { draftOp, underHeadings, useNextScenesStore } from '../src/stores/nextScenes'
import { inOrder, stepFailed, useSceneJob } from '../src/stores/sceneJob'
import { useShiroStore } from '../src/stores/shiro'
import { useSkillsStore } from '../src/stores/skills'
import { useStartStore } from '../src/stores/start'
import { useWorkspaceStore } from '../src/stores/workspace'
import { bookWords, useDraftStop } from '../src/components/start/draftStop'

// The background work Next scenes and Fill the beats share (docs/start-with-ai, "Beats"): each
// scene of a list in turn, or a few at a time, with Pause, Resume and Stop.

const tick = () => new Promise((r) => setTimeout(r, 0))

describe('a scene job', () => {
  it('does each scene in order, one at a time', async () => {
    const seen: string[] = []
    const j = useSceneJob(async (id) => (seen.push(id), true))
    await j.start(['a', 'b', 'c'])
    expect(seen).toEqual(['a', 'b', 'c'])
    expect(j.job.value).toMatchObject({ done: 3, state: 'done', current: null })
  })

  it('takes scenes added while it runs, after the ones it has, once each', async () => {
    const seen: string[] = []
    const j = useSceneJob(async (id) => {
      seen.push(id)
      if (id === 'a') j.add(['b', 'c', 'd'])
      await tick()
      return true
    })
    await j.start(['a', 'b'])
    expect(seen).toEqual(['a', 'b', 'c', 'd'])
    expect(j.job.value).toMatchObject({ scenes: ['a', 'b', 'c', 'd'], done: 4, state: 'done' })
    // Done, it takes no more: the writer starts the rest again.
    j.add(['e'])
    expect(j.job.value?.scenes).toHaveLength(4)
  })

  it('runs several at once when asked, never more', async () => {
    let now = 0
    let most = 0
    const j = useSceneJob(
      async () => {
        most = Math.max(most, ++now)
        await tick()
        now--
        return true
      },
      { parallel: 3 },
    )
    await j.start(['a', 'b', 'c', 'd', 'e'])
    expect(most).toBe(3)
    expect(j.job.value?.done).toBe(5)
  })

  it('stops as failed when a step fails', async () => {
    const j = useSceneJob(async (id) => id !== 'b')
    await j.start(['a', 'b', 'c'])
    expect(j.job.value).toMatchObject({ done: 1, state: 'failed' })
  })

  it('pauses, then resumes with the scene that was in flight', async () => {
    const seen: string[] = []
    let release!: () => void
    const j = useSceneJob(async (id, signal) => {
      seen.push(id)
      if (id === 'b' && seen.filter((x) => x === 'b').length === 1)
        await new Promise<void>((r) => {
          release = r
          signal.addEventListener('abort', () => r())
        })
      return !signal.aborted
    })
    const run = j.start(['a', 'b', 'c'])
    await tick()
    j.pause()
    await run
    expect(j.job.value).toMatchObject({ done: 1, state: 'paused' })
    j.resume()
    await new Promise((r) => setTimeout(r, 5))
    release?.()
    expect(j.job.value).toMatchObject({ done: 3, state: 'done' })
    expect(seen).toEqual(['a', 'b', 'b', 'c'])
  })
})

describe('a scene job where a scene fails', () => {
  it('notes a scene that fails on its own, goes on, and takes it last when started again', async () => {
    const seen: string[] = []
    let tries = 0
    const j = useSceneJob(async (id) => {
      seen.push(id)
      return id === 'b' && ++tries === 1 ? { failed: 'too long' } : true
    })
    await j.start(['a', 'b', 'c'])
    expect(seen).toEqual(['a', 'b', 'c'])
    expect(j.job.value).toMatchObject({
      state: 'done',
      done: 2,
      failed: [{ scene: 'b', reason: 'too long' }],
    })
    // Started again on what is left with more: the scene that failed comes after the others.
    seen.length = 0
    await j.start(['b', 'd'])
    expect(seen).toEqual(['d', 'b'])
    expect(j.job.value).toMatchObject({ state: 'done', done: 2, failed: [] })
  })

  it('stops at once, and says why, on a failure every scene would meet', async () => {
    const seen: string[] = []
    const j = useSceneJob(async (id) => (seen.push(id), id === 'b' ? stepFailed('noModel') : true))
    await j.start(['a', 'b', 'c'])
    expect(seen).toEqual(['a', 'b'])
    expect(j.job.value).toMatchObject({ state: 'failed', done: 1, reason: 'noModel', failed: [] })
    // A refused key or no funds on the writer's own key are the same for every scene.
    expect(stepFailed('401 {"error":{"message":"invalid api key"}}')).toHaveProperty('stop')
    expect(stepFailed('429 rate limited')).toHaveProperty('failed')
    expect(stepFailed('prompt is too long')).toHaveProperty('failed')
  })

  it('stops when scenes fail one after another, whatever they say', async () => {
    const seen: string[] = []
    const j = useSceneJob(async (id) => (seen.push(id), { failed: 'refused' }))
    await j.start(['a', 'b', 'c', 'd', 'e'])
    expect(seen).toEqual(['a', 'b', 'c'])
    expect(j.job.value).toMatchObject({ state: 'failed', reason: 'refused' })
  })

  it('goes on after a pause in the order the book has then', async () => {
    const seen: string[] = []
    let order = ['a', 'b', 'c', 'd']
    const j = useSceneJob(
      async (id, signal) => {
        seen.push(id)
        if (id === 'a' && seen.length === 1) {
          j.pause()
          return !signal.aborted
        }
        return true
      },
      { order: (ids) => inOrder(ids, order) },
    )
    await j.start(['a', 'b', 'c', 'd'])
    expect(j.job.value?.state).toBe('paused')
    // The writer moves d before b during the pause.
    order = ['a', 'd', 'b', 'c']
    j.resume()
    await vi.waitFor(() => expect(j.job.value?.state).toBe('done'))
    expect(seen).toEqual(['a', 'a', 'd', 'b', 'c'])
    expect(j.job.value?.scenes).toEqual(['a', 'd', 'b', 'c'])
  })
})

describe('a scene job that a step never answers', () => {
  it('pauses at once, even when the step does not hear its signal', async () => {
    const j = useSceneJob(async (id) => (id === 'b' ? new Promise<boolean>(() => {}) : true))
    const run = j.start(['a', 'b', 'c'])
    await tick()
    expect(j.job.value).toMatchObject({ done: 1, state: 'running', current: 'b' })
    j.pause()
    await run
    expect(j.job.value).toMatchObject({ done: 1, state: 'paused', current: null })
  })
})

describe('the whole draft when the model stops answering', () => {
  it('asks a stalled scene once more, then goes on', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      let calls = 0
      const hangOnce = async () =>
        ++calls === 1
          ? new Promise<never>(() => {})
          : { kind: 'write', variants: [DRAFT], model: 'm' }
      await withBook({ run: hangOnce }, async ({ next, v, ch }) => {
        const s = await v.createScene(ch.id, 'Posture', undefined, SKELETON, {
          synopsis: 'How to sit.',
        })
        const done = next.writeBook()
        await vi.advanceTimersByTimeAsync(151_000)
        await done
        expect(calls).toBe(2)
        expect(next.book.job?.state).toBe('done')
        expect(next.stalled).toBe(false)
        expect(v.bodyOf(s.id)).toContain('Sit down.')
      })
    } finally {
      vi.useRealTimers()
    }
  })

  it('stops the draft and says why when a scene stalls twice', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      let calls = 0
      const hang = async () => (calls++, new Promise<never>(() => {}))
      await withBook({ run: hang }, async ({ next, v, ch }) => {
        await v.createScene(ch.id, 'Posture', undefined, SKELETON, { synopsis: 'How to sit.' })
        await v.createScene(ch.id, 'Breath', undefined, SKELETON, { synopsis: 'How to breathe.' })
        const done = next.writeBook()
        await vi.advanceTimersByTimeAsync(301_000)
        await done
        expect(calls).toBe(2)
        expect(next.book.job).toMatchObject({ state: 'failed', done: 0 })
        expect(next.stalled).toBe(true)
      })
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('the whole draft, paused or out of credits', () => {
  it('writes the passage on its way to its end, keeps it in the book, and goes on from the next', async () => {
    const calls: RunOpts[] = []
    let release!: () => void
    const run = async (o: RunOpts) => {
      calls.push(o)
      if (calls.length === 1) {
        o.onBeat?.(0)
        o.onText?.(0, 'She sat')
        await new Promise<void>((r) => (release = r))
        o.onText?.(0, 'She sat down.')
        // The next passage starts: the pause asked meanwhile stops the call here.
        o.onBeat?.(1)
        if (o.signal?.aborted) return null
        return { kind: 'write', variants: ['She sat down.\n\nNever reached.'], model: 'm' }
      }
      o.onBeat?.(o.fromBeat ?? 0)
      o.onText?.(0, 'She stood up.')
      return { kind: 'write', variants: ['She stood up.'], model: 'm' }
    }
    await withBook({ run }, async ({ next, v, ch }) => {
      const s = await v.createScene(ch.id, 'Posture', undefined, '', { synopsis: 'How to sit.' })
      const done = next.writeBook()
      await vi.waitFor(() => expect(release).toBeTruthy())
      next.pauseBook()
      // Not stopped yet: the passage is still on its way.
      expect(next.pausing).toBe(true)
      expect(next.book.job?.state).toBe('running')
      release()
      await done
      expect(next.book.job?.state).toBe('paused')
      expect(next.pausing).toBe(false)
      expect(v.bodyOf(s.id).trim()).toBe('She sat down.')
      expect(next.drafts[s.id]).toMatchObject({ inBook: true, nextBeat: 1 })
      // Stopped in the middle, the scene is still one the draft has to write.
      expect(next.toWrite()).toEqual([s.id])

      await next.resumeBook()
      await vi.waitFor(() => expect(next.book.job?.state).toBe('done'))
      expect(calls).toHaveLength(2)
      expect(calls[1]).toMatchObject({ fromBeat: 1, place: { before: 'She sat down.' } })
      expect(v.bodyOf(s.id).trim()).toBe('She sat down.\n\nShe stood up.')
      expect(next.drafts[s.id]?.text).toBe('She sat down.\n\nShe stood up.')
      expect(next.drafts[s.id]?.nextBeat).toBeUndefined()
    })
  })

  it('does not write a scene again when the pause comes with its last passage', async () => {
    let calls = 0
    let release!: () => void
    const run = async (o: RunOpts) => {
      calls++
      o.onBeat?.(0)
      o.onText?.(0, 'She sat')
      await new Promise<void>((r) => (release = r))
      return { kind: 'write', variants: ['She sat down.'], model: 'm' }
    }
    await withBook({ run }, async ({ next, v, ch }) => {
      const s = await v.createScene(ch.id, 'Posture', undefined, '', { synopsis: 'How to sit.' })
      const done = next.writeBook()
      await vi.waitFor(() => expect(release).toBeTruthy())
      next.pauseBook()
      release()
      await done
      expect(next.book.job?.state).toBe('paused')
      expect(v.bodyOf(s.id).trim()).toBe('She sat down.')
      // The writer changes it during the pause: Resume keeps their words.
      await v.saveScene(s.id, 'She sat down, slowly.\n')
      await next.resumeBook()
      await vi.waitFor(() => expect(next.book.job?.state).toBe('done'))
      expect(calls).toBe(1)
      expect(v.bodyOf(s.id).trim()).toBe('She sat down, slowly.')
    })
  })

  it('waits as a whole when Shiro Cloud stops it, and goes on by itself after', async () => {
    let calls = 0
    await withBook({}, async ({ next, v, ch }) => {
      const ai = useAiStore()
      Object.assign(useActionsStore(), {
        run: async (_a: unknown, o: RunOpts) => {
          if (++calls === 1) {
            // What the Write action does when Shiro Cloud says no: the way on waits.
            ai.waitFor({ what: 'action', label: 'Write', resume: o.again! })
            return null
          }
          return { kind: 'write', variants: ['She sat down.'], model: 'm' }
        },
      })
      const s = await v.createScene(ch.id, 'Posture', undefined, '', { synopsis: 'How to sit.' })
      await v.createScene(ch.id, 'Breath', undefined, '', { synopsis: 'How to breathe.' })
      await next.writeBook()
      expect(next.book.job).toMatchObject({ state: 'paused', done: 0 })
      expect(next.short).toBe(true)
      // The writer takes the way on: the draft goes on from the scene it stopped on.
      ai.resume()
      await vi.waitFor(() => expect(next.book.job?.state).toBe('done'))
      expect(next.short).toBe(false)
      expect(calls).toBe(3)
      expect(v.bodyOf(s.id).trim()).toBe('She sat down.')
    })
  })
})

describe('the whole draft past a scene that fails', () => {
  it('notes a scene the model refuses and drafts the ones after it', async () => {
    let refused = ''
    const run = async (o: RunOpts) => {
      if (o.place.scene === refused) {
        o.onError?.('400 {"error":{"message":"Output blocked by content filtering policy"}}')
        return null
      }
      return { kind: 'write', variants: ['Words.'], model: 'm' }
    }
    await withBook({ run }, async ({ next, v, ch }) => {
      const a = await v.createScene(ch.id, 'One', undefined, '', { synopsis: 'First.' })
      const b = await v.createScene(ch.id, 'Two', undefined, '', { synopsis: 'Second.' })
      const c = await v.createScene(ch.id, 'Three', undefined, '', { synopsis: 'Third.' })
      refused = b.id
      await next.writeBook()
      expect(next.book.job).toMatchObject({ state: 'done', done: 2 })
      expect(next.book.job?.failed.map((f) => f.scene)).toEqual([b.id])
      expect(v.bodyOf(a.id).trim()).toBe('Words.')
      expect(v.bodyOf(c.id).trim()).toBe('Words.')
      expect(next.toWrite()).toEqual([b.id])
    })
  })

  it('counts an answer with no words as a failure of that scene', async () => {
    const run = async (o: RunOpts) => ({
      kind: 'write',
      variants: [o.place.scene === empty ? '' : 'Words.'],
      model: 'm',
    })
    let empty = ''
    await withBook({ run }, async ({ next, v, ch }) => {
      empty = (await v.createScene(ch.id, 'One', undefined, '', { synopsis: 'First.' })).id
      const b = await v.createScene(ch.id, 'Two', undefined, '', { synopsis: 'Second.' })
      await next.writeBook()
      expect(next.book.job).toMatchObject({
        state: 'done',
        failed: [{ scene: empty, reason: 'empty' }],
      })
      expect(v.bodyOf(b.id).trim()).toBe('Words.')
    })
  })

  it('stops at once when there is no model', async () => {
    let calls = 0
    const run = async (o: RunOpts) => (calls++, o.onError?.('noModel'), null)
    await withBook({ run }, async ({ next, v, ch }) => {
      await v.createScene(ch.id, 'One', undefined, '', { synopsis: 'First.' })
      await v.createScene(ch.id, 'Two', undefined, '', { synopsis: 'Second.' })
      await next.writeBook()
      expect(next.book.job).toMatchObject({ state: 'failed', reason: 'noModel', done: 0 })
      expect(calls).toBe(1)
    })
  })

  it('leaves locked scenes out', async () => {
    await withBook({}, async ({ next, v, ch }) => {
      const a = await v.createScene(ch.id, 'One', undefined, '', { synopsis: 'First.' })
      const b = await v.createScene(ch.id, 'Two', undefined, '', { synopsis: 'Second.' })
      await useShiroStore().lock(a.id, true)
      expect(next.toWrite()).toEqual([b.id])
    })
  })

  it('leaves a scene the writer wrote during a pause as they wrote it', async () => {
    const asked: string[] = []
    let release: (() => void) | null = null
    const run = async (o: RunOpts) => {
      asked.push(o.place.scene ?? '')
      if (asked.length === 1) await new Promise<void>((r) => (release = r))
      return { kind: 'write', variants: ['Words.'], model: 'm' }
    }
    await withBook({ run }, async ({ next, v, ch }) => {
      const a = await v.createScene(ch.id, 'One', undefined, '', { synopsis: 'First.' })
      const b = await v.createScene(ch.id, 'Two', undefined, '', { synopsis: 'Second.' })
      const done = next.writeBook()
      await vi.waitFor(() => expect(release).toBeTruthy())
      next.book.pause()
      await done
      expect(next.book.job?.state).toBe('paused')
      await v.saveScene(b.id, 'Mine.\n')
      await next.resumeBook()
      await vi.waitFor(() => expect(next.book.job?.state).toBe('done'))
      expect(asked).toEqual([a.id, a.id])
      expect(v.bodyOf(b.id).trim()).toBe('Mine.')
    })
  })

  it('does not put back a draft already in its scene when everything is kept', async () => {
    await withBook(
      { run: async () => ({ kind: 'write', variants: ['Words.'], model: 'm' }) },
      async ({ next, v, ch }) => {
        const a = await v.createScene(ch.id, 'One', undefined, '', { synopsis: 'First.' })
        await next.writeBook()
        expect(v.bodyOf(a.id).trim()).toBe('Words.')
        // The writer empties it to write it themselves, then opens the draft in Write.
        await v.saveScene(a.id, '')
        expect(await next.keepAll('The first draft')).toEqual([])
        expect(v.bodyOf(a.id).trim()).toBe('')
      },
    )
  })
})

describe('Fill the beats past a scene that fails', () => {
  /** Plan beats as the action delivers it: `plan` says what each scene gets. */
  function planWith(
    plan: (scene: string, o: { onError?: (m: string) => void }) => string[] | null,
  ) {
    const asked: string[] = []
    const v = useWorkspaceStore().vault!
    Object.assign(useActionsStore(), {
      runAndDeliver: async (
        _a: unknown,
        o: { place: { scene: string }; onError?: (m: string) => void },
      ) => {
        asked.push(o.place.scene)
        const beats = plan(o.place.scene, o)
        if (!beats) return false
        if (beats.length) await v.updateMeta(o.place.scene, { beats })
        return true
      },
    })
    return asked
  }

  it('notes the scenes that fail or come back empty, plans the rest, and retries them last', async () => {
    await withBook({}, async ({ v, ch }) => {
      const start = useStartStore()
      const a = await v.createScene(ch.id, 'A', undefined, '', { synopsis: 'a' })
      const b = await v.createScene(ch.id, 'B', undefined, '', { synopsis: 'b' })
      const c = await v.createScene(ch.id, 'C', undefined, '', { synopsis: 'c' })
      const d = await v.createScene(ch.id, 'D', undefined, '', { synopsis: 'd' })
      let first = true
      const asked = planWith((id, o) => {
        if (first && id === a.id) return (o.onError?.('prompt is too long'), null)
        if (first && id === b.id) return []
        return ['Beat.']
      })
      await start.beatsJob.start(start.unplanned())
      expect(start.beatsJob.job).toMatchObject({
        state: 'done',
        done: 2,
        failed: [
          { scene: a.id, reason: 'prompt is too long' },
          { scene: b.id, reason: 'empty' },
        ],
      })
      expect(start.unplanned()).toEqual([a.id, b.id])
      first = false
      asked.length = 0
      await start.beatsJob.start(
        [a.id, b.id, c.id, d.id].filter((x) => start.unplanned().includes(x)),
      )
      expect(start.beatsJob.job).toMatchObject({ state: 'done', failed: [] })
      expect(start.unplanned()).toEqual([])
    })
  })

  it('stops on a failure every scene would meet, and says why', async () => {
    await withBook({}, async ({ v, ch }) => {
      const start = useStartStore()
      await v.createScene(ch.id, 'A', undefined, '', { synopsis: 'a' })
      await v.createScene(ch.id, 'B', undefined, '', { synopsis: 'b' })
      planWith((_, o) => (o.onError?.('locked'), null))
      await start.beatsJob.start(start.unplanned())
      expect(start.beatsJob.job).toMatchObject({ state: 'failed', reason: 'locked' })
    })
  })

  it('leaves a scene given beats during a pause, and locked scenes', async () => {
    await withBook({}, async ({ v, ch }) => {
      const start = useStartStore()
      const a = await v.createScene(ch.id, 'A', undefined, '', { synopsis: 'a' })
      const b = await v.createScene(ch.id, 'B', undefined, '', { synopsis: 'b' })
      const c = await v.createScene(ch.id, 'C', undefined, '', { synopsis: 'c' })
      await useShiroStore().lock(c.id, true)
      expect(start.unplanned()).toEqual([a.id, b.id])
      const asked = planWith(() => ['Beat.'])
      const job = start.beatsJob
      job.hold([a.id, b.id])
      // The writer plans B by hand while it waits.
      await v.updateMeta(b.id, { beats: ['Mine.'] })
      job.resume()
      await vi.waitFor(() => expect(job.job?.state).toBe('done'))
      expect(asked).toEqual([a.id])
      expect(v.node(b.id)?.meta.beats).toEqual(['Mine.'])
    })
  })

  it('plans one scene again with a stop, and says why it failed', async () => {
    await withBook({}, async ({ v, ch }) => {
      const start = useStartStore()
      const a = await v.createScene(ch.id, 'A', undefined, '', { synopsis: 'a' })
      let release: (() => void) | null = null
      Object.assign(useActionsStore(), {
        runAndDeliver: async (
          _a: unknown,
          o: { signal: AbortSignal; onError?: (m: string) => void },
        ) => {
          if (!release) {
            await new Promise<void>((r) => {
              release = r
              o.signal.addEventListener('abort', () => r())
            })
            return false
          }
          o.onError?.('529 overloaded')
          return false
        },
      })
      const first = start.planAgain(a.id, 'More fear')
      await vi.waitFor(() => expect(start.replanning).toEqual([a.id]))
      start.cancelPlanAgain(a.id)
      await first
      expect(start.replanning).toEqual([])
      // Cancelled is not failed.
      expect(start.replanFailed[a.id]).toBeUndefined()
      await start.planAgain(a.id)
      expect(start.replanFailed[a.id]).toBe('529 overloaded')
    })
  })
})

describe('Fill the beats out of credits', () => {
  it('waits as a whole, then plans what is left once the writer has taken the way on', async () => {
    await withBook({}, async ({ v, ch }) => {
      const ai = useAiStore()
      const start = useStartStore()
      const a = await v.createScene(ch.id, 'Posture', undefined, '', { synopsis: 'How to sit.' })
      const b = await v.createScene(ch.id, 'Breath', undefined, '', { synopsis: 'How to breathe.' })
      const planned: string[] = []
      let stops = 2
      Object.assign(useActionsStore(), {
        runAndDeliver: async (_a: unknown, o: { place: { scene: string }; again: () => void }) => {
          if (stops-- > 0) {
            // Each call in flight leaves its way on, as the action does when Shiro Cloud says no.
            ai.waitFor({ what: 'action', label: 'Plan beats', resume: o.again })
            return false
          }
          planned.push(o.place.scene)
          return true
        },
      })
      await start.beatsJob.start([a.id, b.id])
      expect(start.beatsJob.job).toMatchObject({ state: 'paused', done: 0 })
      expect(start.beatsShort).toBe(true)
      ai.resume()
      await vi.waitFor(() => expect(start.beatsJob.job?.state).toBe('done'))
      expect(start.beatsShort).toBe(false)
      // Each scene once, inside the run.
      expect(planned.sort()).toEqual([a.id, b.id].sort())
    })
  })
})

/**
 * A model that answers each of the engine's calls by its name, and counts them. `wait` holds a
 * call back (by its name and how many of that name were asked, from one) until it resolves, or
 * until the call is stopped.
 */
function engineModel(
  fail: Record<string, number> = {},
  wait: (name: string, n: number) => Promise<void> | undefined = () => undefined,
) {
  const asked: string[] = []
  const answers: Record<string, unknown> = {
    story_ledger: {
      happened: 'It happened.',
      people: [],
      opened: [],
      closed: [],
      facts: [],
      phrases: [],
    },
    scene_brief: {
      going_in: 'In.',
      goal: 'Goal.',
      turn: 'Turn.',
      last_image: 'Out.',
      threads: [],
      avoid: '',
    },
    payoffs: { payoffs: [] },
    voices: { voices: [] },
    continuity: { findings: [] },
  }
  const adapter = {
    async *stream(req: { schema?: { name: string } }, signal?: AbortSignal) {
      const name = req.schema?.name ?? 'other'
      asked.push(name)
      const held = wait(name, asked.filter((x) => x === name).length)
      if (held)
        await Promise.race([
          held,
          new Promise<void>((_, no) =>
            signal?.addEventListener('abort', () => no(new Error('aborted')), { once: true }),
          ),
        ])
      if ((fail[name] ?? 0) > 0) {
        fail[name]!--
        throw new Error('down')
      }
      yield { type: 'text', text: JSON.stringify(answers[name] ?? {}) }
      yield { type: 'usage', usage: { inputTokens: 1, outputTokens: 1 } }
      yield { type: 'stop', reason: 'end' }
    },
  }
  const profile = HOSTED_MODELS.find((m) => m.id === 'claude-sonnet-5-5')!.profile
  const handle = { adapter, id: 'm', name: 'Test model', profile } as unknown as ModelHandle
  vi.spyOn(useAiStore(), 'handle').mockResolvedValue(handle)
  return asked
}
const count = (asked: string[], name: string) => asked.filter((x) => x === name).length

describe('the first draft engine off the clean path', () => {
  it('catches up on the written scenes nearest the one it drafts, and leaves the older ones for good', async () => {
    await withBook(
      { run: async () => ({ kind: 'write', variants: ['Words.'], model: 'm' }) },
      async ({ next, v, ch }) => {
        const asked = engineModel()
        const written: string[] = []
        for (let i = 0; i < 9; i++)
          written.push((await v.createScene(ch.id, `Written ${i}`, undefined, `Scene ${i}.\n`)).id)
        await v.createScene(ch.id, 'Next one', undefined, '', { synopsis: 'What comes next.' })
        await v.createScene(ch.id, 'And after', undefined, '', { synopsis: 'And then.' })
        await next.writeBook()
        await vi.waitFor(() => expect(next.book.job?.state).toBe('done'))
        // Six read before the first scene drafted, the three before them left; then each scene
        // drafted is noted once. Before, the second scene drafted read three more, backwards.
        expect(next.ledger.skipped).toEqual(written.slice(0, 3))
        expect(Object.keys(next.ledger.scenes)).toEqual(expect.arrayContaining(written.slice(3)))
        expect(written.slice(0, 3).some((id) => next.ledger.scenes[id])).toBe(false)
        expect(count(asked, 'story_ledger')).toBe(6 + 2)
      },
    )
  })

  it('asks again for a plan and for voices that did not come, with the next scene', async () => {
    await withBook(
      { run: async () => ({ kind: 'write', variants: ['Words.'], model: 'm' }) },
      async ({ next, v, ch }) => {
        const asked = engineModel({ payoffs: 1 })
        await v.createScene(ch.id, 'One', undefined, '', { synopsis: 'First.', beats: ['A', 'B'] })
        await v.createScene(ch.id, 'Two', undefined, '', { synopsis: 'Second.', beats: ['C', 'D'] })
        await v.createScene(ch.id, 'Three', undefined, '', {
          synopsis: 'Third.',
          beats: ['E', 'F'],
        })
        await v.createScene(ch.id, 'Four', undefined, '', {
          synopsis: 'Fourth.',
          beats: ['G', 'H'],
        })
        await next.writeBook()
        await vi.waitFor(() => expect(next.book.job?.state).toBe('done'))
        // The first try failed and was not kept as an empty plan: the second scene asked again.
        expect(count(asked, 'payoffs')).toBe(2)
        expect(next.ledger.payoffs).toEqual([])
        expect(next.ledger.tried).toEqual({ payoffs: 1 })
      },
    )
  })

  it('takes a chapter’s last scene from the run, not from the book', async () => {
    await withBook(
      { run: async () => ({ kind: 'write', variants: ['Words.'], model: 'm' }) },
      async ({ next, v, ch }) => {
        const asked = engineModel()
        await v.createScene(ch.id, 'One', undefined, '', { synopsis: 'First.' })
        // The chapter's last scene is the writer's own already: the run never reaches it.
        await v.createScene(ch.id, 'Mine', undefined, 'Written.\n')
        const two = await v.createFolder(v.manuscript.id, 'Two')
        const later = await v.createScene(two.id, 'Later', undefined, '', { synopsis: 'Then.' })
        await next.writeBook()
        // The first chapter ended with the run's scene in it: its check, then the taste check.
        expect(count(asked, 'continuity')).toBe(1)
        expect(next.ledger.taste).toBe('asked')
        expect(next.book.job?.state).toBe('paused')
        expect(v.bodyOf(later.id).trim()).toBe('')
      },
    )
  })

  it('goes on from the taste check after the app closed there', async () => {
    await withBook(
      { run: async () => ({ kind: 'write', variants: ['Words.'], model: 'm' }) },
      async ({ next, v, ch }) => {
        engineModel()
        await v.createScene(ch.id, 'One', undefined, '', { synopsis: 'First.' })
        const two = await v.createFolder(v.manuscript.id, 'Two')
        const later = await v.createScene(two.id, 'Later', undefined, '', { synopsis: 'Then.' })
        const project = JSON.parse(await v.fs.read('.shiro/project.json'))
        await v.fs.write(
          '.shiro/project.json',
          JSON.stringify({ ...project, setting_up: { by: 'ai', step: 'draft' } }),
        )
        await next.writeBook()
        expect(next.ledger.taste).toBe('asked')
        // The app closes and the book opens again: the paused job was in memory only.
        const workspace = useWorkspaceStore()
        workspace.close()
        await vi.waitFor(() => expect(next.book.job).toBeNull())
        expect(await workspace.open('P')).toBe(true)
        await vi.waitFor(() => expect(next.book.job?.state).toBe('paused'))
        expect(next.book.job?.scenes).toEqual([later.id])
        // Continue on the stop's card.
        await next.tasteDone('', 'Voice')
        await vi.waitFor(() => expect(next.book.job?.state).toBe('done'))
        expect(useWorkspaceStore().vault!.bodyOf(later.id).trim()).toBe('Words.')
      },
    )
  })
})

describe('the taste answer', () => {
  it('stays with its book when another book is opened while it is turned into rules', async () => {
    let release!: () => void
    const held = new Promise<void>((r) => (release = r))
    const written: string[] = []
    const run = async (o: RunOpts) => {
      written.push(o.place.scene ?? '')
      return { kind: 'write', variants: ['Words.'], model: 'm' }
    }
    await withBook({ run, books: ['Q'] }, async ({ next, v, ch }) => {
      const asked = engineModel({}, (name) => (name === 'taste' ? held : undefined))
      await v.createScene(ch.id, 'One', undefined, '', { synopsis: 'First.' })
      const two = await v.createFolder(v.manuscript.id, 'Two')
      await v.createScene(two.id, 'Later', undefined, '', { synopsis: 'Then.' })
      await next.writeBook()
      expect(next.ledger.taste).toBe('asked')
      // Go on with these: the note goes to the model, and the writer opens another book meanwhile.
      const answer = next.tasteDone('More dialogue.', 'Voice')
      await vi.waitFor(() => expect(count(asked, 'taste')).toBe(1))
      const workspace = useWorkspaceStore()
      workspace.close()
      expect(await workspace.open('Q')).toBe(true)
      const q = workspace.vault!
      const qch = await q.createFolder(q.manuscript.id, 'Q one')
      const a = await q.createScene(qch.id, 'Q first', undefined, '', { synopsis: 'Q first.' })
      const b = await q.createScene(qch.id, 'Q second', undefined, '', { synopsis: 'Q second.' })
      const before = written.length
      release()
      // Its call was cancelled with the book it was for.
      expect(await answer).toEqual([])
      expect(next.tasting).toBe(false)
      // Nothing of it reached the other book: no voice, no taste check, no draft.
      expect(useSkillsStore().all.some((s) => s.where === 'project')).toBe(false)
      expect(next.ledger.taste).toBeUndefined()
      expect(await q.fs.exists(LEDGER_FILE)).toBe(false)
      await new Promise((r) => setTimeout(r, 20))
      expect(next.book.job).toBeNull()
      expect(written.length).toBe(before)
      expect(q.bodyOf(a.id).trim()).toBe('')
      expect(q.bodyOf(b.id).trim()).toBe('')
      // Its own book still asks.
      workspace.close()
      expect(await workspace.open('P')).toBe(true)
      await vi.waitFor(() => expect(next.ledger.taste).toBe('asked'))
    })
  })
})

describe('the calls around each scene', () => {
  const words = async () => ({ kind: 'write', variants: ['Words.'], model: 'm' })
  /** A promise and the function that settles it. */
  const gate = () => {
    let open!: () => void
    const p = new Promise<void>((r) => (open = r))
    return { p, open }
  }

  it('keeps a comment held while the plan or a note was on its way', async () => {
    const plan = gate()
    const note = gate()
    const second = gate()
    let writes = 0
    const run = async () => {
      if (++writes === 2) await second.p
      return words()
    }
    await withBook({ run }, async ({ next, v, ch }) => {
      engineModel({}, (name, n) =>
        name === 'payoffs' && n === 1
          ? plan.p
          : name === 'story_ledger' && n === 1
            ? note.p
            : undefined,
      )
      const one = await v.createScene(ch.id, 'One', undefined, '', { synopsis: 'First.' })
      await v.createScene(ch.id, 'Two', undefined, '', { synopsis: 'Second.' })
      await v.createScene(ch.id, 'Three', undefined, '', { synopsis: 'Third.' })
      const done = next.writeBook()
      await vi.waitFor(() => expect(next.live?.phase).toBeTruthy())
      await new Promise((r) => setTimeout(r, 20))
      expect(await next.hold('c1')).toBe(true)
      plan.open()
      await vi.waitFor(() => expect(next.ledger.payoffs).toEqual([]))
      expect(next.ledger.held).toEqual(['c1'])
      expect(await next.hold('c2')).toBe(true)
      note.open()
      await vi.waitFor(() => expect(writes).toBe(2))
      expect(next.ledger.scenes[one.id]).toBe('It happened.')
      expect(next.ledger.held).toEqual(['c1', 'c2'])
      expect(JSON.parse(await v.fs.read(LEDGER_FILE)).held).toEqual(['c1', 'c2'])
      second.open()
      await done
      expect(next.book.job?.state).toBe('done')
    })
  })

  it('reads again a scene the writer changed during a pause, and keeps each catch-up note as it comes', async () => {
    const stuck = gate()
    await withBook({ run: words }, async ({ next, v, ch }) => {
      const asked = engineModel({}, (name, n) =>
        name === 'story_ledger' && n === 2 ? stuck.p : undefined,
      )
      const w0 = await v.createScene(ch.id, 'Zero', undefined, 'Scene zero.\n')
      const w1 = await v.createScene(ch.id, 'One', undefined, 'Scene one.\n')
      await v.createScene(ch.id, 'Next', undefined, '', { synopsis: 'Then.' })
      const done = next.writeBook()
      await vi.waitFor(() => expect(count(asked, 'story_ledger')).toBe(2))
      next.pauseBook()
      await done
      expect(next.book.job?.state).toBe('paused')
      // The first note was paid for: the pause in the middle of the catch-up kept it.
      expect(notedFrom(next.ledger, w0.id, 'Scene zero.')).toBe(true)
      expect(JSON.parse(await v.fs.read(LEDGER_FILE)).scenes[w0.id]).toBe('It happened.')
      expect(next.ledger.scenes[w1.id]).toBeUndefined()
      // The writer changes it during the pause: its note is of other words now.
      await v.saveScene(w0.id, 'Scene zero, changed.\n')
      await next.resumeBook()
      await vi.waitFor(() => expect(next.book.job?.state).toBe('done'))
      expect(notedFrom(next.ledger, w0.id, 'Scene zero, changed.')).toBe(true)
      expect(notedFrom(next.ledger, w1.id, 'Scene one.')).toBe(true)
      // Zero twice, One twice (the first stopped), the scene drafted once.
      expect(count(asked, 'story_ledger')).toBe(5)
    })
  })

  it('asks for the plan, the voices and the brief together', async () => {
    const plan = gate()
    await withBook({ run: words }, async ({ next, v, ch }) => {
      const asked = engineModel({}, (name) => (name === 'payoffs' ? plan.p : undefined))
      await v.createScene(ch.id, 'One', undefined, '', { synopsis: 'First.' })
      await v.createScene(ch.id, 'Two', undefined, '', { synopsis: 'Second.' })
      await v.createScene(ch.id, 'Three', undefined, '', { synopsis: 'Third.' })
      const done = next.writeBook()
      // The brief does not wait for the plan.
      await vi.waitFor(() => expect(count(asked, 'scene_brief')).toBe(1))
      expect(next.ledger.payoffs).toBeUndefined()
      plan.open()
      await done
      expect(next.book.job?.state).toBe('done')
      expect(next.ledger.payoffs).toEqual([])
      expect(count(asked, 'payoffs')).toBe(1)
    })
  })

  it('checks a chapter beside the next one, ends the run only once the check is in, and stops it on a pause', async () => {
    const check = gate()
    const second = gate()
    let writes = 0
    const run = async () => {
      if (++writes === 2) await second.p
      return words()
    }
    await withBook({ run }, async ({ next, v, ch }) => {
      const asked = engineModel({}, (name, n) =>
        name === 'continuity' && n === 1 ? check.p : undefined,
      )
      next.ledger = { ...emptyLedger(), taste: 'done' }
      await v.createScene(ch.id, 'One', undefined, '', { synopsis: 'First.' })
      const two = await v.createFolder(v.manuscript.id, 'Two')
      const later = await v.createScene(two.id, 'Later', undefined, '', { synopsis: 'Then.' })
      const done = next.writeBook()
      // The next chapter is written while the first one's check is on its way.
      await vi.waitFor(() => expect(writes).toBe(2))
      expect(count(asked, 'continuity')).toBe(1)
      // Paused there: the check stops with the draft, and is asked again when it goes on.
      next.pauseBook()
      await done
      expect(next.book.job?.state).toBe('paused')
      second.open()
      await next.resumeBook()
      await vi.waitFor(() => expect(count(asked, 'continuity')).toBe(3))
      await vi.waitFor(() => expect(next.book.job?.state).toBe('done'))
      expect(v.bodyOf(later.id).trim()).toBe('Words.')
    })
  })

  it('waits for a chapter check beside the draft before the run ends', async () => {
    const check = gate()
    await withBook({ run: words }, async ({ next, v, ch }) => {
      const asked = engineModel({}, (name, n) =>
        name === 'continuity' && n === 1 ? check.p : undefined,
      )
      next.ledger = { ...emptyLedger(), taste: 'done' }
      await v.createScene(ch.id, 'One', undefined, '', { synopsis: 'First.' })
      const two = await v.createFolder(v.manuscript.id, 'Two')
      const later = await v.createScene(two.id, 'Later', undefined, '', { synopsis: 'Then.' })
      const done = next.writeBook()
      await vi.waitFor(() => expect(v.bodyOf(later.id).trim()).toBe('Words.'))
      await vi.waitFor(() => expect(count(asked, 'continuity')).toBe(2))
      await new Promise((r) => setTimeout(r, 20))
      expect(next.book.job?.state).toBe('running')
      check.open()
      await done
      expect(next.book.job?.state).toBe('done')
    })
  })

  it('stops asking a notes model that keeps failing, says so once, and drafts on without it', async () => {
    await withBook({ run: words }, async ({ next, v, ch }) => {
      const asked = engineModel({ story_ledger: 99, scene_brief: 99, payoffs: 99, voices: 99 })
      const ids: string[] = []
      for (const t of ['One', 'Two', 'Three', 'Four'])
        ids.push((await v.createScene(ch.id, t, undefined, '', { synopsis: `${t}.` })).id)
      await next.writeBook()
      expect(next.book.job?.state).toBe('done')
      for (const id of ids) expect(v.bodyOf(id).trim()).toBe('Words.')
      // Three failures one after another, then no more: before, every scene asked its brief,
      // its note and the plan again. The plan and the brief, asked together, count as one.
      expect(asked.filter((x) => x !== 'continuity')).toEqual([
        'payoffs',
        'scene_brief',
        'story_ledger',
        'story_ledger',
      ])
      expect(next.notesOff).toBe('down')
      // A new run asks again.
      await v.createScene(ch.id, 'Five', undefined, '', { synopsis: 'Five.' })
      await next.writeBook()
      expect(next.notesOff).toBe('down')
      expect(asked.filter((x) => x !== 'continuity').length).toBeGreaterThan(4)
    })
  })

  it('counts the plan, the voices and the brief asked together as one failure', async () => {
    await withBook({ run: words }, async ({ next, v, ch }) => {
      // One blip of the notes model across the three calls asked together.
      const asked = engineModel({ payoffs: 1, voices: 1, scene_brief: 1 })
      for (const t of ['One', 'Two', 'Three'])
        await v.createScene(ch.id, t, undefined, '', { synopsis: `${t}.`, pov: 'Mara' })
      await next.writeBook()
      expect(next.book.job?.state).toBe('done')
      expect(next.notesOff).toBeNull()
      expect(count(asked, 'voices')).toBe(2)
      expect(count(asked, 'scene_brief')).toBe(3)
      expect(count(asked, 'story_ledger')).toBe(3)
    })
  })
})

describe('the story ledger on disk', () => {
  it('is kept with the writer’s own files, and read from where it was shared in a book from before', async () => {
    await withBook({}, async ({ next, v }) => {
      expect(isPrivatePath(LEDGER_FILE)).toBe(true)
      expect(isPrivatePath(SHARED_LEDGER_FILE)).toBe(false)
      await v.fs.write(
        SHARED_LEDGER_FILE,
        JSON.stringify({ ...emptyLedger(), scenes: { x: 'Old.' }, held: ['c'] }),
      )
      const workspace = useWorkspaceStore()
      workspace.close()
      expect(await workspace.open('P')).toBe(true)
      await vi.waitFor(() => expect(next.ledger.scenes.x).toBe('Old.'))
      await next.dropNote('none')
      const fs = workspace.vault!.fs
      expect(JSON.parse(await fs.read(LEDGER_FILE))).toMatchObject({
        scenes: { x: 'Old.' },
        held: ['c'],
      })
      // Once kept in its own place, that is the one read.
      await fs.write(SHARED_LEDGER_FILE, JSON.stringify({ ...emptyLedger(), scenes: { y: 'No.' } }))
      workspace.close()
      expect(await workspace.open('P')).toBe(true)
      await vi.waitFor(() => expect(next.ledger.scenes.x).toBe('Old.'))
      expect(next.ledger.scenes.y).toBeUndefined()
    })
  })

  it('in a shared book, keeps the scenes proposed to the team, drafts each once, and forgets one turned down', async () => {
    await withBook({ members: 2 }, async ({ next, v, ch }) => {
      const asked = engineModel()
      const s = await v.createScene(ch.id, 'Posture', undefined, SKELETON, {
        synopsis: 'How to sit.',
      })
      await next.writeBook()
      const id = next.ledger.proposed?.[s.id]
      expect(id).toBeTruthy()
      expect(next.ledger.scenes[s.id]).toBe('It happened.')
      // Still empty in the book, it is not drafted again while the team has it.
      expect(next.toWrite()).toEqual([])
      await next.writeBook()
      expect(await v.fs.list('.shiro/proposals')).toHaveLength(1)
      expect(count(asked, 'story_ledger')).toBe(1)
      // Kept across a reopening, in a book with no drafts of its own.
      const workspace = useWorkspaceStore()
      workspace.close()
      expect(await workspace.open('P')).toBe(true)
      await vi.waitFor(() => expect(next.ledger.proposed?.[s.id]).toBe(id))
      // The team turns it down: it never happened, and it can be drafted again.
      await rejectProposal(useShiroStore().book()!, id!)
      next.choose(null, { guide: '', model: null })
      await vi.waitFor(() => expect(next.ledger.proposed).toBeUndefined())
      expect(next.ledger.scenes[s.id]).toBeUndefined()
      await vi.waitFor(() => expect(next.choosing?.scenes.map((x) => x.id)).toEqual([s.id]))
    })
  })
})

describe('the whole draft in a shared book', () => {
  /** About `n` words, with a mark of its own. */
  const words = (mark: string, n: number) =>
    `${mark}. ${Array.from({ length: n - 1 }, (_, i) => (i % 9 === 8 ? 'waves.' : 'grey')).join(' ')}`

  it('counts the scenes proposed to the team toward the word goal, and reads the one before', async () => {
    const calls: RunOpts[] = []
    const run = async (o: RunOpts) => {
      calls.push(o)
      return { kind: 'write', variants: [words(`Scene${calls.length}`, 1000)], model: 'm' }
    }
    await withBook({ members: 2, run }, async ({ next, v, ch }) => {
      engineModel()
      await v.saveProject({ goals: { target: 8000 } })
      for (let i = 0; i < 8; i++)
        await v.createScene(ch.id, `S${i}`, undefined, '', { synopsis: `Scene ${i}.` })
      await next.writeBook()
      expect(next.book.job?.state).toBe('done')
      expect(Object.keys(next.ledger.proposed ?? {})).toHaveLength(8)
      // Each scene came to its share: the next were asked the same, not the whole target again.
      expect(calls.map((c) => c.words)).toEqual(Array(8).fill(1000))
      // The scene before is read from its proposal.
      expect(calls[1]!.draft?.context).toContain('Scene1.')
    })
  })

  it('does not draft and propose a scene again when a pause comes while Shiro notes it', async () => {
    let writes = 0
    const run = async () => ({
      kind: 'write',
      variants: [`Draft ${++writes}.`],
      model: 'm',
    })
    let release!: () => void
    const note = new Promise<void>((r) => (release = r))
    await withBook({ members: 2, run }, async ({ next, v, ch }) => {
      const asked = engineModel({}, (name, n) =>
        name === 'story_ledger' && n === 1 ? note : undefined,
      )
      const s = await v.createScene(ch.id, 'Posture', undefined, '', { synopsis: 'How to sit.' })
      await v.createScene(ch.id, 'Breath', undefined, '', { synopsis: 'How to breathe.' })
      const done = next.writeBook()
      await vi.waitFor(() => expect(count(asked, 'story_ledger')).toBe(1))
      expect(next.ledger.proposed?.[s.id]).toBeTruthy()
      next.pauseBook()
      await done
      expect(next.book.job?.state).toBe('paused')
      release()
      await next.resumeBook()
      await vi.waitFor(() => expect(next.book.job?.state).toBe('done'))
      // The scene was noted on Resume, not drafted and proposed again.
      expect(writes).toBe(2)
      expect(await v.fs.list('.shiro/proposals')).toHaveLength(2)
      expect(notedFrom(next.ledger, s.id, 'Draft 1.')).toBe(true)
    })
  })
})

describe('the whole draft and its length', () => {
  /** About `n` words, with a mark of its own. */
  const prose = (mark: string, n: number) =>
    `${mark}. ${Array.from({ length: n - 1 }, (_, i) => (i % 9 === 8 ? 'waves.' : 'grey')).join(' ')}`

  it('writes a scene again at the length it has, not the book’s shortfall', async () => {
    const asks: (number | undefined)[] = []
    const run = async (o: RunOpts) => {
      asks.push(o.words)
      return { kind: 'write', variants: [prose(`Scene${asks.length}`, 850)], model: 'm' }
    }
    await withBook({ run }, async ({ next, v, ch }) => {
      await v.saveProject({ goals: { target: 8000 } })
      const ids: string[] = []
      for (let i = 0; i < 8; i++)
        ids.push((await v.createScene(ch.id, `S${i}`, undefined, '', { synopsis: `${i}.` })).id)
      await next.writeBook()
      expect(next.book.job?.state).toBe('done')
      // The book came 1,200 words short; the scene written again keeps its 850.
      await next.fix(ids[3]!, 'The boat is red, not blue.')
      expect(asks.at(-1)).toBe(850)
    })
  })

  it('asks what each scene needs of a model that writes short, and tells the chapter the same', async () => {
    const calls: RunOpts[] = []
    const run = async (o: RunOpts) => {
      calls.push(o)
      return { kind: 'write', variants: [prose(`Scene${calls.length}`, 500)], model: 'm' }
    }
    await withBook({ run }, async ({ next, v, ch }) => {
      engineModel()
      await v.saveProject({ goals: { target: 4000 } })
      for (let i = 0; i < 4; i++)
        await v.createScene(ch.id, `S${i}`, undefined, '', { synopsis: `${i}.` })
      await next.writeBook()
      expect(next.book.job?.state).toBe('done')
      // Asked 1,000, it wrote half: the next are asked twice as much, within the 1.5x limit.
      expect(calls.map((c) => c.words)).toEqual([1000, 1500, 1500, 1500])
      expect(calls[0]!.draft?.context).toContain('Its chapter runs about 4,000 words in all')
      // The chapter as the scene's own ask was worked out: the first scene's 500, then 1,500 each.
      expect(calls[1]!.draft?.context).toContain('Its chapter runs about 5,000 words in all')
    })
  })

  it('asks the scenes it writes for what the ones before left short of the goal', async () => {
    const asks: (number | undefined)[] = []
    // A model that writes what it is asked: the pace is not what moves the ask.
    const run = async (o: RunOpts) => {
      asks.push(o.words)
      return {
        kind: 'write',
        variants: [prose(`Scene${asks.length}`, o.words ?? 1000)],
        model: 'm',
      }
    }
    await withBook({ run }, async ({ next, v, ch }) => {
      engineModel()
      await v.saveProject({ goals: { target: 8000 } })
      // Two scenes the writer wrote already, 500 words each where 1,000 were the share.
      for (let i = 0; i < 2; i++)
        await v.createScene(ch.id, `Mine${i}`, undefined, prose(`Mine${i}`, 500), {
          synopsis: `${i}.`,
        })
      for (let i = 0; i < 6; i++)
        await v.createScene(ch.id, `S${i}`, undefined, '', { synopsis: `${i}.` })
      await next.writeBook()
      expect(next.book.job?.state).toBe('done')
      // The 7,000 left shared by the six: about 1,170 each, never the plain 1,000.
      expect(asks).toHaveLength(6)
      for (const a of asks) expect(a).toBeGreaterThanOrEqual(1150)
      for (const a of asks) expect(a).toBeLessThanOrEqual(1200)
    })
  })

  it('asks each scene the same in a shared book as alone when the scenes come back short', async () => {
    /** What Write was asked, scene by scene, the first two coming back at half. */
    const asked = async (members?: number) => {
      const asks: (number | undefined)[] = []
      const run = async (o: RunOpts) => {
        asks.push(o.words)
        const n = asks.length <= 2 ? Math.round((o.words ?? 1000) / 2) : (o.words ?? 1000)
        return { kind: 'write', variants: [prose(`Scene${asks.length}`, n)], model: 'm' }
      }
      await withBook({ ...(members ? { members } : {}), run }, async ({ next, v, ch }) => {
        engineModel()
        await v.saveProject({ goals: { target: 8000 } })
        for (let i = 0; i < 8; i++)
          await v.createScene(ch.id, `S${i}`, undefined, '', { synopsis: `Scene ${i}.` })
        await next.writeBook()
        expect(next.book.job?.state).toBe('done')
        // Shared, each scene went to the team as a proposal, its words kept with it.
        if (members) expect(Object.keys(next.ledger.proposed ?? {})).toHaveLength(8)
      })
      return asks
    }
    const alone = await asked()
    expect(alone).toHaveLength(8)
    // The words a proposed scene holds count as a scene in the book does: not as nothing.
    expect(await asked(2)).toEqual(alone)
  })
})

describe('the whole draft on the writer’s own models', () => {
  const local = () =>
    vi.spyOn(useActionsStore(), 'modelRef').mockReturnValue({
      route: 'local',
      provider: 'ollama',
      modelId: 'small',
    })

  it('waits for a beat’s first word on this computer as long as for the engine’s calls', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      let calls = 0
      // The first word comes after 200 seconds, the prompt read; then the rest of the beat.
      const slow = async (o: RunOpts) => {
        calls++
        o.onBeat?.(0)
        await new Promise((r) => setTimeout(r, 200_000))
        o.onText?.(0, 'Sit down.')
        return { kind: 'write', variants: ['Sit down.'], model: 'm' }
      }
      await withBook({ run: slow }, async ({ next, v, ch }) => {
        local()
        const s = await v.createScene(ch.id, 'Posture', undefined, '', { synopsis: 'How.' })
        const done = next.writeBook()
        await vi.advanceTimersByTimeAsync(201_000)
        await done
        expect(calls).toBe(1)
        expect(next.stalled).toBe(false)
        expect(v.bodyOf(s.id).trim()).toBe('Sit down.')
      })
    } finally {
      vi.useRealTimers()
    }
  })

  it('still takes a local model silent after its first word for stalled', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      let calls = 0
      const hang = async (o: RunOpts) => {
        calls++
        o.onBeat?.(0)
        o.onText?.(0, 'Sit')
        return new Promise<never>(() => {})
      }
      await withBook({ run: hang }, async ({ next, v, ch }) => {
        local()
        await v.createScene(ch.id, 'Posture', undefined, '', { synopsis: 'How.' })
        const done = next.writeBook()
        await vi.advanceTimersByTimeAsync(301_000)
        await done
        expect(calls).toBe(2)
        expect(next.stalled).toBe(true)
      })
    } finally {
      vi.useRealTimers()
    }
  })

  it('cuts the ledger to the room of the model the scenes are written on', async () => {
    const calls: RunOpts[] = []
    const run = async (o: RunOpts) => {
      calls.push(o)
      return { kind: 'write', variants: ['Words.'], model: 'm' }
    }
    await withBook({ run }, async ({ next, v, ch }) => {
      // The notes on a model of 200,000 tokens, Write on a small one of 8,000.
      engineModel()
      local()
      const facts = Array.from(
        { length: 1000 },
        (_, i) => `Fact ${i}: the lighthouse keeper keeps the brass key in the blue tin.`,
      )
      next.ledger = { ...emptyLedger(), taste: 'done', facts }
      await v.createScene(ch.id, 'Posture', undefined, '', { synopsis: 'How.' })
      await next.writeBook()
      const system = calls[0]!.draft!.system.map((x) => x.text).join('\n')
      expect(system).toContain('Fact ')
      // An eighth of the small model's room, about 1,200 tokens, not 12,000.
      expect(system.length).toBeLessThan(12_000)
    })
  })
})

describe('the whole draft in History', () => {
  it('is one entry, joined after the taste check and a restart, and forgets what History takes back', async () => {
    await withBook(
      { run: async () => ({ kind: 'write', variants: ['Words.'], model: 'm' }) },
      async ({ next, v, ch }) => {
        engine()
        const one = await v.createScene(ch.id, 'One', undefined, '', { synopsis: 'First.' })
        const two = await v.createFolder(v.manuscript.id, 'Two')
        const later = await v.createScene(two.id, 'Later', undefined, '', { synopsis: 'Then.' })
        const project = JSON.parse(await v.fs.read('.shiro/project.json'))
        await v.fs.write(
          '.shiro/project.json',
          JSON.stringify({ ...project, setting_up: { by: 'ai', step: 'draft' } }),
        )
        await next.writeBook('The first draft')
        expect(next.ledger.taste).toBe('asked')
        // The app closes at the taste check and opens again: the draft goes on from there.
        const workspace = useWorkspaceStore()
        workspace.close()
        await vi.waitFor(() => expect(next.book.job).toBeNull())
        expect(await workspace.open('P')).toBe(true)
        await vi.waitFor(() => expect(next.book.job?.state).toBe('paused'))
        await next.tasteDone('', 'Voice')
        await vi.waitFor(() => expect(next.book.job?.state).toBe('done'))
        const w = useWorkspaceStore().vault!
        const shiro = (await w.history.list({ fresh: true })).filter((e) => e.source === 'shiro')
        expect(shiro).toHaveLength(1)
        expect(shiro[0]!.label).toBe('The first draft')
        expect(new Set(shiro[0]!.ops.map((o) => o.node))).toEqual(new Set([one.id, later.id]))
        expect(Object.keys(next.ledger.scenes)).toEqual(expect.arrayContaining([one.id, later.id]))
        // Taken back whole: the scenes are empty again, and the ledger forgets what it noted.
        await undoHistory(w, shiro[0]!.id)
        useWorkspaceStore().touch()
        await vi.waitFor(() => expect(next.ledger.scenes[later.id]).toBeUndefined())
        expect(next.ledger.scenes[one.id]).toBeUndefined()
        expect(next.toWrite()).toEqual([one.id, later.id])
      },
    )
  })
})

describe('the whole draft while the engine’s calls are out', () => {
  it('does not take a slow brief for a stalled model', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      await withBook(
        { run: async () => ({ kind: 'write', variants: ['Words.'], model: 'm' }) },
        async ({ next, v, ch }) => {
          const asked = engine({
            scene_brief: () => new Promise((r) => setTimeout(r, 200_000)),
          })
          await v.createScene(ch.id, 'One', undefined, '', { synopsis: 'First.' })
          const done = next.writeBook()
          await vi.advanceTimersByTimeAsync(400_000)
          await done
          expect(asked.filter((x) => x === 'scene_brief')).toHaveLength(1)
          expect(next.stalled).toBe(false)
          expect(next.book.job?.state).toBe('done')
        },
      )
    } finally {
      vi.useRealTimers()
    }
  })

  it('says at Shiro’s caret what it does before the first words, then the brief', async () => {
    let release!: () => void
    const briefed = new Promise<void>((r) => (release = r))
    let words!: () => void
    const writing = new Promise<void>((r) => (words = r))
    await withBook(
      {
        run: async () => {
          await writing
          return { kind: 'write', variants: ['Words.'], model: 'm' }
        },
      },
      async ({ next, v, ch }) => {
        engine({ scene_brief: () => briefed })
        const s = await v.createScene(ch.id, 'One', undefined, '', { synopsis: 'First.' })
        const done = next.writeBook()
        const shiro = useShiroStore()
        await vi.waitFor(() => expect(shiro.writing?.waiting?.doing).toBe('brief'))
        expect(shiro.writing).toMatchObject({ scene: s.id, text: '' })
        release()
        await vi.waitFor(() =>
          expect(shiro.writing?.waiting).toEqual({ doing: null, brief: ['In.', 'Turn.', 'Out.'] }),
        )
        words()
        await done
        expect(v.bodyOf(s.id).trim()).toBe('Words.')
      },
    )
  })
})

describe('background reading while the whole draft runs', () => {
  it('waits, and reads a chapter once it is written and the rest once the draft ends', async () => {
    let last!: () => void
    const gate = new Promise<void>((r) => (last = r))
    let b = ''
    await withBook(
      {
        run: async (o) => {
          if (o.place.scene === b) await gate
          return { kind: 'write', variants: ['Words.'], model: 'm' }
        },
      },
      async ({ next, v, ch }) => {
        engine()
        const analysis = useAnalysisStore()
        const a = await v.createScene(ch.id, 'A', undefined, '', { synopsis: 'a' })
        const two = await v.createFolder(v.manuscript.id, 'Two')
        b = (await v.createScene(two.id, 'B', undefined, '', { synopsis: 'b' })).id
        const mine = await v.createScene(two.id, 'Mine', undefined, 'Mine.\n')
        next.book.hold([a.id, b])
        await analysis.settled(a.id)
        await analysis.settled(mine.id)
        expect(analysis.held).toEqual([a.id, mine.id])
        // Shiro wrote chapter one to its end: it is read; the rest waits for the draft's end.
        next.ledger = { ...next.ledger, taste: 'done' }
        next.book.resume()
        await vi.waitFor(() => expect(analysis.held).toEqual([mine.id]))
        last()
        await vi.waitFor(() => expect(next.book.job?.state).toBe('done'))
        await vi.waitFor(() => expect(analysis.held).toEqual([]))
      },
    )
  })
})

describe('Fill the beats in History', () => {
  it('is one entry for the whole run, its scenes put in one at a time', async () => {
    await withBook({}, async ({ v, ch }) => {
      const start = useStartStore()
      const ids: string[] = []
      for (const x of ['A', 'B', 'C', 'D'])
        ids.push((await v.createScene(ch.id, x, undefined, '', { synopsis: x })).id)
      const mine = await v.createScene(ch.id, 'Mine', undefined, 'Mine.\n')
      let first!: () => void
      const together = new Promise<void>((r) => (first = r))
      let last!: () => void
      const after = new Promise<void>((r) => (last = r))
      const actions = useActionsStore()
      const deliver = actions.deliver
      // The model's answers, put in the book as the action does.
      Object.assign(actions, {
        runAndDeliver: async (
          a: Parameters<typeof deliver>[0],
          o: {
            place: { scene: string }
            delivering?: (go: () => Promise<boolean>) => Promise<boolean>
          },
        ) => {
          await (o.place.scene === ids[3] ? after : together)
          const r = {
            kind: 'analyze',
            to: 'fields',
            scene: o.place.scene,
            values: { beats: [`A beat of ${o.place.scene}`] },
            model: 'm',
          } as unknown as Parameters<typeof deliver>[1]
          const go = () => deliver(a, r)
          return o.delivering ? o.delivering(go) : go()
        },
      })
      const done = start.beatsJob.start(start.unplanned())
      await tick()
      // Three answers land at once.
      first()
      await vi.waitFor(() => expect(v.node(ids[2]!)?.meta.beats).toBeTruthy())
      // The writer changes a field, then the last answer lands.
      await v.updateMeta(mine.id, { synopsis: 'Mine, planned by hand.' })
      last()
      await done
      expect(start.beatsJob.job?.state).toBe('done')
      const list = await v.history.list({ fresh: true })
      const shiro = list.filter((e) => e.source === 'shiro')
      expect(shiro).toHaveLength(1)
      expect(shiro[0]!.ops.map((o) => o.node).sort()).toEqual([...ids].sort())
      expect(list.some((e) => e.source !== 'shiro' && e.ops.some((o) => o.node === mine.id))).toBe(
        true,
      )
    })
  })
})

describe('the story ledger', () => {
  it('is Shiro’s working file: the store neither lets it be written from outside nor plans again', async () => {
    await withBook({}, async ({ next }) => {
      expect('saveLedger' in next).toBe(false)
      expect('replan' in next).toBe(false)
      expect('planning' in next).toBe(false)
    })
  })

  it('forgets a draft the writer drops, and keeps the notes of one they take', async () => {
    await withBook({}, async ({ next }) => {
      let l = foldLedger(emptyLedger(), 'a', {
        happened: 'Mara keeps the key.',
        people: [{ name: 'Mara', where: 'the quay', state: '', knows: '' }],
        opened: ['Whose key is it?'],
        closed: [],
        facts: ['The key is brass.'],
        phrases: [],
        opening: '',
        closing: '',
      })
      l = foldLedger(l, 'b', {
        happened: 'Mara drops the key.',
        people: [],
        opened: [],
        closed: [],
        facts: ['The key is lost.'],
        phrases: [],
        opening: '',
        closing: '',
      })
      next.ledger = l
      await next.clearDraft('a')
      expect(next.ledger.scenes.a).toBe('Mara keeps the key.')
      await next.clearDraft('b', { dropped: true })
      expect(next.ledger.scenes.b).toBeUndefined()
      expect(next.ledger.facts).toEqual(['The key is brass.'])
      expect(next.ledger.people).toHaveLength(1)
      expect(next.ledger.threads).toEqual(['Whose key is it?'])
    })
  })
})

describe('Next scenes', () => {
  it('lists from the book’s first scene when asked from the start', async () => {
    const backend = new MemoryBackend({
      P: {
        '.shiro/project.json': JSON.stringify({ id: 'P', title: 'P', type: 'novel', schema: 1 }),
      },
    })
    const app = createApp({})
    app.provide(BackendKey, backend as unknown as Backend)
    app.use(createPinia())
    await app.runWithContext(async () => {
      const workspace = useWorkspaceStore()
      expect(await workspace.open('P')).toBe(true)
      const v = workspace.vault!
      const ch = await v.createFolder(v.manuscript.id, 'One')
      const first = await v.createScene(ch.id, 'Desk', undefined, '', { synopsis: 'She finds it.' })
      await v.createScene(ch.id, 'Fog', undefined, '', { synopsis: 'Gwen sees fog.' })
      const next = useNextScenesStore()
      next.choose(first.id, { guide: '', model: null })
      expect(next.choosing?.scenes.map((s) => s.title)).toEqual(['Fog'])
      next.choose(null, { guide: '', model: null })
      expect(next.choosing?.scenes.map((s) => s.title)).toEqual(['Desk', 'Fog'])
      expect(next.choosing?.scenes.every((s) => s.ticked)).toBe(true)
    })
  })

  it('drafts a scene that holds only a template’s prompts, as it has no text', async () => {
    const backend = new MemoryBackend({
      P: {
        '.shiro/project.json': JSON.stringify({ id: 'P', title: 'P', type: 'novel', schema: 1 }),
      },
    })
    const app = createApp({})
    app.provide(BackendKey, backend as unknown as Backend)
    app.use(createPinia())
    await app.runWithContext(async () => {
      const workspace = useWorkspaceStore()
      expect(await workspace.open('P')).toBe(true)
      const v = workspace.vault!
      const ch = await v.createFolder(v.manuscript.id, 'One')
      await v.createScene(ch.id, 'Meet cute', undefined, '%%? Must do: They meet.%%\n', {
        synopsis: 'They meet at the bakery.',
      })
      await v.createScene(ch.id, 'Written', undefined, 'She ran.\n', { synopsis: 'She runs.' })
      const next = useNextScenesStore()
      expect(next.toWrite().map((id) => v.node(id)?.title)).toEqual(['Meet cute'])
    })
  })

  it('drafts a scene that holds only a template’s empty headings, under those headings', async () => {
    await withBook({}, async ({ next, v, ch }) => {
      const s = await v.createScene(
        ch.id,
        'Posture',
        undefined,
        '## Steps\n\n## When it goes wrong\n',
        {
          synopsis: 'How to sit.',
        },
      )
      expect(next.toWrite()).toEqual([s.id])
    })
  })

  it('keeps a draft as ghost text in a cloud book nobody else is in', async () => {
    await withBook({ members: 1 }, async ({ next, v, ch, guides }) => {
      const s = await v.createScene(ch.id, 'Posture', undefined, SKELETON, {
        synopsis: 'How to sit.',
      })
      await next.writeBook()
      expect(next.drafts[s.id]?.text).toBe(DRAFT)
      expect(await v.fs.exists('.shiro/proposals')).toBe(false)
      expect(guides[0]).toContain('“Steps”, “When it goes wrong”')
    })
  })

  it('makes a draft a proposal in a cloud book shared with someone, in place of the empty headings', async () => {
    await withBook({ members: 2 }, async ({ next, v, ch }) => {
      const s = await v.createScene(ch.id, 'Posture', undefined, SKELETON, {
        synopsis: 'How to sit.',
      })
      await next.writeBook()
      expect(next.drafts[s.id]).toBeUndefined()
      const files = await v.fs.list('.shiro/proposals')
      expect(files).toHaveLength(1)
      const p = JSON.parse(await v.fs.read(`.shiro/proposals/${files[0]!.name}`))
      expect(p.change.ops[0]).toMatchObject({ kind: 'text', old: SKELETON.trim(), new: DRAFT })
    })
  })
})

describe('drafts under a template’s headings', () => {
  const node = { id: 's', title: 'Posture' }
  const FRAMED = '## Steps\n\n%%? What comes first?%%\n\n## When it goes wrong\n'

  it('take the place of the empty headings, each written as the template does, once', () => {
    for (const draft of [
      DRAFT,
      '**Steps:** Sit down.\n\n**When it goes wrong** Stand up.',
      '### steps\n\nSit down.\n\n## Steps\n\n# When It Goes Wrong:\n\nStand up.',
    ])
      expect(draftOp(node, FRAMED, draft)).toMatchObject({
        kind: 'text',
        old: FRAMED.trim(),
        new: DRAFT,
      })
  })

  it('keep a heading the model left out, and none still to come when it stopped part way', () => {
    expect(draftOp(node, SKELETON, 'Sit down.')).toMatchObject({
      kind: 'text',
      new: '## Steps\n\nSit down.\n\n## When it goes wrong',
    })
    expect(draftOp(node, SKELETON, 'Sit down.', { open: true })).toMatchObject({
      kind: 'text',
      new: '## Steps\n\nSit down.',
    })
  })

  it('go after a scene with words of its own', () => {
    expect(draftOp(node, 'She sat.\n', DRAFT)).toMatchObject({ kind: 'insert' })
  })

  it('pause under the headings: what is written lands in their place, and goes on under the rest', async () => {
    const calls: RunOpts[] = []
    let release!: () => void
    const run = async (o: RunOpts) => {
      calls.push(o)
      if (calls.length === 1) {
        o.onBeat?.(0)
        o.onText?.(0, '## Steps\n\nSit')
        await new Promise<void>((r) => (release = r))
        o.onText?.(0, '## Steps\n\nSit down.')
        o.onBeat?.(1)
        if (o.signal?.aborted) return null
        return { kind: 'write', variants: [DRAFT], model: 'm' }
      }
      o.onBeat?.(o.fromBeat ?? 0)
      // Gone on, the model writes the heading its own way, and the first one again.
      const more = '## Steps\n\n**When it goes wrong:** Stand up.'
      o.onText?.(0, more)
      return { kind: 'write', variants: [more], model: 'm' }
    }
    await withBook({ run }, async ({ next, v, ch, guides }) => {
      const s = await v.createScene(ch.id, 'Posture', undefined, FRAMED, {
        synopsis: 'How to sit.',
      })
      const done = next.writeBook()
      await vi.waitFor(() => expect(release).toBeTruthy())
      next.pauseBook()
      release()
      await done
      expect(next.book.job?.state).toBe('paused')
      // What was written takes the template's place: no heading twice, no prompt left, and the
      // heading still to come is not added yet.
      expect(v.bodyOf(s.id).trim()).toBe('## Steps\n\nSit down.')
      expect(next.drafts[s.id]?.frame).toEqual([
        { level: 2, text: 'Steps' },
        { level: 2, text: 'When it goes wrong' },
      ])

      await next.resumeBook()
      await vi.waitFor(() => expect(next.book.job?.state).toBe('done'))
      // Gone on, the model is still told the headings, and the rest goes under them.
      expect(guides[1]).toContain('“Steps”, “When it goes wrong”')
      expect(calls[1]).toMatchObject({ fromBeat: 1, place: { before: '## Steps\n\nSit down.' } })
      expect(v.bodyOf(s.id).trim()).toBe(DRAFT)
    })
  })

  it('Write again keeps the template’s headings', async () => {
    let calls = 0
    const run = async () => ({
      kind: 'write',
      variants: [
        ++calls === 1 ? DRAFT : '**Steps** Sit up straight.\n\n**When it goes wrong** Stand.',
      ],
      model: 'm',
    })
    await withBook({ run }, async ({ next, v, ch, guides }) => {
      const s = await v.createScene(ch.id, 'Posture', undefined, SKELETON, {
        synopsis: 'How to sit.',
      })
      await next.writeBook()
      expect(v.bodyOf(s.id).trim()).toBe(DRAFT)
      await next.fix(s.id, 'Sit up straight.')
      expect(guides.at(-1)).toContain('“Steps”, “When it goes wrong”')
      expect(v.bodyOf(s.id).trim()).toBe(
        '## Steps\n\nSit up straight.\n\n## When it goes wrong\n\nStand.',
      )
    })
  })

  it('tells the model the headings in the book’s language', () => {
    expect(underHeadings(['Étapes'], 'fr')).toContain('«\u00a0Étapes\u00a0»')
    expect(underHeadings(['Steps', 'Then'], 'en')).toContain('“Steps”, “Then”')
    expect(underHeadings(['Schritte'], 'de')).toContain('„Schritte“')
    expect(underHeadings(['Pasos'], 'es')).toContain('«Pasos»')
    expect(underHeadings(['कदम', 'फिर'], 'hi')).toContain('“कदम”, “फिर”')
    expect(underHeadings(['手順', 'その後'], 'ja')).toContain('「手順」、「その後」')
  })
})

describe('the whole draft cut part way', () => {
  it('keeps the passages written whole when a call fails, and goes on from the next beat', async () => {
    const calls: RunOpts[] = []
    const run = async (o: RunOpts) => {
      calls.push(o)
      if (calls.length === 1) {
        o.onBeat?.(0)
        o.onText?.(0, 'She sat down.')
        o.onBeat?.(1)
        o.onText?.(0, 'She sat down.\n\nShe breathed.')
        o.onBeat?.(2)
        o.onText?.(0, 'She sat down.\n\nShe breathed.\n\nThen')
        o.onError?.('fetch failed')
        return null
      }
      o.onBeat?.(o.fromBeat ?? 0)
      return { kind: 'write', variants: ['She stood up.'], model: 'm' }
    }
    await withBook({ run }, async ({ next, v, ch }) => {
      const s = await v.createScene(ch.id, 'Posture', undefined, '', {
        synopsis: 'How to sit.',
        beats: ['Sit', 'Breathe', 'Stand'],
      })
      await next.writeBook()
      expect(next.book.job?.state).toBe('failed')
      // The two passages written whole stay in the book; it was empty.
      expect(v.bodyOf(s.id).trim()).toBe('She sat down.\n\nShe breathed.')
      expect(next.drafts[s.id]).toMatchObject({ inBook: true, nextBeat: 2 })
      // Write the rest asks from the third beat, not from nothing.
      await next.writeBook()
      expect(calls[1]).toMatchObject({
        fromBeat: 2,
        place: { before: 'She sat down.\n\nShe breathed.' },
      })
      expect(v.bodyOf(s.id).trim()).toBe('She sat down.\n\nShe breathed.\n\nShe stood up.')
    })
  })

  it('keeps the passages written whole on Pause now, and Resume goes on from the next beat', async () => {
    const calls: RunOpts[] = []
    const run = async (o: RunOpts) => {
      calls.push(o)
      if (calls.length === 1) {
        o.onBeat?.(0)
        o.onText?.(0, 'She sat down.')
        o.onBeat?.(1)
        o.onText?.(0, 'She sat down.\n\nShe')
        await new Promise<void>((r) => o.signal?.addEventListener('abort', () => r()))
        return null
      }
      o.onBeat?.(o.fromBeat ?? 0)
      return { kind: 'write', variants: ['She breathed.'], model: 'm' }
    }
    await withBook({ run }, async ({ next, v, ch }) => {
      const s = await v.createScene(ch.id, 'Posture', undefined, '', {
        synopsis: 'How to sit.',
        beats: ['Sit', 'Breathe'],
      })
      const done = next.writeBook()
      await vi.waitFor(() => expect(calls).toHaveLength(1))
      await tick()
      // Pause, then Pause now.
      next.pauseBook()
      next.pauseBook()
      await done
      expect(next.book.job?.state).toBe('paused')
      await vi.waitFor(() => expect(v.bodyOf(s.id).trim()).toBe('She sat down.'))
      expect(next.drafts[s.id]).toMatchObject({ inBook: true, nextBeat: 1 })
      await next.resumeBook()
      await vi.waitFor(() => expect(next.book.job?.state).toBe('done'))
      expect(calls[1]).toMatchObject({ fromBeat: 1 })
      expect(v.bodyOf(s.id).trim()).toBe('She sat down.\n\nShe breathed.')
    })
  })

  it('pauses after a scene that fails while a pause waits, before the next one is written', async () => {
    const asked: string[] = []
    let release!: () => void
    let first = ''
    const run = async (o: RunOpts) => {
      asked.push(o.place.scene ?? '')
      if (o.place.scene === first) {
        o.onBeat?.(0)
        o.onText?.(0, 'She')
        await new Promise<void>((r) => (release = r))
        o.onError?.('400 {"error":{"message":"Output blocked by content filtering policy"}}')
        return null
      }
      return { kind: 'write', variants: ['Words.'], model: 'm' }
    }
    await withBook({ run }, async ({ next, v, ch }) => {
      first = (await v.createScene(ch.id, 'One', undefined, '', { synopsis: 'First.' })).id
      const b = await v.createScene(ch.id, 'Two', undefined, '', { synopsis: 'Second.' })
      const done = next.writeBook()
      await vi.waitFor(() => expect(release).toBeTruthy())
      // "Finishing this passage, then pausing"; the passage is refused.
      next.pauseBook()
      expect(next.pausing).toBe(true)
      release()
      await done
      expect(next.book.job?.state).toBe('paused')
      expect(next.book.job?.failed.map((f) => f.scene)).toEqual([first])
      expect(asked).toEqual([first])
      expect(v.bodyOf(b.id).trim()).toBe('')
    })
  })

  it('keeps Pause a pause while a scene is written again beside the draft', async () => {
    let release!: () => void
    let fixing = false
    let writes = 0
    const run = async (o: RunOpts) => {
      if (fixing) {
        fixing = false
        o.onText?.(0, 'Again')
        return { kind: 'write', variants: ['Written again.'], model: 'm' }
      }
      if (++writes === 1) return { kind: 'write', variants: ['Words.'], model: 'm' }
      o.onBeat?.(0)
      o.onText?.(0, 'She')
      await new Promise<void>((r) => (release = r))
      o.onText?.(0, 'She sat.')
      return { kind: 'write', variants: ['She sat.'], model: 'm' }
    }
    await withBook({ run }, async ({ next, v, ch }) => {
      next.ledger = { ...emptyLedger(), taste: 'done' }
      const fixed = (await v.createScene(ch.id, 'One', undefined, '', { synopsis: 'First.' })).id
      await v.createScene(ch.id, 'Two', undefined, '', { synopsis: 'Second.' })
      const done = next.writeBook()
      await vi.waitFor(() => expect(release).toBeTruthy())
      fixing = true
      await next.fix(fixed, 'The cup is blue.')
      expect(v.bodyOf(fixed).trim()).toBe('Written again.')
      // The scene written again ended its own words: the draft's passage can still finish.
      next.pauseBook()
      expect(next.pausing).toBe(true)
      expect(next.book.job?.state).toBe('running')
      release()
      await done
      expect(next.book.job?.state).toBe('paused')
    })
  })
})

describe('the whole draft waiting for credits', () => {
  it('goes on once the credit stop clears, even when another request held the way on', async () => {
    let calls = 0
    await withBook({}, async ({ next, v, ch }) => {
      const ai = useAiStore()
      Object.assign(useActionsStore(), {
        run: async (_a: unknown, o: RunOpts) => {
          if (++calls === 1) {
            ai.waitFor({ what: 'action', label: 'Write', resume: o.again! })
            return null
          }
          return { kind: 'write', variants: ['She sat down.'], model: 'm' }
        },
      })
      const s = await v.createScene(ch.id, 'Posture', undefined, '', { synopsis: 'How to sit.' })
      await next.writeBook()
      expect(next.short).toBe(true)
      // A Rewrite in the same book is stopped for credits too: it takes the one slot.
      let rewrote = 0
      ai.waitFor({ what: 'action', label: 'Rewrite', resume: () => rewrote++ })
      ai.resume()
      expect(rewrote).toBe(1)
      await vi.waitFor(() => expect(next.book.job?.state).toBe('done'))
      expect(next.short).toBe(false)
      expect(v.bodyOf(s.id).trim()).toBe('She sat down.')
    })
  })
})

describe('the end of the setting up', () => {
  it('cancels a scene being written again, so it never replaces what the writer typed in Write', async () => {
    let release!: () => void
    let fixing = false
    const run = async () => {
      if (!fixing) return { kind: 'write', variants: ['First words.'], model: 'm' }
      await new Promise<void>((r) => (release = r))
      return { kind: 'write', variants: ['Written again.'], model: 'm' }
    }
    await withBook({ run }, async ({ next, v, ch }) => {
      const start = useStartStore()
      const s = await v.createScene(ch.id, 'One', undefined, '', { synopsis: 'First.' })
      await next.writeBook()
      expect(v.bodyOf(s.id).trim()).toBe('First words.')
      fixing = true
      const fixed = next.fix(s.id, 'The cup is blue.')
      await vi.waitFor(() => expect(release).toBeTruthy())
      // Open it in Write, and the writer types on in Write.
      await start.finish('The first draft')
      await v.saveScene(s.id, 'First words. And mine.\n')
      release()
      await fixed
      await tick()
      expect(v.bodyOf(s.id).trim()).toBe('First words. And mine.')
    })
  })

  it('cancels the chapter checks still out', async () => {
    let writes = 0
    const second = new Promise<void>(() => {})
    let open!: () => void
    const check = new Promise<void>((r) => (open = r))
    const run = async () => {
      if (++writes === 2) await second
      return { kind: 'write', variants: ['Words.'], model: 'm' }
    }
    await withBook({ run }, async ({ next, v, ch }) => {
      const start = useStartStore()
      const asked = engineModel({}, (name, n) =>
        name === 'continuity' && n === 1 ? check : undefined,
      )
      next.ledger = { ...emptyLedger(), taste: 'done' }
      await v.createScene(ch.id, 'One', undefined, '', { synopsis: 'First.' })
      const two = await v.createFolder(v.manuscript.id, 'Two')
      await v.createScene(two.id, 'Later', undefined, '', { synopsis: 'Then.' })
      void next.writeBook()
      await vi.waitFor(() => expect(writes).toBe(2))
      expect(count(asked, 'continuity')).toBe(1)
      await start.finish()
      const write = vi.spyOn(v.fs, 'write')
      open()
      await new Promise((r) => setTimeout(r, 20))
      expect(write.mock.calls.filter(([path]) => path === LEDGER_FILE)).toEqual([])
    })
  })

  it('says why a scene written again failed, on its finding', async () => {
    let fixing = false
    const run = async (o: RunOpts) => {
      if (!fixing) return { kind: 'write', variants: ['Words.'], model: 'm' }
      o.onError?.('400 {"error":{"message":"Output blocked by content filtering policy"}}')
      return null
    }
    await withBook({ run }, async ({ next, v, ch }) => {
      const s = await v.createScene(ch.id, 'One', undefined, '', { synopsis: 'First.' })
      await next.writeBook()
      fixing = true
      await next.fix(s.id, 'The cup is blue.')
      expect(next.fixFailed[s.id]).toContain('content filtering')
      expect(v.bodyOf(s.id).trim()).toBe('Words.')
    })
  })
})

describe('where the first draft stops', () => {
  it('is after the last scene written, not at a scene that failed before it', async () => {
    let refused = ''
    let hold = ''
    const run = async (o: RunOpts) => {
      if (o.place.scene === refused) {
        o.onError?.('400 {"error":{"message":"Output blocked by content filtering policy"}}')
        return null
      }
      if (o.place.scene === hold) {
        useNextScenesStore().book.pause()
        return null
      }
      return { kind: 'write', variants: ['Words.'], model: 'm' }
    }
    await withBook({ run }, async ({ next, v, ch }) => {
      const stop = useDraftStop()
      const workspace = useWorkspaceStore()
      next.ledger = { ...emptyLedger(), taste: 'done' }
      await v.createScene(ch.id, 'One', undefined, '', { synopsis: 'First.' })
      refused = (await v.createScene(ch.id, 'Two', undefined, '', { synopsis: 'Second.' })).id
      await v.createScene(ch.id, 'Three', undefined, '', { synopsis: 'Third.' })
      hold = (await v.createScene(ch.id, 'Four', undefined, '', { synopsis: 'Fourth.' })).id
      await v.createScene(ch.id, 'Five', undefined, '', { synopsis: 'Fifth.' })
      await next.writeBook()
      workspace.touch()
      expect(stop.kind.value).toBe('paused')
      // The scene that failed is not taken for where it stopped: scene three stays on the page.
      expect(stop.stopAt.value).toBe(hold)
      expect(stop.unstarted.value).toContain(refused)
    })
  })

  it('shows its stop again after the app closed in the middle of it', async () => {
    await withBook({}, async ({ next, v, ch }) => {
      const s = await v.createScene(ch.id, 'One', undefined, '', { synopsis: 'First.' })
      const project = JSON.parse(await v.fs.read('.shiro/project.json'))
      await v.fs.write(
        '.shiro/project.json',
        JSON.stringify({ ...project, setting_up: { by: 'ai', step: 'draft' } }),
      )
      const workspace = useWorkspaceStore()
      workspace.close()
      await vi.waitFor(() => expect(next.book.job).toBeNull())
      expect(await workspace.open('P')).toBe(true)
      await vi.waitFor(() => expect(next.book.job?.state).toBe('paused'))
      expect(next.book.job?.scenes).toEqual([s.id])
    })
  })
})

describe('the words of the first draft', () => {
  it('count what the book holds, the writer’s own scenes and edits made at a stop included', async () => {
    await withBook(
      { run: async () => ({ kind: 'write', variants: ['Two words.'], model: 'm' }) },
      async ({ next, v, ch }) => {
        await v.createScene(ch.id, 'Mine', undefined, 'My own three.\n')
        const s = await v.createScene(ch.id, 'One', undefined, '', { synopsis: 'First.' })
        await next.writeBook()
        expect(bookWords()).toBe(5)
        await v.saveScene(s.id, 'Two words, and four more.\n')
        expect(bookWords()).toBe(8)
      },
    )
  })
})

/** What the draft hands the Write action, as far as these tests read it. */
/** The engine's notes model, answering each call by its name; `wait` holds a call back. */
function engine(wait: Record<string, () => Promise<unknown>> = {}) {
  const asked: string[] = []
  const answers: Record<string, unknown> = {
    story_ledger: { happened: 'It happened.', people: [], opened: [], closed: [], facts: [] },
    scene_brief: {
      going_in: 'In.',
      goal: 'Goal.',
      turn: 'Turn.',
      last_image: 'Out.',
      threads: [],
      avoid: '',
    },
    payoffs: { payoffs: [] },
    voices: { voices: [] },
    continuity: { findings: [] },
  }
  const adapter = {
    async *stream(req: { schema?: { name: string } }) {
      const name = req.schema?.name ?? 'other'
      asked.push(name)
      if (wait[name]) await wait[name]!()
      yield { type: 'text', text: JSON.stringify(answers[name] ?? {}) }
      yield { type: 'usage', usage: { inputTokens: 1, outputTokens: 1 } }
      yield { type: 'stop', reason: 'end' }
    },
  }
  const profile = HOSTED_MODELS.find((m) => m.id === 'claude-sonnet-5-5')!.profile
  const handle = { adapter, id: 'm', name: 'Test model', profile } as unknown as ModelHandle
  vi.spyOn(useAiStore(), 'handle').mockResolvedValue(handle)
  return asked
}

interface RunOpts {
  guide: string
  words?: number
  draft?: { context: string; system: { text: string }[] }
  place: { before?: string; scene?: string }
  onError?: (message: string) => void
  fromBeat?: number
  signal?: AbortSignal
  again?: () => void
  onText?: (variant: number, text: string) => void
  onBeat?: (beat: number) => void
}

const SKELETON = '## Steps\n\n## When it goes wrong\n'
const DRAFT = '## Steps\n\nSit down.\n\n## When it goes wrong\n\nStand up.'

/**
 * A book with one chapter, in the cloud when `members` is given, with Write answering DRAFT.
 * `books`: other books on the same device, empty, to open in its place.
 */
async function withBook(
  opts: { members?: number; run?: (o: RunOpts) => Promise<unknown>; books?: string[] },
  body: (x: {
    next: ReturnType<typeof useNextScenesStore>
    v: NonNullable<ReturnType<typeof useWorkspaceStore>['vault']>
    ch: { id: string }
    guides: string[]
  }) => Promise<void>,
) {
  const book = (id: string) => ({
    '.shiro/project.json': JSON.stringify({ id, title: id, type: 'novel', schema: 1 }),
  })
  const backend = new MemoryBackend({
    P: book('P'),
    ...Object.fromEntries((opts.books ?? []).map((id) => [id, book(id)])),
  })
  if (opts.members) {
    const members = Array.from({ length: opts.members }, (_, i) => ({
      id: `u${i}`,
      email: `u${i}@x`,
    }))
    const api = new Proxy(
      { members: async () => ({ members, invites: [] }) } as Record<string, unknown>,
      {
        get: (t, k: string) => t[k] ?? (async () => []),
      },
    )
    Object.assign(backend, {
      cloud: {
        state: reactive({ account: null, online: true, offlineMode: false }),
        signedIn: true,
        reachable: true,
        token: 'tok',
        isCloud: () => true,
        access: () => null,
        api,
      },
    })
  }
  const app = createApp({})
  app.provide(BackendKey, backend as unknown as Backend)
  app.use(createPinia())
  await app.runWithContext(async () => {
    const workspace = useWorkspaceStore()
    expect(await workspace.open('P')).toBe(true)
    const v = workspace.vault!
    const ch = await v.createFolder(v.manuscript.id, 'One')
    const guides: string[] = []
    const actions = useActionsStore()
    const write = actions.find('continue')!
    expect(write).toBeTruthy()
    Object.assign(actions, {
      run: async (_a: unknown, o: RunOpts) => {
        guides.push(o.guide)
        if (opts.run) return opts.run(o)
        return { kind: 'write', variants: [DRAFT], model: 'm' }
      },
    })
    await body({ next: useNextScenesStore(), v, ch, guides })
  })
}
