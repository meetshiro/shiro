import type { Chord } from './audio'

// Live music for the Hacker and Synthwave nooks: a small synth band played in the app instead of a recorded
// file, so it costs nothing to download and plays offline. It follows the writing: with no keys it
// is a pad, a slow bass and a few notes of arpeggio; as the typing heats up the filters open, the
// arpeggio fills in, hats and then a soft kick and clap come in; when the writer stops it all
// settles back. Tracks are scores (tempo, chords, which parts play), so tuned key sounds follow
// their chords like they follow a recorded track's.

/** A live track's file is `live:<id>`. */
export const LIVE_PREFIX = 'live:'
export const isLive = (file: string) => file.startsWith(LIVE_PREFIX)

export interface LiveScore {
  id: string
  bpm: number
  /** The chords, two bars each, as pitch classes (0 = C), root first. */
  chords: number[][]
  /** The octave the bass plays the root in (MIDI octave, 2 = C2). */
  bassOctave: number
  /** Kick and clap come in with the heat (hats always may). */
  drums: boolean
  /** The arpeggio's steps through the chord, -1 for a rest. */
  arp: number[]
  /** How bright the whole thing is, 0 to 1. */
  bright: number
  /** What makes a station its own: the Synthwave nook's radio (builtIn.ts). */
  style?: LiveStyle
  /**
   * A five-note scale a line is picked from over the chords, as pitch classes, its tonic first and
   * rising: the koto's strings, in Blue hour's tunes. The arpeggio's steps then count up this
   * scale (5 is the tonic an octave up) instead of through the chord.
   */
  scale?: number[]
}

export interface LiveStyle {
  /** A big gated-reverb snare on two and four instead of the clap. */
  gated?: boolean
  /** The pads duck under each beat, as if side-chained to the kick. */
  pump?: boolean
  /** A saw lead once the writing runs hot: chord degrees per sixteenth, -1 for a rest. */
  lead?: number[]
  /** The bass rolls in sixteenths, octaves leaping. */
  bass16?: boolean
  /** The bass goes through a distortion. */
  drive?: boolean
  /** Everything through a soft low-pass with a tape wobble. */
  haze?: boolean
  /** The Mist nook's music: soft pads, a deep sub on each chord, sparse piano, no drums, no lead. */
  ambient?: boolean
  /**
   * The After hours nook's lofi: an electric piano on a worn tape, a round bass, a brushed kit on a
   * lazy swing and a record's crackle under it all. The kit comes in with the typing; after a long
   * pause the needle lifts and only the crackle is left, until the next key drops it again.
   */
  lofi?: boolean
  /**
   * Midnight train's way of playing that band: straight and clean, no record and no worn tape. A felt
   * piano in place of the electric one, and a rail joint's two soft ticks in place of the hats.
   */
  rails?: boolean
  /**
   * Blue hour's way of playing that band: the same electric piano, bass, brushed kit and worn
   * record, with a koto picking a line out of the score's five-note scale in place of the piano's
   * top notes, a run down its strings at the end of some phrases, and now and then one long note
   * from a bamboo flute, far off.
   */
  koto?: boolean
}

/** Where a bar's rail joints fall, in sixteenths: ta-tak, and again halfway. */
export const RAIL_TICKS = [0, 1, 8, 9]

export const LIVE_SCORES: Record<string, LiveScore> = {
  'night-shift': {
    id: 'night-shift',
    bpm: 92,
    // A minor: Am, F, C, G.
    chords: [
      [9, 0, 4],
      [5, 9, 0],
      [0, 4, 7],
      [7, 11, 2],
    ],
    bassOctave: 2,
    drums: true,
    arp: [0, 1, 2, 3, 2, 1, 0, -1, 0, 2, 4, 2, 3, 1, 2, -1],
    bright: 0.5,
  },
  'cold-boot': {
    id: 'cold-boot',
    bpm: 74,
    // D dorian: Dm9, Bbmaj7, F, C.
    chords: [
      [2, 5, 9, 0],
      [10, 2, 5, 9],
      [5, 9, 0, 4],
      [0, 4, 7, 11],
    ],
    bassOctave: 2,
    drums: false,
    arp: [0, -1, 2, -1, 4, -1, 3, -1, 1, -1, 5, -1, 2, -1, -1, -1],
    bright: 0.35,
  },
  // The Synthwave radio: four stations.
  dreamwave: {
    id: 'dreamwave',
    bpm: 84,
    // Eb major: Ebmaj7, Cm7, Abmaj7, Bb.
    chords: [
      [3, 7, 10, 2],
      [0, 3, 7, 10],
      [8, 0, 3, 7],
      [10, 2, 5],
    ],
    bassOctave: 2,
    drums: true,
    arp: [0, 2, 1, 3, 2, 1, 0, -1, 0, 2, 4, 3, 2, -1, 1, -1],
    bright: 0.6,
    style: {
      gated: true,
      pump: true,
      lead: [4, -1, -1, 3, -1, -1, 2, -1, -1, -1, 1, -1, 2, -1, -1, -1],
    },
  },
  outrun: {
    id: 'outrun',
    bpm: 110,
    // A minor: Am, F, G, Em.
    chords: [
      [9, 0, 4],
      [5, 9, 0],
      [7, 11, 2],
      [4, 7, 11],
    ],
    bassOctave: 2,
    drums: true,
    arp: [0, 1, 2, 1, 3, 2, 1, -1, 0, 1, 2, 4, 3, 2, 1, -1],
    bright: 0.65,
    style: {
      gated: true,
      pump: true,
      bass16: true,
      lead: [3, -1, 4, -1, 5, -1, -1, 4, 3, -1, 2, -1, 3, -1, -1, -1],
    },
  },
  darksynth: {
    id: 'darksynth',
    bpm: 100,
    // C minor: Cm, Ab, Fm, G.
    chords: [
      [0, 3, 7],
      [8, 0, 3],
      [5, 8, 0],
      [7, 11, 2],
    ],
    bassOctave: 1,
    drums: true,
    arp: [0, -1, 1, 0, 2, -1, 1, 0, 0, -1, 1, 0, 3, -1, 2, 1],
    bright: 0.4,
    style: {
      gated: true,
      bass16: true,
      drive: true,
      lead: [3, -1, -1, -1, 2, -1, -1, -1, 3, -1, 4, -1, 2, -1, -1, -1],
    },
  },
  chillwave: {
    id: 'chillwave',
    bpm: 78,
    // D major: Dmaj7, Bm7, Gmaj7, A.
    chords: [
      [2, 6, 9, 1],
      [11, 2, 6, 9],
      [7, 11, 2, 6],
      [9, 1, 4],
    ],
    bassOctave: 2,
    drums: true,
    arp: [0, -1, 2, -1, 1, -1, 3, -1, 0, -1, 2, -1, 4, -1, -1, -1],
    bright: 0.4,
    style: { pump: true, haze: true },
  },
  // Mist: two slow scores, nearly still. The writing only lets a few more piano notes through.
  'low-cloud': {
    id: 'low-cloud',
    bpm: 60,
    // D major: Dmaj9, Bm7, Gmaj7, Aadd9.
    chords: [
      [2, 6, 9, 1, 4],
      [11, 2, 6, 9],
      [7, 11, 2, 6],
      [9, 1, 4, 11],
    ],
    bassOctave: 1,
    drums: false,
    arp: [2, -1, -1, -1, 4, -1, -1, 3, -1, -1, 1, -1, -1, -1, -1, -1],
    bright: 0.2,
    style: { ambient: true },
  },
  thaw: {
    id: 'thaw',
    bpm: 54,
    // F lydian: Fmaj7, G/F, Am7, Cmaj7.
    chords: [
      [5, 9, 0, 4],
      [5, 7, 11, 2],
      [9, 0, 4, 7],
      [0, 4, 7, 11],
    ],
    bassOctave: 1,
    drums: false,
    arp: [3, -1, -1, 2, -1, -1, -1, -1, 4, -1, -1, -1, 1, -1, -1, -1],
    bright: 0.25,
    style: { ambient: true },
  },
  // Far waters: two slow scores for a boat that is in no hurry.
  'far-waters': {
    id: 'far-waters',
    bpm: 58,
    // A major: Amaj9, F#m7, Dmaj7, Eadd9.
    chords: [
      [9, 1, 4, 8, 11],
      [6, 9, 1, 4],
      [2, 6, 9, 1],
      [4, 8, 11, 6],
    ],
    bassOctave: 1,
    drums: false,
    arp: [1, -1, -1, -1, 3, -1, -1, -1, 2, -1, -1, 4, -1, -1, -1, -1],
    bright: 0.28,
    style: { ambient: true },
  },
  'by-lantern': {
    id: 'by-lantern',
    bpm: 52,
    // Eb major: Ebmaj9, Cm7, Abmaj7, Bbadd9.
    chords: [
      [3, 7, 10, 2, 5],
      [0, 3, 7, 10],
      [8, 0, 3, 7],
      [10, 2, 5, 0],
    ],
    bassOctave: 1,
    drums: false,
    arp: [-1, -1, 2, -1, -1, -1, 4, -1, -1, 1, -1, -1, 3, -1, -1, -1],
    bright: 0.18,
    style: { ambient: true },
  },
  // After hours: four lofi tunes, one for each part of the night.
  'last-tram': {
    id: 'last-tram',
    bpm: 74,
    // C major: Fmaj9, Em7, Dm9, Cmaj7.
    chords: [
      [5, 9, 0, 4, 7],
      [4, 7, 11, 2],
      [2, 5, 9, 0, 4],
      [0, 4, 7, 11],
    ],
    bassOctave: 2,
    drums: true,
    arp: [-1, -1, -1, 3, -1, -1, 2, -1, -1, -1, -1, -1, -1, -1, 4, -1],
    bright: 0.4,
    style: { lofi: true },
  },
  'spin-cycle': {
    id: 'spin-cycle',
    bpm: 72,
    // C major: Dm9, G13, Cmaj9, Am9.
    chords: [
      [2, 5, 9, 0, 4],
      [7, 11, 5, 9, 4],
      [0, 4, 7, 11, 2],
      [9, 0, 4, 7, 11],
    ],
    bassOctave: 2,
    drums: true,
    arp: [-1, -1, -1, -1, -1, -1, 3, -1, -1, -1, 2, -1, -1, -1, -1, 4],
    bright: 0.35,
    style: { lofi: true },
  },
  'small-hours': {
    id: 'small-hours',
    bpm: 68,
    // E flat major: Ebmaj7, Cm9, Abmaj7, Bb6.
    chords: [
      [3, 7, 10, 2],
      [0, 3, 7, 10, 2],
      [8, 0, 3, 7],
      [10, 2, 5, 7],
    ],
    bassOctave: 2,
    drums: true,
    arp: [-1, -1, 2, -1, -1, -1, -1, -1, -1, 3, -1, -1, -1, -1, -1, -1],
    bright: 0.3,
    style: { lofi: true },
  },
  'dawn-bell': {
    id: 'dawn-bell',
    bpm: 70,
    // G major: Gmaj7, Bm7, Em9, Cmaj9.
    chords: [
      [7, 11, 2, 6],
      [11, 2, 6, 9],
      [4, 7, 11, 2, 6],
      [0, 4, 7, 11, 2],
    ],
    bassOctave: 2,
    drums: true,
    arp: [-1, -1, -1, -1, 3, -1, -1, -1, -1, -1, -1, 2, -1, -1, -1, -1],
    bright: 0.45,
    style: { lofi: true },
  },
  // Blue hour: four lofi tunes with a koto over them, each on one of the koto's old tunings.
  tasogare: {
    id: 'tasogare',
    bpm: 72,
    // A minor: Am9, Fmaj7, Dm9, Em7. The koto in hirajoshi: A B C E F.
    chords: [
      [9, 0, 4, 7, 11],
      [5, 9, 0, 4],
      [2, 5, 9, 0, 4],
      [4, 7, 11, 2],
    ],
    scale: [9, 11, 0, 4, 5],
    bassOctave: 2,
    drums: true,
    arp: [-1, -1, 5, -1, -1, 4, -1, 3, -1, -1, -1, -1, 2, -1, 3, -1],
    bright: 0.36,
    style: { lofi: true, koto: true },
  },
  hotaru: {
    id: 'hotaru',
    bpm: 78,
    // G major: Gmaj9, Em9, Cmaj7, D6. The koto in the yo scale: D E G A B.
    chords: [
      [7, 11, 2, 6, 9],
      [4, 7, 11, 2, 6],
      [0, 4, 7, 11],
      [2, 6, 9, 11],
    ],
    scale: [2, 4, 7, 9, 11],
    bassOctave: 2,
    drums: true,
    arp: [7, -1, -1, 6, -1, -1, 5, -1, -1, -1, 3, -1, -1, 4, -1, -1],
    bright: 0.42,
    style: { lofi: true, koto: true },
  },
  kaerimichi: {
    id: 'kaerimichi',
    bpm: 68,
    // C major: Dm9, G7, Cmaj9, Am7. The koto in kumoi: D E F A B.
    chords: [
      [2, 5, 9, 0, 4],
      [7, 11, 2, 5],
      [0, 4, 7, 11, 2],
      [9, 0, 4, 7],
    ],
    scale: [2, 4, 5, 9, 11],
    bassOctave: 2,
    drums: true,
    arp: [-1, -1, -1, 3, -1, 4, -1, -1, 5, -1, -1, -1, -1, 4, -1, 2],
    bright: 0.34,
    style: { lofi: true, koto: true },
  },
  yoimachi: {
    id: 'yoimachi',
    bpm: 62,
    // A minor, from its sixth: Fmaj7, Em7, Dm9, Am9. The koto in the in-sen scale: E F A B D.
    chords: [
      [5, 9, 0, 4],
      [4, 7, 11, 2],
      [2, 5, 9, 0, 4],
      [9, 0, 4, 7, 11],
    ],
    scale: [4, 5, 9, 11, 2],
    bassOctave: 2,
    drums: true,
    arp: [-1, -1, -1, -1, 4, -1, -1, 3, -1, -1, 2, -1, -1, -1, -1, 1],
    bright: 0.3,
    style: { lofi: true, koto: true },
  },
  // Midnight train: four slower tunes, on a felt piano over the rails' beat, named after the game's
  // playlist.
  'midnight-whisper': {
    id: 'midnight-whisper',
    bpm: 66,
    // A minor: Am9, Fmaj7, Dm9, E7.
    chords: [
      [9, 0, 4, 7, 11],
      [5, 9, 0, 4],
      [2, 5, 9, 0, 4],
      [4, 8, 11, 2],
    ],
    bassOctave: 2,
    drums: true,
    arp: [-1, -1, 4, -1, -1, -1, -1, 2, -1, -1, -1, -1, 3, -1, -1, -1],
    bright: 0.3,
    style: { lofi: true, rails: true },
  },
  'lucid-drift': {
    id: 'lucid-drift',
    bpm: 70,
    // F major: Fmaj9, Am7, Bbmaj7, C9.
    chords: [
      [5, 9, 0, 4, 7],
      [9, 0, 4, 7],
      [10, 2, 5, 9],
      [0, 4, 7, 10, 2],
    ],
    bassOctave: 2,
    drums: true,
    arp: [-1, -1, -1, 2, -1, -1, 3, -1, -1, -1, -1, -1, -1, 4, -1, -1],
    bright: 0.38,
    style: { lofi: true, rails: true },
  },
  'starlight-snooze': {
    id: 'starlight-snooze',
    bpm: 62,
    // D major: Dmaj9, F#m7, Bm9, Gmaj7.
    chords: [
      [2, 6, 9, 1, 4],
      [6, 9, 1, 4],
      [11, 2, 6, 9, 1],
      [7, 11, 2, 6],
    ],
    bassOctave: 2,
    drums: true,
    arp: [-1, -1, -1, -1, -1, 3, -1, -1, -1, -1, 2, -1, -1, -1, -1, -1],
    bright: 0.28,
    style: { lofi: true, rails: true },
  },
  'dawn-awakening': {
    id: 'dawn-awakening',
    bpm: 72,
    // B flat major: Bbmaj7, Gm9, Ebmaj9, F6.
    chords: [
      [10, 2, 5, 9],
      [7, 10, 2, 5, 9],
      [3, 7, 10, 2, 5],
      [5, 9, 0, 2],
    ],
    bassOctave: 2,
    drums: true,
    arp: [-1, -1, 3, -1, -1, -1, -1, -1, 2, -1, -1, 4, -1, -1, -1, -1],
    bright: 0.46,
    style: { lofi: true, rails: true },
  },
}

const hz = (midi: number) => 440 * Math.pow(2, (midi - 69) / 12)
/** How a koto's phrase moves from bar to bar, in strings: up one, home, down one, home. */
const KOTO_PHRASE = [0, 1, 0, -1, 0, 2, 0, -1]

/**
 * The note `degree` strings up a five-note scale (pitch classes, tonic first and rising), as a MIDI
 * note: degree 0 is the tonic between G3 and F#4, 5 the tonic above it.
 */
export function scaleNote(scale: number[], degree: number): number {
  const n = scale.length
  const octave = Math.floor(degree / n)
  const tonic = scale[0]!
  const pc = scale[((degree % n) + n) % n]!
  return 55 + ((tonic - 7 + 12) % 12) + ((pc - tonic + 12) % 12) + 12 * octave
}
const STEPS_PER_CHORD = 32

/** Where in a score a step falls: which chord, and that chord's notes. */
export function chordOfStep(score: LiveScore, step: number): number[] {
  const n = score.chords.length
  return score.chords[Math.floor(step / STEPS_PER_CHORD) % n]!
}

/** Which parts play at a given heat (0 to 1): the band grows as the writing heats up. */
export function partsAt(score: LiveScore, heat: number) {
  return {
    hats: heat > 0.2 ? (heat > 0.6 ? 16 : 8) : 0,
    kick: score.drums && heat > 0.3,
    fourFloor: score.drums && heat > 0.6,
    clap: score.drums && heat > 0.45,
    /** The share of arpeggio steps that sound. */
    arp: 0.25 + heat * 0.75,
    /** The bass plays the bar's ones, then eighths. */
    bassEighths: heat > 0.35,
  }
}

export class LiveSet {
  private out: GainNode
  private timer: ReturnType<typeof setInterval> | null = null
  private step = 0
  private next = 0
  private started = 0
  private pad: { stop: (at: number) => void } | null = null
  private delay: DelayNode
  private verb: ConvolverNode
  /** The pads, ducking under the beat on stations that pump. */
  private padBus: GainNode
  private dist: WaveShaperNode | null = null
  /** Lofi: everything but the crackle, so the needle can lift off it. */
  private band: GainNode | null = null
  private wow: OscillatorNode | null = null
  private wowDepth: GainNode | null = null
  private crackle: AudioBufferSourceNode | null = null
  /** Lofi: when the typing was last warm, and whether the needle is up. */
  private warmAt = 0
  private lifted = false

  constructor(
    private ctx: AudioContext,
    dest: AudioNode,
    private score: LiveScore,
    private heat: () => number,
    private noise: () => AudioBuffer,
  ) {
    this.out = ctx.createGain()
    this.out.gain.value = 0
    const st = score.style ?? {}
    if (st.haze) {
      // Chillwave: a worn tape, dull at the top and drifting in pitch through the pad.
      const lp = ctx.createBiquadFilter()
      lp.type = 'lowpass'
      lp.frequency.value = 2600
      this.out.connect(lp).connect(dest)
    } else this.out.connect(dest)
    this.padBus = ctx.createGain()
    this.padBus.connect(this.out)
    if (st.drive) {
      this.dist = ctx.createWaveShaper()
      const n = 1024
      const curve = new Float32Array(n)
      for (let i = 0; i < n; i++) {
        const x = (i / (n - 1)) * 2 - 1
        curve[i] = Math.tanh(x * 3.2)
      }
      this.dist.curve = curve
      const g = ctx.createGain()
      g.gain.value = 0.6
      this.dist.connect(g).connect(this.out)
    }
    // A dotted-eighth echo for the arpeggio, and a dark room for everything.
    this.delay = ctx.createDelay(2)
    this.delay.delayTime.value = (60 / score.bpm) * 0.75
    const fb = ctx.createGain()
    fb.gain.value = 0.38
    const tone = ctx.createBiquadFilter()
    tone.type = 'lowpass'
    tone.frequency.value = 2400
    this.delay.connect(tone).connect(fb).connect(this.delay)
    const wet = ctx.createGain()
    wet.gain.value = 0.45
    tone.connect(wet).connect(this.out)
    this.verb = ctx.createConvolver()
    this.verb.buffer = this.impulse(2.8)
    const vg = ctx.createGain()
    vg.gain.value = 0.32
    this.verb.connect(vg).connect(this.out)
    if (st.lofi) this.lofiSetup()
  }

  private impulse(seconds: number): AudioBuffer {
    const ctx = this.ctx
    const len = Math.round(ctx.sampleRate * seconds)
    const b = ctx.createBuffer(2, len, ctx.sampleRate)
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c)
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3)
    }
    return b
  }

  /** Fades in over `fade` seconds and starts the band. */
  start(fade: number, level: number) {
    const now = this.ctx.currentTime
    this.out.gain.setValueAtTime(0, now)
    this.out.gain.linearRampToValueAtTime(level, now + fade)
    this.started = now + 0.05
    this.warmAt = this.started
    this.next = this.started
    this.step = 0
    this.timer = setInterval(() => this.schedule(), 25)
    this.schedule()
  }

  /** Fades out from `at` and lets go of everything after. */
  stop(at: number, fade: number) {
    const g = this.out.gain
    g.cancelScheduledValues(at)
    g.setValueAtTime(g.value, at)
    g.linearRampToValueAtTime(0, at + fade)
    setTimeout(
      () => {
        if (this.timer) clearInterval(this.timer)
        this.timer = null
        this.pad?.stop(this.ctx.currentTime)
        this.wow?.stop()
        this.crackle?.stop()
        this.out.disconnect()
      },
      (fade + 0.5) * 1000,
    )
  }

  /** The chord sounding now, for tuned key sounds. */
  chordNow(): Chord | null {
    const sixteenth = 60 / this.score.bpm / 4
    const step = Math.max(0, Math.floor((this.ctx.currentTime - this.started) / sixteenth))
    return { at: 0, notes: chordOfStep(this.score, step) }
  }

  private schedule() {
    const ctx = this.ctx
    // A suspended context (focus closed) holds its clock still, so nothing piles up meanwhile.
    const sixteenth = 60 / this.score.bpm / 4
    while (this.next < ctx.currentTime + 0.15) {
      this.play(this.step, this.next, sixteenth)
      this.step++
      this.next += sixteenth
    }
  }

  private play(step: number, at: number, len: number) {
    const s = this.score
    const heat = this.heat()
    const parts = partsAt(s, heat)
    const chord = chordOfStep(s, step)
    const inChord = step % STEPS_PER_CHORD
    const inBar = step % 16
    const root = chord[0]!
    const st = s.style ?? {}
    if (st.lofi) return this.lofiPlay(step, at, len, heat, chord)
    if (inChord === 0) this.padChord(chord, at, len * STEPS_PER_CHORD, heat)
    if (st.ambient) {
      // A sub under each chord, and now and then a piano note: more of them while the writing runs.
      if (inChord === 0) this.sub(hz(12 * (s.bassOctave + 1) + root), at, len * STEPS_PER_CHORD)
      const a = s.arp[inBar]!
      if (a >= 0 && Math.random() < 0.35 + heat * 0.45) {
        const pc = chord[a % chord.length]!
        this.piano(hz(72 + pc + 12 * Math.floor(a / chord.length) - (pc > 7 ? 12 : 0)), at)
      }
      return
    }
    // Bass: the root on the bar's one (and three), eighths once the writing runs; on the stations
    // that roll, sixteenths leaping an octave on the off-beats.
    const midi = 12 * (s.bassOctave + 1) + root
    if (st.bass16 && heat > 0.3)
      this.bass(hz(midi + (inBar % 2 ? 12 : 0)), at, len * 0.9, inBar % 4 ? 0.6 : 0.9, heat)
    else if (inBar === 0 || inBar === 8 || (parts.bassEighths && inBar % 2 === 0))
      this.bass(hz(midi), at, inBar % 8 === 0 ? len * 3.5 : len * 1.6, inBar === 0 ? 1 : 0.7, heat)
    // The pads duck on each beat.
    if (st.pump && inBar % 4 === 0) {
      const g = this.padBus.gain
      g.setValueAtTime(parts.kick ? 0.25 : 0.55, at)
      g.setTargetAtTime(1, at + 0.03, len * 1.2)
    }
    // The lead comes in once the writing runs hot.
    const ld = st.lead?.[inBar] ?? -1
    if (ld >= 0 && heat > 0.55) {
      const pc = chord[ld % chord.length]!
      this.lead(
        hz(72 + pc + 12 * Math.floor(ld / chord.length) - (pc > 7 ? 12 : 0)),
        at,
        len * 2.6,
        heat,
      )
    }
    // Arpeggio: up through the chord over two octaves, more steps sounding as the heat rises.
    const a = s.arp[inBar]!
    if (a >= 0 && Math.random() < parts.arp) {
      const pc = chord[a % chord.length]!
      const midi = 60 + 12 + pc + 12 * Math.floor(a / chord.length) - (pc > 7 ? 12 : 0)
      this.pluck(hz(midi), at, len * 1.8, heat)
    }
    if (parts.hats && inBar % (16 / parts.hats) === 0) this.hat(at, inBar % 4 === 2 ? 1 : 0.55)
    if (parts.kick && (inBar === 0 || inBar === 8 || (parts.fourFloor && inBar % 4 === 0)))
      this.kick(at)
    if (parts.clap && (inBar === 4 || inBar === 12)) {
      if (st.gated) this.snare(at)
      else this.clap(at)
    }
  }

  private env(g: AudioParam, at: number, peak: number, attack: number, decay: number) {
    g.setValueAtTime(0.0001, at)
    g.linearRampToValueAtTime(peak, at + attack)
    g.exponentialRampToValueAtTime(0.0001, at + attack + decay)
  }

  private padChord(chord: number[], at: number, dur: number, heat: number) {
    const ctx = this.ctx
    const old = this.pad
    const g = ctx.createGain()
    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.value =
      500 + this.score.bright * 600 + heat * (this.score.style?.ambient ? 400 : 1600)
    lp.Q.value = 0.8
    // The filter breathes slowly over the chord.
    lp.frequency.setTargetAtTime(lp.frequency.value * 1.5, at, dur / 3)
    g.gain.setValueAtTime(0.0001, at)
    g.gain.linearRampToValueAtTime(0.05, at + 1.6)
    lp.connect(g)
    g.connect(this.padBus)
    g.connect(this.verb)
    const oscs: OscillatorNode[] = []
    // A worn tape: the pad's pitch drifts slowly.
    const wob = this.score.style?.haze ? ctx.createOscillator() : null
    const depth = ctx.createGain()
    if (wob) {
      wob.frequency.value = 0.35
      depth.gain.value = 9
      wob.connect(depth)
      wob.start(at)
    }
    chord.forEach((pc, i) => {
      const midi = 48 + pc + (i > 0 && pc < chord[0]! ? 12 : 0)
      for (const det of [-7, 6]) {
        const o = ctx.createOscillator()
        o.type = this.score.style?.ambient ? 'triangle' : 'sawtooth'
        o.frequency.value = hz(midi)
        o.detune.value = det
        if (wob) depth.connect(o.detune)
        o.connect(lp)
        o.start(at)
        oscs.push(o)
      }
    })
    old?.stop(at)
    this.pad = {
      stop: (when: number) => {
        g.gain.cancelScheduledValues(when)
        g.gain.setTargetAtTime(0, when, 0.8)
        oscs.forEach((o) => o.stop(when + 5))
        wob?.stop(when + 5)
        setTimeout(() => g.disconnect(), (when - ctx.currentTime + 6) * 1000)
      },
    }
  }

  private bass(f: number, at: number, dur: number, amp: number, heat: number) {
    const ctx = this.ctx
    const o = ctx.createOscillator()
    o.type = 'sawtooth'
    o.frequency.value = f
    const sub = ctx.createOscillator()
    sub.frequency.value = f / 2
    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.Q.value = 6
    lp.frequency.setValueAtTime(260 + heat * 700, at)
    lp.frequency.exponentialRampToValueAtTime(120, at + dur)
    const g = ctx.createGain()
    this.env(g.gain, at, 0.11 * amp, 0.008, dur)
    const sg = ctx.createGain()
    this.env(sg.gain, at, 0.12 * amp, 0.01, dur)
    o.connect(lp)
      .connect(g)
      .connect(this.dist ?? this.out)
    sub.connect(sg).connect(this.out)
    for (const x of [o, sub]) {
      x.start(at)
      x.stop(at + dur + 0.1)
    }
  }

  /** A deep sine under a whole chord, swelling in and out. */
  private sub(f: number, at: number, dur: number) {
    const ctx = this.ctx
    const o = ctx.createOscillator()
    o.frequency.value = f
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, at)
    g.gain.linearRampToValueAtTime(0.05, at + dur * 0.3)
    g.gain.linearRampToValueAtTime(0.0001, at + dur)
    o.connect(g).connect(this.out)
    o.start(at)
    o.stop(at + dur + 0.1)
  }

  /** A soft felt piano: a sine and its octave, struck gently, ringing out into the room. */
  private piano(f: number, at: number) {
    const ctx = this.ctx
    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.value = 1800
    const g = ctx.createGain()
    this.env(g.gain, at, 0.05, 0.008, 3.2)
    lp.connect(g)
    g.connect(this.out)
    g.connect(this.delay)
    g.connect(this.verb)
    for (const [mult, amp] of [
      [1, 1],
      [2, 0.25],
      [3, 0.06],
    ] as const) {
      const o = ctx.createOscillator()
      o.frequency.value = f * mult
      const og = ctx.createGain()
      og.gain.value = amp
      o.connect(og).connect(lp)
      o.start(at)
      o.stop(at + 3.4)
    }
  }

  private pluck(f: number, at: number, dur: number, heat: number) {
    const ctx = this.ctx
    const o = ctx.createOscillator()
    o.type = 'square'
    o.frequency.value = f
    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.Q.value = 4
    lp.frequency.setValueAtTime(900 + heat * 3200 + this.score.bright * 800, at)
    lp.frequency.exponentialRampToValueAtTime(300, at + dur)
    const g = ctx.createGain()
    this.env(g.gain, at, 0.028, 0.004, dur)
    o.connect(lp).connect(g)
    g.connect(this.out)
    g.connect(this.delay)
    g.connect(this.verb)
    o.start(at)
    o.stop(at + dur + 0.05)
  }

  /** The saw lead: two detuned saws, a little vibrato, through the echo. */
  private lead(f: number, at: number, dur: number, heat: number) {
    const ctx = this.ctx
    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.Q.value = 2
    lp.frequency.value = 1600 + heat * 2600
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, at)
    g.gain.linearRampToValueAtTime(0.03, at + 0.02)
    g.gain.setTargetAtTime(0.022, at + 0.05, 0.1)
    g.gain.setTargetAtTime(0.0001, at + dur, 0.08)
    const vib = ctx.createOscillator()
    vib.frequency.value = 5.5
    const vd = ctx.createGain()
    vd.gain.setValueAtTime(0, at)
    vd.gain.linearRampToValueAtTime(f * 0.006, at + dur * 0.6)
    vib.connect(vd)
    lp.connect(g)
    g.connect(this.out)
    g.connect(this.delay)
    g.connect(this.verb)
    for (const det of [-8, 7]) {
      const o = ctx.createOscillator()
      o.type = 'sawtooth'
      o.frequency.value = f
      o.detune.value = det
      vd.connect(o.frequency)
      o.connect(lp)
      o.start(at)
      o.stop(at + dur + 0.6)
    }
    vib.start(at)
    vib.stop(at + dur + 0.6)
  }

  /** The eighties snare: a crack and a burst of room that is cut off short instead of fading. */
  private snare(at: number) {
    const ctx = this.ctx
    const s = ctx.createBufferSource()
    s.buffer = this.noise()
    const bp = ctx.createBiquadFilter()
    bp.type = 'bandpass'
    bp.frequency.value = 1900
    bp.Q.value = 0.6
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, at)
    g.gain.linearRampToValueAtTime(0.11, at + 0.002)
    g.gain.linearRampToValueAtTime(0.06, at + 0.17)
    g.gain.linearRampToValueAtTime(0.0001, at + 0.19)
    s.connect(bp).connect(g).connect(this.out)
    const o = ctx.createOscillator()
    o.frequency.setValueAtTime(220, at)
    o.frequency.exponentialRampToValueAtTime(160, at + 0.08)
    const og = ctx.createGain()
    this.env(og.gain, at, 0.08, 0.002, 0.1)
    o.connect(og).connect(this.out)
    s.start(at, Math.random() * 2)
    s.stop(at + 0.22)
    o.start(at)
    o.stop(at + 0.15)
  }

  private hat(at: number, amp: number) {
    const ctx = this.ctx
    const s = ctx.createBufferSource()
    s.buffer = this.noise()
    const hp = ctx.createBiquadFilter()
    hp.type = 'highpass'
    hp.frequency.value = 7500
    const g = ctx.createGain()
    this.env(g.gain, at, 0.035 * amp, 0.002, 0.045)
    s.connect(hp).connect(g).connect(this.out)
    s.start(at, Math.random() * 2)
    s.stop(at + 0.08)
  }

  private kick(at: number) {
    const ctx = this.ctx
    const o = ctx.createOscillator()
    o.frequency.setValueAtTime(120, at)
    o.frequency.exponentialRampToValueAtTime(42, at + 0.12)
    const g = ctx.createGain()
    this.env(g.gain, at, 0.22, 0.003, 0.32)
    o.connect(g).connect(this.out)
    o.start(at)
    o.stop(at + 0.4)
  }

  private clap(at: number) {
    const ctx = this.ctx
    const s = ctx.createBufferSource()
    s.buffer = this.noise()
    const bp = ctx.createBiquadFilter()
    bp.type = 'bandpass'
    bp.frequency.value = 1500
    bp.Q.value = 0.9
    const g = ctx.createGain()
    // Three quick hits and a tail, the way a clap smears.
    g.gain.setValueAtTime(0.0001, at)
    for (const [d, a] of [
      [0, 0.06],
      [0.012, 0.05],
      [0.024, 0.07],
    ] as const) {
      g.gain.linearRampToValueAtTime(a, at + d + 0.001)
      g.gain.linearRampToValueAtTime(0.01, at + d + 0.01)
    }
    g.gain.exponentialRampToValueAtTime(0.0001, at + 0.22)
    s.connect(bp).connect(g)
    g.connect(this.out)
    g.connect(this.verb)
    s.start(at, Math.random() * 2)
    s.stop(at + 0.3)
  }

  // ---------------------------------------------------------------- lofi (After hours)

  private lofiSetup() {
    const ctx = this.ctx
    // A dull top end, as off a worn record, and the tape's slow wow on the piano.
    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.value = this.score.style?.rails ? 4200 : 2600
    lp.Q.value = 0.4
    this.band = ctx.createGain()
    this.band.connect(lp).connect(this.out)
    // The train's tunes have no record and no tape to wear.
    if (this.score.style?.rails) return
    this.wow = ctx.createOscillator()
    this.wow.frequency.value = 0.3
    this.wowDepth = ctx.createGain()
    this.wowDepth.gain.value = 7
    this.wow.connect(this.wowDepth)
    this.wow.start()
    // The record's crackle: a faint hiss with a pop now and then, on a loop of a few seconds.
    const len = ctx.sampleRate * 5
    const b = ctx.createBuffer(1, len, ctx.sampleRate)
    const d = b.getChannelData(0)
    for (let i = 0; i < len; i++)
      d[i] =
        (Math.random() * 2 - 1) * 0.025 +
        (Math.random() < 0.0005 ? (Math.random() * 2 - 1) * 0.8 : 0)
    this.crackle = ctx.createBufferSource()
    this.crackle.buffer = b
    this.crackle.loop = true
    const bp = ctx.createBiquadFilter()
    bp.type = 'bandpass'
    bp.frequency.value = 2600
    bp.Q.value = 0.6
    const g = ctx.createGain()
    g.gain.value = 0.45
    this.crackle.connect(bp).connect(g).connect(this.out)
    this.crackle.start()
  }

  /** Whether the needle is up: a minute after the typing went cold. */
  static needleUp(sinceWarm: number) {
    return sinceWarm > 60
  }

  private lofiPlay(step: number, at: number, len: number, heat: number, chord: number[]) {
    const s = this.score
    const band = this.band!
    if (heat > 0.03) this.warmAt = at
    const up = LiveSet.needleUp(at - this.warmAt)
    if (up !== this.lifted) {
      this.lifted = up
      if (!s.style?.rails) this.needle(at)
      band.gain.cancelScheduledValues(at)
      band.gain.setTargetAtTime(up ? 0 : 1, at, up ? 0.8 : 0.05)
    }
    if (up) return
    if (s.style?.rails) return this.railsPlay(step, at, len, heat, chord)
    // A lazy swing: every second sixteenth comes late.
    const t = step % 2 ? at + len * 0.24 : at
    const inChord = step % STEPS_PER_CHORD
    const inBar = step % 16
    const root = chord[0]!
    const voiced = chord
      .slice(1)
      .map((pc) => 53 + ((pc - 5 + 12) % 12))
      .sort((a, b) => a - b)
    if (inChord === 0) voiced.forEach((m, i) => this.ep(hz(m), t + i * 0.012, 0.9))
    else if (inChord === 16) voiced.forEach((m) => this.ep(hz(m), t, 0.5))
    else if (inBar === 10 && Math.random() < 0.45)
      voiced.slice(-2).forEach((m) => this.ep(hz(m), t, 0.4))
    const a = s.arp[inBar]!
    if (s.style?.koto) this.kotoLine(step, t, len, heat)
    else if (a >= 0 && Math.random() < 0.3 + heat * 0.4) {
      const pc = chord[a % chord.length]!
      this.ep(hz(72 + pc), t, 0.35)
    }
    const midi = 12 * (s.bassOctave + 1) + root
    if (inBar === 0) this.roundBass(hz(midi), t, len * 7)
    else if (inBar === 10 && Math.random() < 0.6)
      this.roundBass(hz(midi + (Math.random() < 0.5 ? 7 : 0)), t, len * 3)
    else if (inBar === 7 && heat > 0.35) this.roundBass(hz(midi + 12), t, len * 1.5)
    if (inBar % 2 === 0) this.brushHat(t, (inBar % 4 === 2 ? 0.6 : 0.35) * (0.35 + heat * 0.8))
    if (s.drums && heat > 0.18) {
      const v = 0.45 + heat * 0.5
      if (inBar === 0 || inBar === 10 || (inBar === 7 && Math.random() < 0.35)) this.softKick(t, v)
      if (inBar === 4 || inBar === 12) this.brushSnare(t, v)
    }
  }

  /**
   * Blue hour: a koto picks its line out of the score's scale. Cold, it speaks every other bar; as
   * the writing warms it speaks every bar, and the phrase moves a string up or down from bar to
   * bar so it never comes round quite the same.
   */
  private kotoLine(step: number, t: number, len: number, heat: number) {
    const s = this.score
    const scale = s.scale
    if (!scale) return
    const inBar = step % 16
    const bar = Math.floor(step / 16)
    const a = s.arp[inBar]!
    const speaks = bar % 2 === 0 || heat > 0.3
    if (a >= 0 && speaks && Math.random() < 0.6 + heat * 0.3) {
      const d = a + KOTO_PHRASE[bar % KOTO_PHRASE.length]!
      // Now and then the string below is brushed on the way to the note.
      if (Math.random() < 0.16) {
        this.koto(hz(scaleNote(scale, d - 1)), t, 0.3)
        this.koto(hz(scaleNote(scale, d)), t + 0.07, 0.8)
      } else this.koto(hz(scaleNote(scale, d)), t, 0.6 + Math.random() * 0.3)
    }
    // At the end of some four-bar phrases, a run down the strings.
    if (step % 64 === 54 && heat > 0.15 && Math.random() < 0.5) {
      for (let i = 0; i < 6; i++)
        this.koto(hz(scaleNote(scale, 9 - i)), t + i * len * 0.5, 0.5 - i * 0.05)
    }
    // And once in a long while a bamboo flute holds one note over a whole chord.
    if (step % (STEPS_PER_CHORD * 2) === STEPS_PER_CHORD && Math.random() < 0.4)
      this.flute(hz(scaleNote(scale, Math.random() < 0.6 ? 5 : 8)), t, len * 22)
  }

  /**
   * A koto: a plucked string, bright for an instant and then round, with the pick's small click and
   * the fall in pitch as the string settles.
   */
  private koto(f: number, at: number, vel: number) {
    const ctx = this.ctx
    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.Q.value = 1.2
    lp.frequency.setValueAtTime(Math.min(9000, f * 9), at)
    lp.frequency.exponentialRampToValueAtTime(f * 2.1, at + 0.28)
    const g = ctx.createGain()
    this.env(g.gain, at, 0.085 * vel, 0.003, 1.7)
    for (const [type, cents, amp] of [
      ['triangle', 0, 1],
      ['sawtooth', 4, 0.45],
    ] as const) {
      const o = ctx.createOscillator()
      o.type = type
      o.detune.value = cents
      o.frequency.setValueAtTime(f * 1.012, at)
      o.frequency.exponentialRampToValueAtTime(f, at + 0.07)
      const og = ctx.createGain()
      og.gain.value = amp
      if (this.wowDepth) this.wowDepth.connect(o.detune)
      o.connect(og).connect(lp)
      o.start(at)
      o.stop(at + 1.9)
      setTimeout(() => this.wowDepth?.disconnect(o.detune), (at - ctx.currentTime + 2.1) * 1000)
    }
    lp.connect(g)
    g.connect(this.band!)
    g.connect(this.verb)
    const echo = ctx.createGain()
    echo.gain.value = 0.22
    g.connect(echo).connect(this.delay)
    this.noiseHit(at, 'bandpass', 2400, 1.4, 0.03 * vel, 0.014)
  }

  /** A bamboo flute, far off: one long breathy note that rises into its pitch and wavers. */
  private flute(f: number, at: number, dur: number) {
    const ctx = this.ctx
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, at)
    g.gain.linearRampToValueAtTime(0.034, at + 0.5)
    g.gain.setTargetAtTime(0.0001, at + dur * 0.62, dur * 0.14)
    const vib = ctx.createOscillator()
    vib.frequency.value = 4.7
    const depth = ctx.createGain()
    depth.gain.setValueAtTime(0, at)
    depth.gain.linearRampToValueAtTime(f * 0.006, at + dur * 0.5)
    vib.connect(depth)
    for (const [k, amp] of [
      [1, 1],
      [2, 0.22],
      [3, 0.06],
    ] as const) {
      const o = ctx.createOscillator()
      o.frequency.setValueAtTime(f * k * 0.966, at)
      o.frequency.linearRampToValueAtTime(f * k, at + 0.3)
      depth.connect(o.frequency)
      const og = ctx.createGain()
      og.gain.value = amp
      o.connect(og).connect(g)
      o.start(at)
      o.stop(at + dur + 0.2)
    }
    vib.start(at)
    vib.stop(at + dur + 0.2)
    // The player's breath across the mouthpiece.
    const breath = ctx.createBufferSource()
    breath.buffer = this.noise()
    breath.loop = true
    const bp = ctx.createBiquadFilter()
    bp.type = 'bandpass'
    bp.frequency.value = f * 2
    bp.Q.value = 2.2
    const bg = ctx.createGain()
    bg.gain.value = 0.5
    breath.connect(bp).connect(bg).connect(g)
    breath.start(at, Math.random())
    breath.stop(at + dur + 0.2)
    g.connect(this.band!)
    g.connect(this.verb)
  }

  /** Midnight train: the same chords and bass as the lofi band's, straight, on felt and rails. */
  private railsPlay(step: number, t: number, len: number, heat: number, chord: number[]) {
    const s = this.score
    const inChord = step % STEPS_PER_CHORD
    const inBar = step % 16
    const voiced = chord
      .slice(1)
      .map((pc) => 53 + ((pc - 5 + 12) % 12))
      .sort((a, b) => a - b)
    // The chord rolled, low to high, the way a hand opens on the keys.
    if (inChord === 0) voiced.forEach((m, i) => this.felt(hz(m), t + i * 0.045, 0.85))
    else if (inChord === 16) voiced.forEach((m, i) => this.felt(hz(m), t + i * 0.03, 0.5))
    const a = s.arp[inBar]!
    if (a >= 0 && Math.random() < 0.35 + heat * 0.4)
      this.felt(hz(72 + chord[a % chord.length]!), t, 0.5)
    const midi = 12 * (s.bassOctave + 1) + chord[0]!
    if (inBar === 0) this.roundBass(hz(midi), t, len * 9)
    if (RAIL_TICKS.includes(inBar)) this.railTick(t, inBar % 8 === 0 ? 0.8 : 0.55)
    if (s.drums && heat > 0.25 && inBar === 0) this.softKick(t, 0.25 + heat * 0.3)
    if (s.drums && heat > 0.45 && (inBar === 4 || inBar === 12)) this.brushSnare(t, heat * 0.4)
  }

  /** A felt piano: a soft fundamental and two fading partials, with the hammer's small knock. */
  private felt(f: number, at: number, vel: number) {
    const ctx = this.ctx
    for (const [k, amp, decay] of [
      [1, 0.075, 2.6],
      [2, 0.02, 1.2],
      [3.01, 0.006, 0.5],
    ] as const) {
      const o = ctx.createOscillator()
      o.frequency.value = f * k
      const g = ctx.createGain()
      this.env(g.gain, at, amp * vel, 0.006, decay)
      o.connect(g)
      g.connect(this.band!)
      g.connect(this.verb)
      o.start(at)
      o.stop(at + decay + 0.1)
    }
    this.noiseHit(at, 'lowpass', 900, 0.5, 0.012 * vel, 0.03)
  }

  /** A rail joint going under the carriage: low, muffled and short. */
  private railTick(at: number, v: number) {
    this.noiseHit(at, 'bandpass', 620, 1.1, 0.075 * v, 0.05)
  }

  /** An electric piano: a sine struck with a bell of FM that fades, through the tape's wow. */
  private ep(f: number, at: number, vel: number) {
    const ctx = this.ctx
    const c = ctx.createOscillator()
    const m = ctx.createOscillator()
    const mg = ctx.createGain()
    c.frequency.value = f
    m.frequency.value = f
    mg.gain.setValueAtTime(f * 1.1, at)
    mg.gain.exponentialRampToValueAtTime(f * 0.05, at + 0.5)
    m.connect(mg).connect(c.frequency)
    if (this.wowDepth) this.wowDepth.connect(c.detune)
    const g = ctx.createGain()
    this.env(g.gain, at, 0.07 * vel, 0.01, 2.8)
    c.connect(g)
    g.connect(this.band!)
    g.connect(this.verb)
    for (const o of [c, m]) {
      o.start(at)
      o.stop(at + 3)
    }
    setTimeout(() => this.wowDepth?.disconnect(c.detune), (at - ctx.currentTime + 3.2) * 1000)
  }

  private roundBass(f: number, at: number, dur: number) {
    const ctx = this.ctx
    const o = ctx.createOscillator()
    o.type = 'triangle'
    o.frequency.value = f
    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.value = 380
    const g = ctx.createGain()
    this.env(g.gain, at, 0.28, 0.02, dur)
    o.connect(lp).connect(g).connect(this.band!)
    o.start(at)
    o.stop(at + dur + 0.1)
  }

  private noiseHit(
    at: number,
    type: BiquadFilterType,
    f: number,
    q: number,
    peak: number,
    decay: number,
  ) {
    const ctx = this.ctx
    const s = ctx.createBufferSource()
    s.buffer = this.noise()
    const flt = ctx.createBiquadFilter()
    flt.type = type
    flt.frequency.value = f
    flt.Q.value = q
    const g = ctx.createGain()
    this.env(g.gain, at, peak, 0.002, decay)
    s.connect(flt).connect(g).connect(this.band!)
    s.start(at, Math.random() * 1.5)
    s.stop(at + decay + 0.05)
    return g
  }

  private brushHat(at: number, v: number) {
    this.noiseHit(at, 'highpass', 7000, 0.5, 0.08 * v, 0.045)
  }

  private brushSnare(at: number, v: number) {
    const g = this.noiseHit(at, 'bandpass', 1800, 0.7, 0.22 * v, 0.2)
    g.connect(this.verb)
    const o = this.ctx.createOscillator()
    o.type = 'triangle'
    o.frequency.value = 185
    const og = this.ctx.createGain()
    this.env(og.gain, at, 0.1 * v, 0.002, 0.08)
    o.connect(og).connect(this.band!)
    o.start(at)
    o.stop(at + 0.12)
  }

  private softKick(at: number, v: number) {
    const ctx = this.ctx
    const o = ctx.createOscillator()
    o.frequency.setValueAtTime(110, at)
    o.frequency.exponentialRampToValueAtTime(42, at + 0.12)
    const g = ctx.createGain()
    this.env(g.gain, at, 0.6 * v, 0.003, 0.35)
    o.connect(g).connect(this.band!)
    o.start(at)
    o.stop(at + 0.4)
  }

  /** The needle lifting off the record, or dropping back on: a soft thump and a scratch. */
  private needle(at: number) {
    const g = this.noiseHit(at, 'bandpass', 900, 1, 0.12, 0.08)
    g.disconnect()
    g.connect(this.out)
  }
}
