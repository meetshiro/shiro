import { createPinia } from 'pinia'
import { describe, expect, it, vi } from 'vitest'
import { createApp } from 'vue'
import type { ModelRef } from '@shiro/ai'
import { MemoryBackend } from '../src/backend/memory'
import { BackendKey, type Backend } from '../src/backend/types'
import { useActionsStore } from '../src/stores/actions'
import { useAiStore } from '../src/stores/ai'
import { retryAfter, useSceneJob } from '../src/stores/sceneJob'
import { useStartStore } from '../src/stores/start'
import { useWorkspaceStore } from '../src/stores/workspace'

// The Beats stage of With AI (docs/start-with-ai, "Beats"): Fill the beats, Plan again from a
// scene's ensō, and the run's queue.

const tick = () => new Promise((r) => setTimeout(r, 0))

interface Asked {
  scene: string
  guide?: string
  words?: number
  model?: ModelRef | null
}
type Opts = {
  place: { scene: string }
  guide?: string
  words?: number
  model?: ModelRef | null
  signal?: AbortSignal
  again?: () => void
  lighter?: (m: ModelRef) => void
  onError?: (m: string) => void
}

/** Plan beats as the action delivers it: `plan` answers each call, after `wait` when given. */
function planWith(plan: (o: Opts, n: number) => Promise<string[] | null> | string[] | null) {
  const asked: Asked[] = []
  const v = useWorkspaceStore().vault!
  Object.assign(useActionsStore(), {
    runAndDeliver: async (_a: unknown, o: Opts) => {
      asked.push({ scene: o.place.scene, guide: o.guide, words: o.words, model: o.model })
      const beats = await plan(o, asked.length)
      if (!beats) return false
      if (beats.length) await v.updateMeta(o.place.scene, { beats })
      return true
    },
  })
  return asked
}

async function withBook(
  project: Record<string, unknown>,
  body: (x: {
    v: NonNullable<ReturnType<typeof useWorkspaceStore>['vault']>
    ch: { id: string }
  }) => Promise<void>,
) {
  const book = (id: string) => ({
    '.shiro/project.json': JSON.stringify({ id, title: id, type: 'novel', schema: 1, ...project }),
  })
  const backend = new MemoryBackend({ P: book('P'), Q: book('Q') })
  const app = createApp({})
  app.provide(BackendKey, backend as unknown as Backend)
  app.use(createPinia())
  await app.runWithContext(async () => {
    const workspace = useWorkspaceStore()
    expect(await workspace.open('P')).toBe(true)
    const v = workspace.vault!
    const ch = await v.createFolder(v.manuscript.id, 'One')
    await body({ v, ch })
  })
}

describe('a scene being planned again from its ensō', () => {
  it('is not planned a second time by Fill the beats, Try again or Resume', async () => {
    await withBook({}, async ({ v, ch }) => {
      const start = useStartStore()
      const a = await v.createScene(ch.id, 'A', undefined, '', { synopsis: 'a' })
      const b = await v.createScene(ch.id, 'B', undefined, '', { synopsis: 'b' })
      let release: () => void = () => {}
      const held = new Promise<void>((r) => (release = r))
      const asked = planWith(async (o) => {
        if (o.guide) await held
        return [o.guide ? 'With fear.' : 'Plain.']
      })
      const again = start.planAgain(a.id, 'More fear')
      await vi.waitFor(() => expect(start.replanning).toEqual([a.id]))
      // Fill the beats and Try again take what is left; Resume takes the scenes it held.
      expect(start.unplanned()).toEqual([b.id])
      await start.beatsJob.start(start.unplanned())
      await start.beatsJob.start([a.id])
      release()
      await again
      expect(asked.filter((x) => x.scene === a.id)).toEqual([
        expect.objectContaining({ guide: 'More fear' }),
      ])
      expect(v.node(a.id)?.meta.beats).toEqual(['With fear.'])
    })
  })
})

describe('Plan again', () => {
  it('keeps an Undo on the card, and takes an answer with no beats for a failure', async () => {
    await withBook({}, async ({ v, ch }) => {
      const start = useStartStore()
      const actions = useActionsStore()
      const a = await v.createScene(ch.id, 'A', undefined, '', {
        synopsis: 'a',
        beats: ['Mine.'],
      })
      const undo = vi.fn(async () => {
        await v.updateMeta(a.id, { beats: ['Mine.'] })
      })
      planWith(async () => {
        actions.notice = { text: 'fields:1', undo }
        return ['Planned.']
      })
      await start.planAgain(a.id, 'Quieter')
      expect(actions.notice).toBeNull()
      expect(Object.keys(start.replanUndo)).toEqual([a.id])
      await start.undoPlanAgain(a.id)
      expect(undo).toHaveBeenCalledOnce()
      expect(v.node(a.id)?.meta.beats).toEqual(['Mine.'])
      expect(start.replanUndo).toEqual({})

      await v.updateMeta(a.id, { beats: undefined })
      planWith(() => [])
      await start.planAgain(a.id)
      expect(start.replanFailed[a.id]).toBe('empty')
    })
  })

  it('stopped for credits, waits on its card and runs again by itself, within the guards', async () => {
    await withBook({}, async ({ v, ch }) => {
      const ai = useAiStore()
      const start = useStartStore()
      const a = await v.createScene(ch.id, 'A', undefined, '', { synopsis: 'a' })
      const asked = planWith((o, n) => {
        if (n === 1) {
          ai.waitFor({ what: 'action', label: 'Plan beats', resume: o.again! })
          return null
        }
        return ['Planned.']
      })
      await start.planAgain(a.id, 'More fear')
      // Waiting: the scene is still being planned again, so the way on and the run hold.
      expect(start.replanning).toEqual([a.id])
      expect(start.replanShort).toEqual([a.id])
      expect(start.unplanned()).toEqual([])
      ai.resume()
      await vi.waitFor(() => expect(start.replanning).toEqual([]))
      expect(start.replanShort).toEqual([])
      expect(asked.map((x) => x.guide)).toEqual(['More fear', 'More fear'])
      expect(v.node(a.id)?.meta.beats).toEqual(['Planned.'])
    })
  })

  it('stopped for credits and then cancelled, does not run once the writer pays', async () => {
    await withBook({}, async ({ v, ch }) => {
      const ai = useAiStore()
      const start = useStartStore()
      const a = await v.createScene(ch.id, 'A', undefined, '', { synopsis: 'a' })
      const asked = planWith((o) => {
        ai.waitFor({ what: 'action', label: 'Plan beats', resume: o.again! })
        return null
      })
      await start.planAgain(a.id)
      start.cancelPlanAgain(a.id)
      expect(start.replanning).toEqual([])
      ai.resume()
      await tick()
      expect(asked).toHaveLength(1)
    })
  })
})

describe('Fill the beats', () => {
  it('plans the beats in the book Keep started in, never in one opened meanwhile', async () => {
    await withBook({}, async () => {
      const start = useStartStore()
      const workspace = useWorkspaceStore()
      expect(await workspace.open('Q')).toBe(true)
      const q = workspace.vault!
      const qch = await q.createFolder(q.manuscript.id, 'Other')
      await q.createScene(qch.id, 'Theirs', undefined, '', { synopsis: 'q' })
      const asked = planWith(() => ['Beat.'])
      await start.fillBeats('Beats', 'P')
      expect(asked).toEqual([])
      expect(start.beatsJob.job).toBeNull()
    })
  })

  it('asks each scene for as many beats as its words call for', async () => {
    await withBook({ goals: { target: 1500 } }, async ({ v, ch }) => {
      const start = useStartStore()
      for (const x of ['A', 'B', 'C'])
        await v.createScene(ch.id, x, undefined, '', { synopsis: x.toLowerCase() })
      const asked = planWith(() => ['Beat.'])
      await start.beatsJob.start(start.unplanned())
      expect(asked.map((x) => x.words)).toEqual([500, 500, 500])
    })
  })

  it('after the lighter model at a credit stop, goes back to the book’s own for the next run', async () => {
    await withBook({}, async ({ v, ch }) => {
      const ai = useAiStore()
      const start = useStartStore()
      const a = await v.createScene(ch.id, 'A', undefined, '', { synopsis: 'a' })
      const light: ModelRef = { route: 'cloud', provider: 'shiro', modelId: 'light' }
      const asked = planWith((o, n) => {
        if (n === 1) {
          ai.waitFor({
            what: 'action',
            label: 'Plan beats',
            resume: o.again!,
            lighter: { model: 'Light', run: () => o.lighter!(light) },
          })
          return null
        }
        return ['Beat.']
      })
      await start.beatsJob.start([a.id])
      expect(start.beatsJob.job?.state).toBe('paused')
      ai.resumeLighter()
      await vi.waitFor(() => expect(start.beatsJob.job?.state).toBe('done'))
      expect(asked[1]?.model).toEqual(light)
      const b = await v.createScene(ch.id, 'B', undefined, '', { synopsis: 'b' })
      await start.beatsJob.start(start.unplanned())
      expect(asked.at(-1)).toMatchObject({ scene: b.id })
      expect(asked.at(-1)?.model).toBeUndefined()
    })
  })

  it('lets the calls on their way finish on Pause, and does not ask them again on Resume', async () => {
    await withBook({}, async ({ v, ch }) => {
      const start = useStartStore()
      const ids: string[] = []
      for (const x of ['A', 'B', 'C', 'D', 'E'])
        ids.push((await v.createScene(ch.id, x, undefined, '', { synopsis: x })).id)
      let release: () => void = () => {}
      const held = new Promise<void>((r) => (release = r))
      const asked = planWith(async () => (await held, ['Beat.']))
      const run = start.beatsJob.start(start.unplanned())
      await vi.waitFor(() => expect(asked).toHaveLength(3))
      start.beatsJob.pause()
      expect(start.beatsJob.pausing).toBe(true)
      release()
      await run
      expect(start.beatsJob.job).toMatchObject({ state: 'paused', done: 3 })
      expect(start.beatsJob.pausing).toBe(false)
      start.beatsJob.resume()
      await vi.waitFor(() => expect(start.beatsJob.job?.state).toBe('done'))
      expect(asked.map((x) => x.scene)).toEqual(ids)
    })
  })
})

describe('a scene job on a rate-limited or busy provider', () => {
  it('puts the scene back after a wait, one at a time, before it counts as failed', async () => {
    let now = 0
    let most = 0
    let limited = false
    let mostAfter = 0
    const calls: string[] = []
    const j = useSceneJob(
      async (id) => {
        calls.push(id)
        most = Math.max(most, ++now)
        if (limited) mostAfter = Math.max(mostAfter, now)
        await tick()
        now--
        // Every scene is refused once; C is refused every time.
        if (id === 'c' || calls.filter((x) => x === id).length === 1) {
          limited = true
          return { failed: '429 {"type":"error","error":{"type":"rate_limit_error"}}' }
        }
        return true
      },
      { parallel: 3, backoff: [1, 1] },
    )
    await j.start(['a', 'b', 'c', 'd'])
    expect(j.job.value).toMatchObject({ state: 'done', done: 3 })
    expect(j.job.value?.failed.map((f) => f.scene)).toEqual(['c'])
    expect(calls.filter((x) => x === 'c')).toHaveLength(3)
    // Three went out together; after the first refusal, one at a time.
    expect(most).toBe(3)
    expect(mostAfter).toBe(1)
    now = 0
    most = 0
    calls.length = 0
    await j.start(['e', 'f', 'g'])
    expect(most).toBe(3)
  })

  it('reads the wait a provider asks for', () => {
    expect(retryAfter('429 Rate limit reached. Please try again in 20s.')).toBe(20_000)
    expect(retryAfter('Retry-After: 3')).toBe(3000)
    expect(retryAfter('try again in 250ms')).toBe(250)
    expect(retryAfter('529 overloaded')).toBeNull()
  })
})
