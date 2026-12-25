import type { KeySet } from './collection'
import { fetchPublished, isPublished } from './music'
import { LIVE_PREFIX, LIVE_SCORES, LiveSet, isLive } from './synth'
import { RAILS, TRAIN_CRUISE, railsAt } from './midnightTrain'

// Focus sound: music, key sounds and the scene's ambience, each on its own level, all under one
// Hush. Music plays rendered files (the collection's or the writer's own WAV, MP3, OGG, FLAC),
// loops on its loop points without a seam, crossfades between tracks, and is evened out to one
// loudness so changing track never jumps. Leaving focus pauses the context, so the music comes
// back where it was. Key sounds and ambience are synthesised here, so they cost nothing to ship.

export type Ambience =
  | 'water'
  | 'rain'
  | 'wind'
  | 'night'
  | 'hum'
  | 'garden'
  | 'city'
  | 'station'
  | 'train'
  | 'train-rain'
  | 'none'
export type KeyKind = 'letter' | 'space' | 'enter' | 'delete'

/** Where every track is brought to, in LUFS: quiet, under the writing. */
export const TARGET_LUFS = -21
const FADE = 6

export interface TrackRef {
  /** A URL, or the path of one of Shiro's published tracks (downloaded once, see music.ts). */
  url: string
  loop?: [number, number]
  lufs?: number
  /** When each chord starts, in seconds, and its notes (0 = C), for key sounds that follow it. */
  chords?: Chord[]
}

export interface Chord {
  at: number
  notes: number[]
}

/** The chord sounding `t` seconds into a track, from its chord list in time order. */
export function chordAt(chords: Chord[] | undefined, t: number): Chord | null {
  if (!chords?.length) return null
  let c = chords[0]!
  for (const x of chords) if (x.at <= t) c = x
  return c
}

/** Where a looping track is, `elapsed` seconds after it started at 0. */
export function loopPosition(elapsed: number, loop: [number, number]): number {
  const [a, b] = loop
  if (elapsed < b || b <= a) return elapsed
  return a + ((elapsed - b) % (b - a))
}

/**
 * An estimate of a buffer's integrated loudness from its K-weighted-ish RMS: a high-pass at 100 Hz
 * stands in for the K filter, and quiet blocks are gated out as BS.1770 does. Good to a decibel or
 * two for evening tracks out, which is all it is for.
 */
export function estimateLufs(channels: Float32Array[], rate: number): number {
  const block = Math.round(rate * 0.4)
  const a = Math.exp((-2 * Math.PI * 100) / rate)
  const powers: number[] = []
  const hp = channels.map(() => ({ x: 0, y: 0 }))
  let sum = 0
  let n = 0
  for (let i = 0; i < (channels[0]?.length ?? 0); i++) {
    let p = 0
    channels.forEach((ch, c) => {
      const s = hp[c]!
      const x = ch[i]!
      const y = a * (s.y + x - s.x)
      s.x = x
      s.y = y
      p += y * y
    })
    sum += p
    if (++n === block) {
      powers.push(sum / block)
      sum = 0
      n = 0
    }
  }
  const lufs = (p: number) => -0.691 + 10 * Math.log10(p || 1e-12)
  const loud = powers.filter((p) => lufs(p) > -70)
  if (!loud.length) return -70
  const mean = loud.reduce((s, p) => s + p, 0) / loud.length
  const rel = lufs(mean) - 10
  const gated = loud.filter((p) => lufs(p) > rel)
  return lufs(gated.reduce((s, p) => s + p, 0) / (gated.length || 1))
}

/** The gain that brings a track at `lufs` to the target, never more than +9 dB. */
export const levelFor = (lufs: number) => Math.min(2.8, Math.pow(10, (TARGET_LUFS - lufs) / 20))

const PENTA = [0, 2, 4, 7, 9]

/** Seconds of near silence an encoder put before the sound (at most 0.1 s). */
export function leadingSilence(b: {
  sampleRate: number
  numberOfChannels: number
  getChannelData(i: number): Float32Array
}): number {
  const max = Math.min(Math.round(b.sampleRate * 0.1), b.getChannelData(0).length)
  let i = 0
  for (; i < max; i++) {
    let loud = false
    for (let c = 0; c < b.numberOfChannels; c++)
      if (Math.abs(b.getChannelData(c)[i]!) > 1e-4) loud = true
    if (loud) break
  }
  return i >= max ? 0 : i / b.sampleRate
}

interface Playing {
  /** A recorded track's source, or the live band playing a score (synth.ts). */
  src: AudioBufferSourceNode | null
  live?: LiveSet
  gain: GainNode
  url: string
  started: number
  loop: [number, number]
  chords?: Chord[]
}

/** How long after the last key the garden's birds have gone quiet, in seconds. */
const BIRDS_QUIET = 30

export class FocusAudio {
  private ctx: AudioContext | null = null
  private master!: GainNode
  private music!: GainNode
  private keys!: GainNode
  private amb!: GainNode
  private space!: DelayNode
  private noise: AudioBuffer | null = null
  private buffers = new Map<string, Promise<{ buffer: AudioBuffer; lufs: number }>>()
  private playing: Playing | null = null
  private ambNodes: AudioNode[] = []
  private ambTimers: ReturnType<typeof setTimeout>[] = []
  private ambKind: Ambience = 'none'
  private trainV = TRAIN_CRUISE
  private railFiles: { slow?: string; fast?: string } = {}
  private lastNote = 0
  private ticket = 0
  /** The scale's root, in Hz, for tuned keys. */
  root = 293.66
  keySet: KeySet = 'drops'
  private levels = { music: 0.5, keys: 0.35, ambience: 0.4 }
  private musicOn = true
  private hushed = false
  private heatV = 0
  private heatAt = 0
  /** When the last key came, and the garden's own output: its birds sing to the writing. */
  private keyAt = 0
  private garden: AudioNode | null = null
  private previewRun = 0

  /** Whether sound can play here at all (a Web Audio context exists). */
  static get available() {
    return typeof globalThis.AudioContext === 'function'
  }

  private init(): AudioContext | null {
    if (this.ctx) return this.ctx
    if (!FocusAudio.available) return null
    const ctx = new AudioContext({ latencyHint: 'interactive' })
    this.ctx = ctx
    this.master = ctx.createGain()
    this.master.gain.value = this.hushed ? 0 : 1
    this.master.connect(ctx.destination)
    this.music = ctx.createGain()
    this.keys = ctx.createGain()
    this.amb = ctx.createGain()
    // A little space for the keys: a soft, dark echo, like a room with wooden floors.
    this.space = ctx.createDelay(1)
    this.space.delayTime.value = 0.19
    const fb = ctx.createGain()
    fb.gain.value = 0.22
    const dark = ctx.createBiquadFilter()
    dark.type = 'lowpass'
    dark.frequency.value = 2200
    this.space.connect(dark).connect(fb).connect(this.space)
    const wet = ctx.createGain()
    wet.gain.value = 0.35
    dark.connect(wet).connect(this.master)
    this.keys.connect(this.space)
    for (const g of [this.music, this.keys, this.amb]) g.connect(this.master)
    this.applyLevels(0)
    return ctx
  }

  private applyLevels(ramp = 0.25) {
    if (!this.ctx) return
    const at = this.ctx.currentTime
    // Perceived loudness follows the square of a slider better than the slider itself.
    const curve = (v: number) => v * v
    this.music.gain.setTargetAtTime(this.musicOn ? curve(this.levels.music) : 0, at, ramp)
    this.keys.gain.setTargetAtTime(curve(this.levels.keys) * 1.4, at, ramp / 3)
    this.amb.gain.setTargetAtTime(curve(this.levels.ambience), at, ramp)
  }

  setLevels(l: Partial<{ music: number; keys: number; ambience: number }>) {
    this.levels = { ...this.levels, ...l }
    this.applyLevels()
  }

  setMusicOn(on: boolean) {
    this.musicOn = on
    this.applyLevels(0.6)
  }

  /** Everything to silence in a second, and back. */
  setHushed(on: boolean) {
    this.hushed = on
    if (this.ctx) this.master.gain.setTargetAtTime(on ? 0 : 1, this.ctx.currentTime, 0.3)
  }

  /** Starts or wakes the sound; call from the gesture that opens focus. */
  async resume() {
    const ctx = this.init()
    if (ctx && ctx.state !== 'running') await ctx.resume().catch(() => {})
  }

  /** Fades out and stops the clock: the music waits where it was. */
  async pause() {
    const ctx = this.ctx
    if (!ctx || ctx.state !== 'running') return
    this.master.gain.setTargetAtTime(0, ctx.currentTime, 0.25)
    await new Promise((r) => setTimeout(r, 900))
    await ctx.suspend().catch(() => {})
    this.master.gain.cancelScheduledValues(ctx.currentTime)
    this.master.gain.value = this.hushed ? 0 : 1
  }

  private load(url: string, lufs?: number) {
    let p = this.buffers.get(url)
    if (!p) {
      const ctx = this.init()!
      p = (
        isPublished(url)
          ? fetchPublished(url)
          : fetch(url).then((r) => {
              if (!r.ok) throw new Error(`${r.status}`)
              return r.arrayBuffer()
            })
      )
        .then((b) => ctx.decodeAudioData(b))
        .then((buffer) => ({
          buffer,
          lufs:
            lufs ??
            estimateLufs(
              Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i)),
              buffer.sampleRate,
            ),
        }))
      p.catch(() => this.buffers.delete(url))
      this.buffers.set(url, p)
    }
    return p
  }

  /** Crossfades to `track`; the same track again carries on. Resolves false when it cannot play. */
  async play(track: TrackRef | null): Promise<boolean> {
    const ctx = this.init()
    if (!ctx) return false
    if (!track) {
      this.ticket++
      this.fadeOut()
      return true
    }
    if (this.playing?.url === track.url) return true
    // A track asked for while another was still loading wins: the older one is not started.
    const ticket = ++this.ticket
    if (isLive(track.url)) {
      const score = LIVE_SCORES[track.url.slice(LIVE_PREFIX.length)]
      if (!score) return false
      // From one live station to another, the dial passes through static.
      if (this.playing?.live) this.static()
      this.fadeOut()
      const gain = ctx.createGain()
      gain.gain.value = 1
      gain.connect(this.music)
      const live = new LiveSet(
        ctx,
        gain,
        score,
        () => this.heat(),
        () => this.noiseBuffer(),
      )
      live.start(FADE / 2, 0.9)
      this.playing = {
        src: null,
        live,
        gain,
        url: track.url,
        started: ctx.currentTime,
        loop: [0, 0],
      }
      return true
    }
    let loaded: { buffer: AudioBuffer; lufs: number }
    try {
      loaded = await this.load(track.url, track.lufs)
    } catch {
      return false
    }
    if (ticket !== this.ticket) return true
    this.fadeOut()
    const src = ctx.createBufferSource()
    src.buffer = loaded.buffer
    src.loop = true
    // MP3 and AAC files start with the encoder's padding: the loop is measured from the sound.
    const lead = leadingSilence(loaded.buffer)
    const [a, b] = track.loop ?? [0, loaded.buffer.duration - lead]
    src.loopStart = lead + a
    src.loopEnd = Math.min(lead + b, loaded.buffer.duration)
    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0, ctx.currentTime)
    gain.gain.linearRampToValueAtTime(levelFor(loaded.lufs), ctx.currentTime + FADE)
    src.connect(gain).connect(this.music)
    src.start()
    this.playing = {
      src,
      gain,
      url: track.url,
      started: ctx.currentTime,
      loop: [a, b],
      chords: track.chords,
    }
    return true
  }

  private fadeOut() {
    const old = this.playing
    if (!old || !this.ctx) return
    const at = this.ctx.currentTime
    if (old.live) {
      old.live.stop(at, FADE / 2)
      this.playing = null
      return
    }
    old.gain.gain.cancelScheduledValues(at)
    old.gain.gain.setValueAtTime(old.gain.gain.value, at)
    old.gain.gain.linearRampToValueAtTime(0, at + FADE)
    old.src?.stop(at + FADE + 0.1)
    this.playing = null
  }

  /**
   * A singing bowl struck once, for a sprint's end: in the music's key, heard even when the sound
   * is hushed, since it says time is up.
   */
  bowl() {
    const ctx = this.init()
    if (!ctx) return
    void ctx.resume().catch(() => {})
    const now = ctx.currentTime + 0.05
    const out = ctx.createGain()
    out.gain.value = 0.16
    out.connect(ctx.destination)
    const f = this.root / 2
    for (const [ratio, amp, decay] of [
      [1, 1, 0.22],
      [2.71, 0.5, 0.35],
      [5.13, 0.22, 0.6],
      [8.3, 0.08, 1],
    ] as const) {
      const o = ctx.createOscillator()
      o.frequency.value = f * ratio
      // The partials beat a little as they fade, as a bowl's do.
      const wob = ctx.createOscillator()
      wob.frequency.value = 0.7
      const depth = ctx.createGain()
      depth.gain.value = f * ratio * 0.004
      wob.connect(depth).connect(o.frequency)
      const g = ctx.createGain()
      g.gain.setValueAtTime(0, now)
      g.gain.linearRampToValueAtTime(amp, now + 0.01)
      g.gain.exponentialRampToValueAtTime(0.0001, now + 4.6 / decay / 2)
      o.connect(g).connect(out)
      o.start(now)
      wob.start(now)
      o.stop(now + 12)
      wob.stop(now + 12)
    }
  }

  /** Static between radio stations: a hiss swept through a band, crackling, half a second. */
  private static() {
    const ctx = this.ctx
    if (!ctx) return
    const now = ctx.currentTime
    const s = this.noiseSource()
    const bp = ctx.createBiquadFilter()
    bp.type = 'bandpass'
    bp.Q.value = 1.2
    bp.frequency.setValueAtTime(900, now)
    bp.frequency.exponentialRampToValueAtTime(3800, now + 0.25)
    bp.frequency.exponentialRampToValueAtTime(1400, now + 0.55)
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, now)
    g.gain.linearRampToValueAtTime(0.16, now + 0.03)
    // Crackle: the level jumps about as it goes.
    for (let k = 1; k < 12; k++) g.gain.setValueAtTime(0.06 + Math.random() * 0.14, now + k * 0.04)
    g.gain.linearRampToValueAtTime(0.0001, now + 0.6)
    s.connect(bp).connect(g).connect(this.music)
    s.start(now)
    s.stop(now + 0.7)
  }

  /**
   * Something passing close at speed (a gate on the Synthwave road): air swept up and down and
   * across from left to right. `level` is 0 to 1.
   */
  whoosh(level = 1) {
    const ctx = this.ctx
    if (!ctx || ctx.state !== 'running') return
    const now = ctx.currentTime
    const s = this.noiseSource()
    const bp = ctx.createBiquadFilter()
    bp.type = 'bandpass'
    bp.Q.value = 1.4
    bp.frequency.setValueAtTime(500, now)
    bp.frequency.exponentialRampToValueAtTime(2600, now + 0.22)
    bp.frequency.exponentialRampToValueAtTime(400, now + 0.7)
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, now)
    g.gain.linearRampToValueAtTime(0.22 * level, now + 0.2)
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.75)
    const pan = ctx.createStereoPanner?.()
    if (pan) {
      pan.pan.setValueAtTime(-0.7, now)
      pan.pan.linearRampToValueAtTime(0.7, now + 0.6)
      s.connect(bp).connect(g).connect(pan).connect(this.amb)
    } else s.connect(bp).connect(g).connect(this.amb)
    s.start(now)
    s.stop(now + 0.8)
  }

  /** The chord the music is on now, when the track says what its chords are. */
  chordNow(): Chord | null {
    const p = this.playing
    if (p?.live) return p.live.chordNow()
    if (!p?.chords || !this.ctx) return null
    return chordAt(p.chords, loopPosition(this.ctx.currentTime - p.started, p.loop))
  }

  /**
   * A tuned key's pitch. With the track's chords, letters walk the chord sounding now, so every
   * key is in harmony with the music; Enter rings the chord's root below. Without them, letters walk
   * the scale from the track's root.
   */
  private tunedNote(kind: KeyKind): number {
    const chord = this.chordNow()
    if (chord) {
      const notes = chord.notes
      this.lastNote = (this.lastNote + 1 + Math.floor(Math.random() * 2)) % notes.length
      const pc =
        kind === 'enter' || kind === 'delete'
          ? notes[0]!
          : kind === 'space'
            ? notes[Math.min(2, notes.length - 1)]!
            : notes[this.lastNote]!
      // Letters between A4 and A5; Enter an octave below, Delete two.
      let f = 523.25 * Math.pow(2, pc / 12)
      if (f >= 880) f /= 2
      return kind === 'enter' ? f / 2 : kind === 'delete' ? f / 4 : f
    }
    this.lastNote = (this.lastNote + 1 + Math.floor(Math.random() * 2)) % PENTA.length
    const step =
      kind === 'enter'
        ? 0
        : kind === 'space'
          ? PENTA[2]!
          : kind === 'delete'
            ? -5
            : PENTA[this.lastNote]!
    return this.root * (kind === 'enter' ? 1 : 2) * Math.pow(2, step / 12)
  }

  /** Seconds into the track playing now, for the next track's timing. */
  get trackUrl() {
    return this.playing?.url ?? null
  }

  private noiseBuffer(): AudioBuffer {
    if (this.noise) return this.noise
    const ctx = this.ctx!
    const len = ctx.sampleRate * 4
    const b = ctx.createBuffer(1, len, ctx.sampleRate)
    const d = b.getChannelData(0)
    let brown = 0
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1
      // A pink-ish blend: white for crispness, a leaky sum for body.
      brown = (brown + 0.02 * w) / 1.02
      d[i] = w * 0.35 + brown * 3.2
    }
    this.noise = b
    return b
  }

  private noiseSource(): AudioBufferSourceNode {
    const s = this.ctx!.createBufferSource()
    s.buffer = this.noiseBuffer()
    s.loop = true
    s.loopStart = Math.random() * 2
    s.loopEnd = s.loopStart + 1.9
    return s
  }

  /**
   * How hot the typing runs, 0 to 1: each key warms it, a pause cools it over a few seconds. The
   * live band (synth.ts) plays to it.
   */
  heat(): number {
    const now = this.ctx?.currentTime ?? 0
    return this.heatV * Math.exp(-Math.max(0, now - this.heatAt) / 6)
  }

  /** One key's sound. Each is a little different, so typing never sounds like one sample. */
  key(kind: KeyKind, set: KeySet = this.keySet) {
    if (this.ctx && set === this.keySet) {
      this.heatV = this.heat() + (1 - this.heat()) * 0.12
      this.heatAt = this.ctx.currentTime
      // The garden's birds had gone quiet: one answers the first key.
      const quiet = this.ctx.currentTime - this.keyAt > BIRDS_QUIET
      this.keyAt = this.ctx.currentTime
      const garden = this.garden
      if (quiet && garden && this.ctx.state === 'running')
        this.ambTimers.push(
          setTimeout(
            () => this.garden === garden && this.birdPhrase(garden),
            500 + Math.random() * 700,
          ),
        )
    }
    const ctx = this.ctx
    if (!ctx || ctx.state !== 'running' || set === 'off') return
    const now = ctx.currentTime
    const v = 1 + (Math.random() - 0.5) * 0.09
    const amp = kind === 'enter' ? 1.3 : kind === 'space' ? 0.8 : kind === 'delete' ? 0.55 : 1
    const out = ctx.createGain()
    out.connect(this.keys)
    // Left and right of the keyboard, a touch.
    const pan = ctx.createStereoPanner?.()
    if (pan) {
      pan.pan.value = (Math.random() - 0.5) * 0.3
      out.disconnect()
      out.connect(pan).connect(this.keys)
    }
    if (set === 'drops') {
      // A drop on still water: a sine that falls quickly in pitch, with a short ring.
      const base =
        (kind === 'enter' ? 330 : kind === 'space' ? 480 : kind === 'delete' ? 260 : 700) * v
      const o = ctx.createOscillator()
      o.frequency.setValueAtTime(base * 1.7, now)
      o.frequency.exponentialRampToValueAtTime(base, now + 0.045)
      out.gain.setValueAtTime(0, now)
      out.gain.linearRampToValueAtTime(0.07 * amp, now + 0.004)
      out.gain.exponentialRampToValueAtTime(0.0001, now + (kind === 'enter' ? 0.5 : 0.16))
      o.connect(out)
      o.start(now)
      o.stop(now + 0.55)
    } else if (set === 'tuned') {
      const f = this.tunedNote(kind)
      const dur = kind === 'enter' ? 2.6 : 1.2
      for (const [m, a] of [
        [1, 1],
        [2.76, 0.3],
        [5.4, 0.1],
      ] as const) {
        const o = ctx.createOscillator()
        o.frequency.value = f * m
        const g = ctx.createGain()
        g.gain.setValueAtTime(0, now)
        g.gain.linearRampToValueAtTime(0.03 * a * amp, now + 0.008)
        g.gain.exponentialRampToValueAtTime(0.0001, now + dur / m)
        o.connect(g).connect(out)
        o.start(now)
        o.stop(now + dur)
      }
    } else if (set === 'mech') {
      this.mechKey(kind, out, now, v, amp)
    } else if (set === 'typewriter') {
      this.typewriterKey(kind, out, now, v, amp)
    } else if (set === 'soft') {
      this.softKey(kind, out, now, v, amp)
    } else if (set === 'felt') {
      this.feltKey(kind, out, now, v, amp)
    } else {
      // Brush on paper, or a wooden key: filtered noise, soft or knocked.
      const brush = set === 'brush'
      const s = this.noiseSource()
      const bp = ctx.createBiquadFilter()
      bp.type = 'bandpass'
      bp.frequency.value =
        (brush ? 3000 : 1600) * v * (kind === 'space' ? 0.7 : kind === 'enter' ? 0.5 : 1)
      bp.Q.value = brush ? 0.7 : 5
      out.gain.setValueAtTime(0.0001, now)
      out.gain.linearRampToValueAtTime((brush ? 0.1 : 0.22) * amp, now + (brush ? 0.012 : 0.002))
      out.gain.exponentialRampToValueAtTime(
        0.0001,
        now + (brush ? 0.09 : 0.05) * (kind === 'enter' ? 2 : 1),
      )
      s.connect(bp).connect(out)
      s.start(now, Math.random() * 1.5)
      s.stop(now + 0.3)
    }
    setTimeout(() => out.disconnect(), 3000)
  }

  /**
   * A mechanical keyboard: a crisp click as the switch trips, a thock as the key bottoms out, and a
   * softer tick as it comes back up. The space bar is deeper and rattles a little.
   */
  private mechKey(kind: KeyKind, out: GainNode, now: number, v: number, amp: number) {
    const ctx = this.ctx!
    const hit = (
      type: BiquadFilterType,
      f: number,
      q: number,
      at: number,
      peak: number,
      decay: number,
    ) => {
      const s = this.noiseSource()
      const flt = ctx.createBiquadFilter()
      flt.type = type
      flt.frequency.value = f
      flt.Q.value = q
      const g = ctx.createGain()
      g.gain.setValueAtTime(0.0001, at)
      g.gain.linearRampToValueAtTime(peak, at + 0.0015)
      g.gain.exponentialRampToValueAtTime(0.0001, at + decay)
      s.connect(flt).connect(g).connect(out)
      s.start(at, Math.random() * 1.5)
      s.stop(at + decay + 0.02)
    }
    const deep = kind === 'space' ? 0.6 : kind === 'enter' ? 0.8 : 1
    out.gain.value = 1
    // The click, then the thock a few milliseconds later, with a little body under it.
    hit('highpass', 4200 * v, 0.7, now, 0.09 * amp, 0.012)
    hit('bandpass', 620 * v * deep, 2.2, now + 0.006, 0.32 * amp, 0.05 * (2 - deep))
    const o = ctx.createOscillator()
    o.frequency.setValueAtTime(190 * deep * v, now + 0.006)
    o.frequency.exponentialRampToValueAtTime(110 * deep, now + 0.05)
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, now + 0.006)
    g.gain.linearRampToValueAtTime(0.06 * amp, now + 0.008)
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.06)
    o.connect(g).connect(out)
    o.start(now + 0.006)
    o.stop(now + 0.08)
    // The stabiliser's rattle on the space bar, and the key coming back up.
    if (kind === 'space') hit('bandpass', 2400, 3, now + 0.03, 0.05 * amp, 0.02)
    hit('bandpass', 2800 * v, 1.5, now + 0.085 + Math.random() * 0.03, 0.03 * amp, 0.015)
  }

  /**
   * A few words typed in a sound set, to hear it before choosing it: letters, a space, letters,
   * and Enter. It plays at the keys' own level, and stops if another preview starts.
   */
  async preview(set: KeySet) {
    await this.resume()
    const ctx = this.ctx
    if (!ctx || set === 'off') return
    const run = ++this.previewRun
    const kinds: KeyKind[] = ['letter', 'letter', 'letter', 'space', 'letter', 'letter', 'enter']
    for (const [i, kind] of kinds.entries()) {
      if (run !== this.previewRun) return
      this.key(kind, set)
      await new Promise((r) =>
        setTimeout(r, kinds[i + 1] === 'enter' ? 260 : 95 + Math.random() * 60),
      )
    }
  }

  /** A short burst of filtered noise into `out`, the grain every struck key is made of. */
  private burst(
    out: AudioNode,
    type: BiquadFilterType,
    f: number,
    q: number,
    at: number,
    peak: number,
    decay: number,
  ) {
    const ctx = this.ctx!
    const s = this.noiseSource()
    const flt = ctx.createBiquadFilter()
    flt.type = type
    flt.frequency.value = f
    flt.Q.value = q
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, at)
    g.gain.linearRampToValueAtTime(peak, at + 0.0012)
    g.gain.exponentialRampToValueAtTime(0.0001, at + decay)
    s.connect(flt).connect(g).connect(out)
    s.start(at, Math.random() * 1.5)
    s.stop(at + decay + 0.02)
  }

  /** A sine that falls from `f0` to `f1`, for the body under a strike or a bell's ring. */
  private tone(out: AudioNode, f0: number, f1: number, at: number, peak: number, decay: number) {
    const ctx = this.ctx!
    const o = ctx.createOscillator()
    o.frequency.setValueAtTime(f0, at)
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, at + Math.min(decay, 0.06))
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, at)
    g.gain.linearRampToValueAtTime(peak, at + 0.002)
    g.gain.exponentialRampToValueAtTime(0.0001, at + decay)
    o.connect(g).connect(out)
    o.start(at)
    o.stop(at + decay + 0.02)
  }

  /**
   * A manual typewriter: the type bar slaps the platen with a hard, slightly metallic strike, the
   * carriage's escapement ticks on a moment later, the space bar only ticks it on, and Enter rings
   * the margin bell and ratchets the carriage home.
   */
  private typewriterKey(kind: KeyKind, out: GainNode, now: number, v: number, amp: number) {
    out.gain.value = 1
    const tick = (at: number, peak: number) =>
      this.burst(out, 'bandpass', 3600 * v, 4, at, peak, 0.01)
    if (kind === 'letter' || kind === 'delete') {
      const back = kind === 'delete' ? 0.7 : 1
      // The slap: a bright crack, a wooden thump from the platen, and the bar's faint ring.
      this.burst(out, 'highpass', 2600 * v, 0.8, now, 0.16 * amp, 0.018)
      this.burst(out, 'bandpass', 1250 * v * back, 2.5, now + 0.002, 0.34 * amp, 0.045)
      this.tone(out, 150 * v * back, 95, now + 0.002, 0.07 * amp, 0.05)
      this.tone(out, 3150 * v, 3150 * v, now + 0.003, 0.006 * amp, 0.07)
      tick(now + 0.05 + Math.random() * 0.015, 0.05 * amp)
    } else if (kind === 'space') {
      this.burst(out, 'bandpass', 900 * v, 2, now, 0.14 * amp, 0.03)
      tick(now + 0.012, 0.07 * amp)
      tick(now + 0.045, 0.04 * amp)
    } else {
      // Enter: the bell, then the carriage pulled back across the ratchet, and its stop.
      for (const [m, a] of [
        [1, 1],
        [2.4, 0.35],
        [4.1, 0.12],
      ] as const)
        this.tone(out, 2350 * m, 2350 * m, now, 0.035 * a * amp, 1.4 / m)
      const n = 9
      for (let i = 0; i < n; i++)
        tick(now + 0.12 + i * (0.022 + i * 0.002), (0.035 + 0.02 * Math.random()) * amp)
      const stop = now + 0.12 + n * 0.031
      this.burst(out, 'bandpass', 700, 1.8, stop, 0.3 * amp, 0.07)
      this.tone(out, 120, 80, stop, 0.08 * amp, 0.08)
    }
  }

  /**
   * A quiet laptop keyboard: short, low, rounded taps with no click, the space bar a little
   * deeper and longer.
   */
  private softKey(kind: KeyKind, out: GainNode, now: number, v: number, amp: number) {
    out.gain.value = 1
    const deep = kind === 'space' ? 0.65 : kind === 'enter' ? 0.75 : 1
    const long = kind === 'letter' ? 1 : 1.5
    this.burst(out, 'lowpass', 1500 * v * deep, 0.7, now, 0.22 * amp, 0.022 * long)
    this.burst(out, 'bandpass', 520 * v * deep, 1.4, now + 0.002, 0.18 * amp, 0.03 * long)
    this.tone(out, 240 * deep * v, 160 * deep, now + 0.002, 0.03 * amp, 0.035 * long)
  }

  /**
   * Felt keys (After hours): a laptop with the lid half shut, low and muffled, so it sits under the
   * vinyl rather than over it.
   */
  private feltKey(kind: KeyKind, out: GainNode, now: number, v: number, amp: number) {
    out.gain.value = 1
    const deep = kind === 'space' ? 0.7 : kind === 'enter' ? 0.6 : 1
    const long = kind === 'letter' ? 1 : 1.6
    this.burst(out, 'lowpass', 700 * v * deep, 0.5, now, 0.2 * amp, 0.03 * long)
    this.tone(out, 150 * deep * v, 95 * deep, now + 0.003, 0.05 * amp, 0.05 * long)
  }

  /** A bird's phrase somewhere in the garden: a few quick rising notes. */
  private birdPhrase(dest: AudioNode, from = 0, level = 1) {
    const ctx = this.ctx
    if (!ctx) return
    const t = ctx.currentTime + from
    const pan = ctx.createStereoPanner?.()
    const out: AudioNode = pan ?? dest
    if (pan) {
      pan.pan.value = Math.random() * 1.6 - 0.8
      pan.connect(dest)
    }
    const base = 2400 + Math.random() * 1800
    const notes = 2 + Math.floor(Math.random() * 4)
    for (let k = 0; k < notes; k++) {
      const o = ctx.createOscillator()
      const g = ctx.createGain()
      const s0 = t + k * (0.11 + Math.random() * 0.06)
      const f = base * (1 + (Math.random() - 0.4) * 0.25)
      o.frequency.setValueAtTime(f, s0)
      o.frequency.exponentialRampToValueAtTime(f * (1.2 + Math.random() * 0.3), s0 + 0.05)
      o.frequency.exponentialRampToValueAtTime(f * 0.92, s0 + 0.09)
      g.gain.setValueAtTime(0, s0)
      g.gain.linearRampToValueAtTime(0.018 * level, s0 + 0.01)
      g.gain.linearRampToValueAtTime(0, s0 + 0.1)
      o.connect(g).connect(out)
      o.start(s0)
      o.stop(s0 + 0.12)
    }
  }

  /** The garden answers a goal (Monet): its birds all at once, for a few seconds. */
  birdsong() {
    const ctx = this.ctx
    if (!ctx || ctx.state !== 'running') return
    const dest = this.garden ?? this.amb
    for (let k = 0; k < 9; k++) this.birdPhrase(dest, 0.1 + k * 0.38 + Math.random() * 0.3, 1.25)
  }

  /**
   * A great bell far over the river (Monet's Parliament): a deep strike in the music's key, its
   * hum under it, each strike four seconds after the last. `always` is for a sprint's end, which
   * is heard even when the sound is hushed, since it says time is up.
   */
  toll(strikes = 1, always = false) {
    const ctx = always ? this.init() : this.ctx
    if (!ctx) return
    if (always) void ctx.resume().catch(() => {})
    else if (ctx.state !== 'running') return
    // Far off: the top of the bell is lost on the way, and the river gives a little of it back.
    const far = ctx.createBiquadFilter()
    far.type = 'lowpass'
    far.frequency.value = 1500
    const out = ctx.createGain()
    out.gain.value = always ? 0.2 : 0.3
    far.connect(out).connect(always ? ctx.destination : this.amb)
    const echo = ctx.createDelay(1)
    echo.delayTime.value = 0.31
    const back = ctx.createGain()
    back.gain.value = 0.22
    far.connect(echo).connect(back).connect(out)
    let f = this.root / 2
    while (f > 175) f /= 2
    for (let n = 0; n < strikes; n++) {
      const at = ctx.currentTime + 0.05 + n * 4
      // A bell's partials: the hum an octave under the strike note, the minor third that makes
      // it a bell, the fifth, the octave, and two above that go quickly.
      for (const [ratio, amp, len] of [
        [0.5, 0.5, 9],
        [1, 1, 7],
        [1.2, 0.42, 5],
        [1.5, 0.22, 4],
        [2, 0.4, 3.2],
        [2.62, 0.14, 2],
        [4.07, 0.06, 1.1],
      ] as const) {
        const o = ctx.createOscillator()
        o.frequency.value = f * ratio * (1 + (Math.random() - 0.5) * 0.002)
        const g = ctx.createGain()
        g.gain.setValueAtTime(0.0001, at)
        g.gain.linearRampToValueAtTime(amp * 0.5, at + 0.012)
        g.gain.exponentialRampToValueAtTime(0.0001, at + len)
        o.connect(g).connect(far)
        o.start(at)
        o.stop(at + len + 0.1)
      }
    }
  }

  /** An engine lets off steam under the station's roof (Monet's Gare Saint-Lazare): a long hiss. */
  steamBurst() {
    const ctx = this.ctx
    if (!ctx || ctx.state !== 'running') return
    const at = ctx.currentTime + 0.3
    for (const [type, freq, level] of [
      ['highpass', 2600, 0.085],
      ['bandpass', 900, 0.04],
    ] as const) {
      const s = this.noiseSource()
      const f = ctx.createBiquadFilter()
      f.type = type
      f.frequency.value = freq
      const g = ctx.createGain()
      g.gain.setValueAtTime(0.0001, at)
      g.gain.linearRampToValueAtTime(level, at + 0.18)
      g.gain.setTargetAtTime(0.0001, at + 0.9, 1.1)
      s.connect(f).connect(g).connect(this.amb)
      s.start(at)
      s.stop(at + 6)
    }
  }

  /** A tram's bell down the street (After hours): two soft strikes, heard as part of the scene. */
  tramBell() {
    const ctx = this.ctx
    if (!ctx || ctx.state !== 'running') return
    for (const at of [ctx.currentTime + 0.05, ctx.currentTime + 0.42])
      for (const [f, a, d] of [
        [1180, 1, 1.6],
        [2950, 0.35, 0.7],
        [4130, 0.12, 0.4],
      ] as const) {
        const o = ctx.createOscillator()
        o.frequency.value = f
        const g = ctx.createGain()
        g.gain.setValueAtTime(0.0001, at)
        g.gain.linearRampToValueAtTime(0.05 * a, at + 0.004)
        g.gain.exponentialRampToValueAtTime(0.0001, at + d)
        o.connect(g).connect(this.amb)
        o.start(at)
        o.stop(at + d + 0.05)
      }
  }

  /** Where the rails' recordings are: they come with the bought nook, not with the app. */
  setRails(slow?: string, fast?: string) {
    this.railFiles = { slow, fast }
  }

  /** How fast the train is going (Midnight train), 0 to 1: the rails follow it. */
  setTrainSpeed(v: number) {
    this.trainV = v
  }

  /** A spoon rattling in a tea glass (Midnight train), over a rail joint. */
  spoonClink() {
    const ctx = this.ctx
    if (!ctx || ctx.state !== 'running') return
    const hits = Math.random() < 0.4 ? 3 : 2
    for (let k = 0; k < hits; k++) {
      const at = ctx.currentTime + 0.02 + k * (0.075 + Math.random() * 0.03)
      const lift = 1 + (Math.random() - 0.5) * 0.08
      for (const [f, a, d] of [
        [2860, 1, 0.16],
        [4730, 0.5, 0.1],
        [7120, 0.2, 0.06],
      ] as const) {
        const o = ctx.createOscillator()
        o.frequency.value = f * lift
        const g = ctx.createGain()
        g.gain.setValueAtTime(0.0001, at)
        g.gain.linearRampToValueAtTime(0.022 * a * (1 - k * 0.2), at + 0.002)
        g.gain.exponentialRampToValueAtTime(0.0001, at + d)
        o.connect(g).connect(this.amb)
        o.start(at)
        o.stop(at + d + 0.02)
      }
    }
  }

  /** The train's whistle far up the line (Midnight train): a short call, then a long one. */
  trainWhistle() {
    const ctx = this.ctx
    if (!ctx || ctx.state !== 'running') return
    const flt = ctx.createBiquadFilter()
    flt.type = 'lowpass'
    flt.frequency.value = 1100
    flt.connect(this.amb)
    for (const [start, hold] of [
      [0.05, 0.5],
      [0.85, 1.7],
    ] as const) {
      const at = ctx.currentTime + start
      for (const f of [311, 392, 466]) {
        const o = ctx.createOscillator()
        o.type = 'sawtooth'
        o.frequency.setValueAtTime(f * 0.97, at)
        o.frequency.linearRampToValueAtTime(f, at + 0.22)
        const g = ctx.createGain()
        g.gain.setValueAtTime(0.0001, at)
        g.gain.linearRampToValueAtTime(0.016, at + 0.2)
        g.gain.setValueAtTime(0.016, at + hold)
        g.gain.linearRampToValueAtTime(0.0001, at + hold + 0.7)
        o.connect(g).connect(flt)
        o.start(at)
        o.stop(at + hold + 0.75)
      }
    }
  }

  /**
   * The rails under the compartment (Midnight train): the game's two recordings, looped, following
   * how fast the train is going. The fast one comes in as it picks up, and a stopped train is silent.
   */
  private rails(bed: GainNode) {
    const ctx = this.ctx!
    const slowG = ctx.createGain()
    const fastG = ctx.createGain()
    slowG.gain.value = 0.5
    fastG.gain.value = 0
    slowG.connect(bed)
    fastG.connect(bed)
    this.ambNodes.push(slowG, fastG)
    const parts = [
      { rail: RAILS.slow, file: this.railFiles.slow, gain: slowG },
      { rail: RAILS.fast, file: this.railFiles.fast, gain: fastG },
    ]
    const sources: AudioBufferSourceNode[] = []
    for (const { rail, file, gain } of parts) {
      if (!file) continue
      void this.load(file, -20)
        .then(({ buffer }) => {
          // The scene may have changed while it decoded.
          if (!this.ambNodes.includes(bed)) return
          const s = ctx.createBufferSource()
          s.buffer = buffer
          s.loop = true
          s.loopStart = rail.loop[0]
          s.loopEnd = rail.loop[1]
          s.connect(gain)
          s.start(0, rail.loop[0])
          sources.push(s)
          this.ambNodes.push(s)
        })
        .catch(() => {
          // A file that does not decode: the band plays on without the rails.
        })
    }
    // Clearing a timer also clears an interval, so this one ends with the bed like the others.
    this.ambTimers.push(
      setInterval(() => {
        const { level, fast } = railsAt(this.trainV)
        const at = ctx.currentTime
        slowG.gain.setTargetAtTime(0.5 * level * Math.cos((fast * Math.PI) / 2), at, 2.5)
        fastG.gain.setTargetAtTime(0.5 * level * Math.sin((fast * Math.PI) / 2), at, 2.5)
        for (const s of sources) s.playbackRate.setTargetAtTime(0.94 + 0.12 * this.trainV, at, 3)
      }, 500),
    )
  }

  /** The scene's sound bed, crossfaded from the last one. */
  setAmbience(kind: Ambience) {
    const ctx = this.init()
    if (!ctx || kind === this.ambKind) return
    this.ambKind = kind
    const old = this.ambNodes
    const oldTimers = this.ambTimers
    this.ambNodes = []
    this.ambTimers = []
    const at = ctx.currentTime
    for (const n of old)
      if (n instanceof GainNode) {
        n.gain.setTargetAtTime(0, at, 1.2)
      }
    setTimeout(() => {
      oldTimers.forEach(clearTimeout)
      old.forEach((n) => {
        if (n instanceof AudioScheduledSourceNode) n.stop()
        n.disconnect()
      })
    }, 5000)
    this.garden = null
    if (kind === 'none') return
    const bed = ctx.createGain()
    bed.gain.setValueAtTime(0, at)
    bed.gain.setTargetAtTime(1, at, 1.5)
    bed.connect(this.amb)
    this.ambNodes.push(bed)
    const noise = (type: BiquadFilterType, f: number, q: number, level: number) => {
      const s = this.noiseSource()
      const flt = ctx.createBiquadFilter()
      flt.type = type
      flt.frequency.value = f
      flt.Q.value = q
      const g = ctx.createGain()
      g.gain.value = level
      s.connect(flt).connect(g).connect(bed)
      s.start()
      this.ambNodes.push(s, flt, g)
      return { s, flt, g }
    }
    const lfo = (target: AudioParam, rate: number, depth: number) => {
      const o = ctx.createOscillator()
      o.frequency.value = rate
      const d = ctx.createGain()
      d.gain.value = depth
      o.connect(d).connect(target)
      o.start()
      this.ambNodes.push(o, d)
    }
    if (kind === 'train' || kind === 'train-rain') {
      this.rails(bed)
      if (kind === 'train-rain') {
        const hiss = noise('bandpass', 2600, 0.5, 0.09)
        lfo(hiss.g.gain, 0.09, 0.02)
      }
    } else if (kind === 'rain') {
      const hiss = noise('bandpass', 2600, 0.5, 0.18)
      noise('lowpass', 500, 0.7, 0.12)
      lfo(hiss.g.gain, 0.07, 0.04)
      // Drops on leaves and water: short ticks at random.
      const tick = () => {
        const s = this.noiseSource()
        const f = ctx.createBiquadFilter()
        f.type = 'bandpass'
        f.frequency.value = 1800 + Math.random() * 3000
        f.Q.value = 8
        const g = ctx.createGain()
        const t = ctx.currentTime
        g.gain.setValueAtTime(0.12 * Math.random(), t)
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.04)
        s.connect(f).connect(g).connect(bed)
        s.start(t)
        s.stop(t + 0.06)
        this.ambTimers.push(setTimeout(tick, 40 + Math.random() * 160))
      }
      tick()
    } else if (kind === 'wind' || kind === 'water') {
      const body = noise('lowpass', kind === 'wind' ? 420 : 340, 0.8, kind === 'wind' ? 0.3 : 0.22)
      lfo(body.flt.frequency, 0.05, 160)
      lfo(body.g.gain, 0.09, kind === 'wind' ? 0.12 : 0.08)
      if (kind === 'water') {
        // Lapping: low swells at the shore every few seconds.
        const lap = () => {
          const s = this.noiseSource()
          const f = ctx.createBiquadFilter()
          f.type = 'bandpass'
          f.frequency.value = 380 + Math.random() * 300
          f.Q.value = 1.4
          const g = ctx.createGain()
          const t = ctx.currentTime
          g.gain.setValueAtTime(0, t)
          g.gain.linearRampToValueAtTime(0.1 + Math.random() * 0.08, t + 0.5)
          g.gain.linearRampToValueAtTime(0, t + 1.6)
          s.connect(f).connect(g).connect(bed)
          s.start(t)
          s.stop(t + 1.8)
          this.ambTimers.push(setTimeout(lap, 1800 + Math.random() * 3500))
        }
        lap()
      }
    } else if (kind === 'hum') {
      // A machine room: fans, the mains under them, and a disk seeking now and then.
      const fans = noise('lowpass', 900, 0.5, 0.2)
      noise('bandpass', 230, 2, 0.07)
      lfo(fans.g.gain, 0.03, 0.03)
      for (const [f, a] of [
        [50, 0.012],
        [100, 0.008],
        [150, 0.004],
      ] as const) {
        const o = ctx.createOscillator()
        o.frequency.value = f
        const g = ctx.createGain()
        g.gain.value = a
        o.connect(g).connect(bed)
        o.start()
        this.ambNodes.push(o, g)
      }
      const seek = () => {
        const t = ctx.currentTime
        const n = 2 + Math.floor(Math.random() * 5)
        for (let k = 0; k < n; k++) {
          const s = this.noiseSource()
          const f = ctx.createBiquadFilter()
          f.type = 'bandpass'
          f.frequency.value = 2600 + Math.random() * 1400
          f.Q.value = 6
          const g = ctx.createGain()
          const at = t + k * (0.03 + Math.random() * 0.05)
          g.gain.setValueAtTime(0.05 * Math.random() + 0.02, at)
          g.gain.exponentialRampToValueAtTime(0.0001, at + 0.012)
          s.connect(f).connect(g).connect(bed)
          s.start(at)
          s.stop(at + 0.03)
        }
        this.ambTimers.push(setTimeout(seek, 700 + Math.random() * 5000))
      }
      seek()
    } else if (kind === 'garden') {
      // A garden by day: leaves in a light wind, birds now and then, a bee passing.
      const leaves = noise('bandpass', 1400, 0.6, 0.07)
      noise('lowpass', 380, 0.7, 0.1)
      lfo(leaves.g.gain, 0.11, 0.04)
      // Birds sing while the writing goes, more of them while it runs; half a minute after the
      // last key they have gone quiet, and the first key brings one back (key()).
      this.garden = bed
      this.keyAt = Math.max(this.keyAt, ctx.currentTime)
      const bird = () => {
        const idle = ctx.currentTime - this.keyAt
        if (idle < BIRDS_QUIET) this.birdPhrase(bed)
        const gap = idle < 8 ? 1800 + Math.random() * 4200 : 2500 + Math.random() * 7000
        this.ambTimers.push(setTimeout(bird, gap))
      }
      bird()
      const bee = () => {
        const t = ctx.currentTime
        const o = ctx.createOscillator()
        o.type = 'sawtooth'
        o.frequency.value = 190 + Math.random() * 40
        const f = ctx.createBiquadFilter()
        f.type = 'bandpass'
        f.frequency.value = 400
        f.Q.value = 2
        const g = ctx.createGain()
        const pan = ctx.createStereoPanner?.()
        g.gain.setValueAtTime(0, t)
        g.gain.linearRampToValueAtTime(0.006, t + 1.2)
        g.gain.linearRampToValueAtTime(0, t + 3)
        if (pan) {
          pan.pan.setValueAtTime(-0.8, t)
          pan.pan.linearRampToValueAtTime(0.8, t + 3)
          o.connect(f).connect(g).connect(pan).connect(bed)
        } else o.connect(f).connect(g).connect(bed)
        o.start(t)
        o.stop(t + 3.1)
        this.ambTimers.push(setTimeout(bee, 14000 + Math.random() * 20000))
      }
      this.ambTimers.push(setTimeout(bee, 6000))
    } else if (kind === 'city' || kind === 'station') {
      // A city far off: a low rumble; by the river, water at the embankment and a far bell; under
      // the station's roof, steam let off now and then and the slow beat of an engine.
      const rumble = noise('lowpass', 160, 0.7, 0.22)
      lfo(rumble.g.gain, 0.04, 0.05)
      noise('bandpass', 700, 0.6, 0.03)
      if (kind === 'city') {
        const bell = () => {
          const t = ctx.currentTime
          for (const [k, a] of [
            [1, 0.02],
            [2.76, 0.008],
            [5.4, 0.004],
          ] as const) {
            const o = ctx.createOscillator()
            o.frequency.value = 392 * k
            const g = ctx.createGain()
            g.gain.setValueAtTime(0, t)
            g.gain.linearRampToValueAtTime(a, t + 0.01)
            g.gain.exponentialRampToValueAtTime(0.0001, t + 4)
            o.connect(g).connect(bed)
            o.start(t)
            o.stop(t + 4.1)
          }
          this.ambTimers.push(setTimeout(bell, 25000 + Math.random() * 30000))
        }
        this.ambTimers.push(setTimeout(bell, 8000))
        const lap = () => {
          const s = this.noiseSource()
          const f = ctx.createBiquadFilter()
          f.type = 'bandpass'
          f.frequency.value = 300 + Math.random() * 200
          f.Q.value = 1.2
          const g = ctx.createGain()
          const t = ctx.currentTime
          g.gain.setValueAtTime(0, t)
          g.gain.linearRampToValueAtTime(0.06, t + 0.6)
          g.gain.linearRampToValueAtTime(0, t + 1.8)
          s.connect(f).connect(g).connect(bed)
          s.start(t)
          s.stop(t + 2)
          this.ambTimers.push(setTimeout(lap, 2500 + Math.random() * 4000))
        }
        lap()
      } else {
        const steam = () => {
          const t = ctx.currentTime
          const s = this.noiseSource()
          const f = ctx.createBiquadFilter()
          f.type = 'highpass'
          f.frequency.value = 2500
          const g = ctx.createGain()
          const len = 1.5 + Math.random() * 2.5
          g.gain.setValueAtTime(0, t)
          g.gain.linearRampToValueAtTime(0.05, t + 0.15)
          g.gain.linearRampToValueAtTime(0, t + len)
          s.connect(f).connect(g).connect(bed)
          s.start(t)
          s.stop(t + len + 0.1)
          this.ambTimers.push(setTimeout(steam, 9000 + Math.random() * 16000))
        }
        this.ambTimers.push(setTimeout(steam, 3000))
        // An engine at rest, breathing slowly.
        const chuff = () => {
          const t = ctx.currentTime
          for (let k = 0; k < 4; k++) {
            const s = this.noiseSource()
            const f = ctx.createBiquadFilter()
            f.type = 'bandpass'
            f.frequency.value = 500
            f.Q.value = 0.8
            const g = ctx.createGain()
            const at = t + k * 0.55
            g.gain.setValueAtTime(0, at)
            g.gain.linearRampToValueAtTime(0.035, at + 0.05)
            g.gain.exponentialRampToValueAtTime(0.0001, at + 0.45)
            s.connect(f).connect(g).connect(bed)
            s.start(at)
            s.stop(at + 0.5)
          }
          this.ambTimers.push(setTimeout(chuff, 20000 + Math.random() * 25000))
        }
        this.ambTimers.push(setTimeout(chuff, 12000))
      }
    } else if (kind === 'night') {
      noise('lowpass', 300, 0.7, 0.14)
      // Crickets far off: soft pulses of a high tone, in little groups.
      const chirp = () => {
        const t = ctx.currentTime
        const f = 4200 + Math.random() * 500
        const pan = ctx.createStereoPanner?.()
        const dest: AudioNode = pan ?? bed
        if (pan) {
          pan.pan.value = Math.random() * 1.6 - 0.8
          pan.connect(bed)
        }
        for (let k = 0; k < 3; k++) {
          const o = ctx.createOscillator()
          o.frequency.value = f
          const g = ctx.createGain()
          const s0 = t + k * 0.06
          g.gain.setValueAtTime(0, s0)
          g.gain.linearRampToValueAtTime(0.012, s0 + 0.01)
          g.gain.linearRampToValueAtTime(0, s0 + 0.04)
          o.connect(g).connect(dest)
          o.start(s0)
          o.stop(s0 + 0.05)
        }
        this.ambTimers.push(setTimeout(chirp, 400 + Math.random() * 1400))
      }
      chirp()
    }
  }

  close() {
    this.ambTimers.forEach(clearTimeout)
    void this.ctx?.close().catch(() => {})
    this.ctx = null
    this.playing = null
    this.buffers.clear()
    this.ambKind = 'none'
  }
}
