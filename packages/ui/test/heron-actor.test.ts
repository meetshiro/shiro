import { describe, expect, it } from 'vitest'
import { HeronActor, type HeronKind, type HeronWeather } from '../src/focus/heronActor'

// The heron's promise is that nothing jumps: each doing starts from the pose it holds. These play
// an actor frame by frame, as a film does, through the moments where it once broke that promise,
// and look at every number of every pose.

/** Every number in a pose by where it sits: `x`, `head.1`, `legs.0.1.0`, `wing.th`. */
function numbers(p: unknown, at = '', out: Record<string, number> = {}): Record<string, number> {
  if (typeof p === 'number') out[at] = p
  else if (p && typeof p === 'object')
    for (const [k, v] of Object.entries(p)) numbers(v, at ? `${at}.${k}` : k, out)
  return out
}

interface Frame {
  t: number
  /** What it is doing as the frame is shown: `walk`, `fish`, `stir`, or nothing. */
  doing: string
  pose: Record<string, number>
}

const doingOf = (heron: HeronActor) =>
  (heron as unknown as { action: { name: string } | null }).action?.name ?? ''

/** A light, changing wind for the crest. */
const wind = (t: number) => 0.5 * Math.sin(t * 0.4)

/** Plays `heron` from `from` to `to` seconds at `fps` frames a second. `before` runs ahead of each
 * frame with what was shown last, as the writer's keys do in the app. */
function play(
  heron: HeronActor,
  fps: number,
  from: number,
  to: number,
  before?: (t: number, shown: Frame | undefined) => void,
): Frame[] {
  const frames: Frame[] = []
  for (let f = Math.round(from * fps); f < to * fps; f++) {
    const t = f / fps
    before?.(t, frames[frames.length - 1])
    const pose = numbers(heron.at(t, false, wind(t)))
    frames.push({ t, doing: doingOf(heron), pose })
  }
  return frames
}

/** The frames where a number changes far more than in the frame before and in the frame after: a
 * jump, where a movement would have gathered or spent itself over several frames. (A strike ends
 * in a stop and a walk cut short changes its pace, but each has a frame like it on one side.) The
 * blink is a jump by design, so the eye is left out. */
function jumps(frames: Frame[]): string[] {
  const found: string[] = []
  for (const k of Object.keys(frames[0]!.pose)) {
    if (k === 'eye') continue
    const v = frames.map((f) => f.pose[k]!)
    const reach = Math.max(...v) - Math.min(...v)
    for (let i = 1; i < v.length - 2; i++) {
      const d = Math.abs(v[i + 1]! - v[i]!)
      const around = Math.max(Math.abs(v[i]! - v[i - 1]!), Math.abs(v[i + 2]! - v[i + 1]!))
      if (d > 3 * around + 0.01 * reach + 1e-9) {
        const to = frames[i + 1]!
        found.push(`${k} by ${d.toFixed(3)} at ${to.t.toFixed(2)} s (${to.doing || 'at rest'})`)
      }
    }
  }
  return found
}

/** The frames at which a doing begins, each with the frame shown before it. */
function beginnings(frames: Frame[], name?: string): { before: Frame; first: Frame }[] {
  const out: { before: Frame; first: Frame }[] = []
  for (let i = 1; i < frames.length; i++) {
    const a = frames[i - 1]!
    const b = frames[i]!
    if (b.doing && b.doing !== a.doing && (!name || b.doing === name))
      out.push({ before: a, first: b })
  }
  return out
}

const heronOf = (kind: HeronKind, weather: HeronWeather, seed: number, lively = false) => {
  const heron = new HeronActor(kind, weather, seed, 1, lively)
  heron.setRoam(-230, 170)
  heron.setBounds({ left: -900, right: 500, top: 700 })
  return heron
}

describe.each([24, 60])('the heron at %i frames a second', (fps) => {
  it('lets go of its look toward the page as a doing begins, without a jump', () => {
    for (const kind of ['stand', 'hunt'] as const) {
      const heron = heronOf(kind, {}, 5)
      heron.typed(0)
      // A long pause: after 25 s its head turns to the page, and it goes on with its own doings.
      let woken = -1
      const frames = play(heron, fps, 0, 150, (t, shown) => {
        // And once, with its head turned and nothing in hand, something calls it.
        if (woken < 0 && t > 60 && shown && !shown.doing && shown.pose.face! < -0.99) {
          heron.wake(t)
          woken = t
        }
      })
      const turned = beginnings(frames).filter((b) => b.before.pose.face! < -0.99)
      // It took up something by itself with its head fully turned, and was called so too.
      expect(turned.filter((b) => b.first.t !== woken).length, kind).toBeGreaterThan(0)
      expect(turned.filter((b) => b.first.t === woken).length, kind).toBe(1)
      expect(jumps(frames), kind).toEqual([])
    }
  })

  it('stays where a walk has got to when a sentence sends it after a fish', () => {
    const heron = heronOf('hunt', {}, 8, true)
    let cut: Frame | undefined
    const frames = play(heron, fps, 0, 40, (t, shown) => {
      // Watched, it walks at once. A few steps in, sentences end until one sends it fishing.
      if (!cut && shown?.doing === 'walk' && shown.pose.x! > 30) {
        heron.sentence(t)
        if (doingOf(heron) === 'fish') cut = shown
      }
    })
    expect(cut).toBeDefined()
    // Cut short in the middle of the shore it was crossing.
    expect(cut!.pose.x).toBeGreaterThan(30)
    expect(cut!.pose.x).toBeLessThan(80)
    const fishing = frames.filter((f) => f.doing === 'fish')
    expect(fishing.length).toBeGreaterThan(6 * fps)
    for (const f of fishing) expect(Math.abs(f.pose.x! - cut!.pose.x!), `${f.t}`).toBeLessThan(1e-9)
    // And it is still there when the fish is done.
    const after = frames[frames.indexOf(fishing[fishing.length - 1]!) + 1]!
    expect(Math.abs(after.pose.x! - cut!.pose.x!)).toBeLessThan(1e-9)
    expect(jumps(frames)).toEqual([])
  })

  it('takes off from where a walk has got to, and lands back there', () => {
    const heron = heronOf('hunt', {}, 8, true)
    let cut: Frame | undefined
    const frames = play(heron, fps, 0, 30, (t, shown) => {
      if (!cut && shown?.doing === 'walk' && shown.pose.x! > 30) {
        heron.celebrate(t)
        cut = shown
      }
    })
    expect(cut).toBeDefined()
    const flight = frames.filter((f) => f.doing === 'flight')
    expect(flight.length).toBeGreaterThan(15 * fps)
    // It gathers itself on the spot (the flight itself is left out: it jumps round behind the
    // screen by design).
    for (const f of flight.filter((f) => f.t < flight[0]!.t + 0.7))
      expect(Math.abs(f.pose.x! - cut!.pose.x!), `${f.t}`).toBeLessThan(1e-9)
    const landed = frames.slice(frames.indexOf(flight[flight.length - 1]!))
    expect(landed.length).toBeGreaterThan(2)
    for (const f of landed.slice(0, 3))
      expect(Math.abs(f.pose.x! - cut!.pose.x!), `${f.t}`).toBeLessThan(1e-6)
    expect(jumps(landed.slice(0, 2 * fps))).toEqual([])
  })

  it('breathes from sleep into a stir and back without a jump', () => {
    for (const weather of [{}, { rain: true }]) {
      const heron = heronOf('rest', weather, 3)
      const frames = play(heron, fps, 0, 240, (t) => {
        // Sentences end as it sleeps (some stir it), and once something wakes it.
        if (Math.abs((t % 31) - 30) < 0.5 / fps) heron.sentence(t)
        if (Math.abs(t - 100) < 0.5 / fps) heron.wake(t)
      })
      // It stirred several times and went back to sleep each time.
      const stirs = beginnings(frames, 'stir')
      expect(stirs.length).toBeGreaterThan(2)
      expect(beginnings(frames, 'wake').length).toBe(1)
      expect(frames[frames.length - 1]!.doing).toBe('')
      expect(jumps(frames)).toEqual([])
      // Asleep its breath is deep, and it comes back to that after each stir.
      const breath = (from: number, to: number) =>
        frames.filter((f) => f.t >= from && f.t < to).map((f) => f.pose.breath!)
      expect(Math.max(...breath(0, 5))).toBeGreaterThan(2.5)
      expect(Math.max(...breath(230, 240))).toBeGreaterThan(2.5)
    }
  })
})
