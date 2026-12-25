import { createHash } from 'node:crypto'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { chordAt, estimateLufs, leadingSilence, levelFor, loopPosition } from '../src/focus/audio'
import {
  BUILT_IN,
  DOWNLOADED,
  FIRST_LIGHT,
  FAR_WATERS_AMBIENCE,
  HACKER_AMBIENCE,
  MIST_AMBIENCE,
  SYNTHWAVE_AMBIENCE,
  MONET_AMBIENCE,
  POND_AMBIENCE,
  STILL_WATER_COLLECTION,
  IN_PLAN,
} from '../src/focus/builtIn'
import { PUBLISHED, isPublished } from '../src/focus/music'
import {
  checkCollectionFiles,
  collectionPaths,
  defaultFreePaths,
  parseCollection,
  partOf,
  say,
  usesShiroParts,
} from '../src/focus/collection'
import { prepareShare, sizeOf, typeOf } from '../src/focus/gallery'
import { HeronActor } from '../src/focus/heronActor'
import {
  FLY_UP,
  LAYERS,
  REST,
  STAND,
  WATCH,
  blend,
  drawBird,
  drawHeron,
  pathOf,
} from '../src/focus/heronRig'
import { kindOf, sandboxed, titleOf } from '../src/focus/myspace'
import { paletteAt, sunLift, wantsLightText } from '../src/focus/pond'
import { STILL_WATER } from '../src/focus/stillWater'
import { HACKER } from '../src/focus/hacker'
import { SYNTHWAVE } from '../src/focus/synthwave'
import { MONET, workPage } from '../src/focus/monet'
import { ARRIVAL, PAUSE, hourLight } from '../src/focus/monetPainter'
import { sourceUrl } from '../src/focus/paintings'
import { MIST } from '../src/focus/mist'
import {
  CROSSING,
  CROSSING_MINUTES,
  FAR_WATERS,
  WATERS_DRIFT,
  WATERS_FLIGHT,
  WATERS_FULL,
  WATERS_PAUSE,
  WatersActor,
  boatSpeed,
  crossingLeg,
  heronFlight,
  softwareRenderer,
  watersLightText,
  watersWorldAt,
  waySlope,
  wayX,
} from '../src/focus/farWaters'
import { build } from '../src/focus/farWatersKit'
import { MILESTONES, nightOf, skyAt } from '../src/focus/drive'
import { lightsAt } from '../src/focus/terminal'
import { TerminalActor } from '../src/focus/terminalActor'
import { LIVE_SCORES, chordOfStep, isLive, partsAt, scaleNote } from '../src/focus/synth'
import { chosenFont, fontLabel, pageFontCss } from '../src/focus/fonts'
import { defaultPlace, dragged, frameOf, lookFrom, placeFrom, snapX } from '../src/focus/page'
import { FOCUS_DEFAULTS, prefsFrom } from '../src/stores/focus'

const brand = (name: string) =>
  readFileSync(resolve(__dirname, `../src/assets/brand/${name}.svg`), 'utf8')

describe('focus collections', () => {
  it('takes a collection from outside with pictures, videos, pages and music', () => {
    const parsed = parseCollection({
      id: 'night-train',
      name: { en: 'Night train', fr: 'Train de nuit' },
      description: 'Windows passing in the dark',
      scenes: [
        { id: 'window', name: 'Window', kind: 'video', file: 'scenes/window.webm' },
        { id: 'station', name: 'Station', kind: 'image', file: 'scenes/station.jpg', light: true },
        { id: 'lights', name: 'Lights', kind: 'html', file: 'scenes/lights.html' },
      ],
      music: [{ title: 'Sleeper', file: 'music/sleeper.mp3', loop: [2, 180], lufs: -19 }],
      keys: 'wood',
    })
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    const c = parsed.collection
    expect(c.scenes.map((s) => s.source.kind)).toEqual(['video', 'image', 'html'])
    expect(c.scenes[1]!.light).toBe(true)
    expect(c.music[0]).toMatchObject({ id: 'track-1', loop: [2, 180], lufs: -19 })
    expect(c.keys).toBe('wood')
    expect(c.typing).toBe('ink')
    expect(say(c.name, 'fr-FR')).toBe('Train de nuit')
    expect(say(c.description, 'fr')).toBe('Windows passing in the dark')
  })

  it('lists what is wrong and never reaches outside its package', () => {
    const parsed = parseCollection({
      id: 'Bad Id',
      scenes: [
        { id: 'a', name: 'A', kind: 'image', file: '../../secret.png' },
        { id: 'b', name: 'B', kind: 'image', file: '/etc/b.png' },
        { id: 'c', name: 'C', kind: 'video', file: 'c.png' },
        { id: 'd', name: 'D', kind: 'painted' },
      ],
      music: [{ title: 'T', file: 'https://example.com/t.mp3', loop: [5, 1] }],
    })
    expect(parsed.ok).toBe(false)
    if (parsed.ok) return
    expect(parsed.errors).toEqual(
      expect.arrayContaining([
        'id: lowercase letters, digits and dashes',
        'name: needs a name in English',
        'scenes[0].file: not a image file in the collection',
        'scenes[1].file: not a image file in the collection',
        'scenes[2].file: not a video file in the collection',
        'scenes[3].painter: train or dusk',
        'music[0].file: not a audio file in the collection',
        'music[0].loop: [start, end] in seconds',
      ]),
    )
  })

  it('ships Still Water with seven painted scenes, each with its sound', () => {
    const still = BUILT_IN.find((c) => c.id === 'still-water')!
    expect(still.scenes).toHaveLength(7)
    for (const s of still.scenes) {
      expect(s.source.kind).toBe('painted')
      expect(s.name.fr).toBeTruthy()
      expect(s.name.hi).toBeTruthy()
      expect(s.name.ja).toBeTruthy()
      const id = (s.source as { id: string }).id
      expect(STILL_WATER.some((p) => p.id === id)).toBe(true)
      expect(POND_AMBIENCE[id]).toBeTruthy()
    }
    expect(still.music.length).toBeGreaterThan(0)
  })
})

describe('focus scenes', () => {
  it('turns through a scene’s palettes and asks for light text only at night', () => {
    for (const scene of STILL_WATER) {
      expect(paletteAt(scene, 0, false)).toEqual(paletteAt(scene, 1, false))
      expect(wantsLightText(scene, true)).toBe(true)
      expect(wantsLightText(scene, false)).toBe(scene.night === true)
    }
  })

  it('lifts the quiet sun from behind the hills to where it rests', () => {
    expect(sunLift(500, 40, 1)).toBe(500)
    expect(sunLift(500, 40, 0)).toBeGreaterThan(500 + 40 * 0.9)
    expect(sunLift(500, 40, 0.5)).toBeGreaterThan(500)
    expect(sunLift(500, 40, 0.5)).toBeLessThan(sunLift(500, 40, 0))
    expect(sunLift(500, 40, 2)).toBe(500)
    expect(sunLift(500, 40, -1)).toBe(sunLift(500, 40, 0))
  })

  it('draws every heron pose with the same points, so any pose can turn into another', () => {
    const count = (p: typeof STAND) => {
      const h = drawHeron(p)
      return LAYERS.map((l) => (pathOf(h[l]).match(/-?\d+(?:\.\d+)?/g) ?? []).length)
    }
    expect(count(REST)).toEqual(count(STAND))
    expect(count(FLY_UP)).toEqual(count(STAND))
    expect(count(blend(STAND, FLY_UP, 0.4))).toEqual(count(STAND))
  })

  it('gives every pose the same plumage too, and a fishing heron its stalking stance', () => {
    const count = (p: typeof STAND) => {
      const { plumage } = drawBird(p)
      return Object.values(plumage).map((v) => v.flat(2).length)
    }
    expect(count(REST)).toEqual(count(STAND))
    expect(count(FLY_UP)).toEqual(count(STAND))
    expect(count(blend(WATCH, FLY_UP, 0.4))).toEqual(count(STAND))
    // The toes stay shut while the foot is in the water, and open once it is lifted.
    const toes = (p: typeof STAND) => drawBird(p).shape.nearLeg.slice(1).flat()
    const spread = (pts: number[][]) =>
      Math.max(...pts.map((q) => q[1]!)) - Math.min(...pts.map((q) => q[1]!))
    expect(spread(toes(STAND))).toBeLessThan(0.01)
    expect(spread(toes(FLY_UP))).toBeGreaterThan(1)
    // Between strikes it stands tall, and turned the way it was asked to face.
    expect(new HeronActor('hunt', {}, 2).at(0, true).head).toEqual(WATCH.head)
    expect(new HeronActor('hunt', {}, 2, -1).at(0, true).flip).toBe(-1)
    expect(new HeronActor('hunt', {}, 2).at(0, true).flip).toBe(1)
  })

  it('gives the brand herons the same paths, so a take-off starts from any standing pose', () => {
    const shape = (svg: string) =>
      [...svg.matchAll(/<path d="([^"]*)"/g)]
        .map((m) => m[1]!)
        .slice(-7)
        .map((d) => d.match(/-?\d+(?:\.\d+)?/g)!.length)
    const names = ['heron-empty', 'heron-waiting', 'heron-offline', 'heron-land', 'heron-takeoff']
    const first = shape(brand(names[0]!))
    for (const name of names) expect(shape(brand(name))).toEqual(first)
  })

  it('walks a watched heron at once, within its shore, and sends it off the side it is told', () => {
    const heron = new HeronActor('hunt', {}, 8, 1, true)
    heron.setBounds({ left: -300, right: 1500, top: 600 })
    heron.setRoam(-60, 150)
    let furthest = 0
    let least = 0
    for (let t = 0; t < 20; t += 1 / 15) {
      const p = heron.at(t, false)
      furthest = Math.max(furthest, p.x)
      least = Math.min(least, p.x)
    }
    // Two walks in its first twenty seconds, never past where it may go.
    expect(furthest).toBeGreaterThan(100)
    expect(furthest).toBeLessThanOrEqual(150)
    expect(least).toBeGreaterThanOrEqual(-60)
    // Sent off to the right, it leaves over the right edge and comes back in from the left.
    heron.celebrate(20, 1)
    const xs: number[] = []
    for (let t = 20; t < 40; t += 1 / 15) xs.push(heron.at(t, false).x)
    expect(Math.max(...xs)).toBeGreaterThan(1500)
    expect(Math.min(...xs)).toBeLessThan(-300)
    expect(xs.indexOf(Math.max(...xs))).toBeLessThan(xs.indexOf(Math.min(...xs)))
    // And a heron facing left, told to go right, turns to do it.
    const turned = new HeronActor('hunt', {}, 8, -1)
    turned.setBounds({ left: -300, right: 1500, top: 600 })
    turned.at(0, false)
    turned.celebrate(0.1, 1)
    expect(turned.at(3, false).flip).toBe(1)
    expect(turned.at(3, false).x).toBeGreaterThan(0)
  })

  it('wakes a resting heron for a look, and lets it settle again', () => {
    const heron = new HeronActor('rest', { rain: true }, 3)
    const asleep = heron.at(0, false)
    expect(asleep.eye).toBeLessThan(0.1)
    heron.wake(0.1)
    let highest = 0
    let opened = false
    for (let t = 0.2; t < 9; t += 1 / 15) {
      const p = heron.at(t, false)
      highest = Math.max(highest, -p.head[1])
      opened ||= p.eye > 0.9
    }
    expect(opened).toBe(true)
    expect(highest).toBeGreaterThan(-asleep.head[1] + 40)
    // Back in its shoulders once the look is over.
    expect(heron.at(11.5, false).head[1]).toBeCloseTo(asleep.head[1], 0)
  })

  it('moves the heron from the pose it holds, and answers the writer', () => {
    const heron = new HeronActor('hunt', {}, 2)
    let caught = false
    let splashed = false
    for (let t = 0; t < 14; t += 1 / 15) {
      if (t < 4) heron.sentence(t)
      const p = heron.at(t, false)
      caught ||= p.fish > 0.5
      splashed ||= heron.events.splice(0).some((e) => e.kind === 'splash')
    }
    expect(splashed).toBe(true)
    expect(caught).toBe(true)
    // Held still (reduced motion), it keeps its resting pose.
    expect(heron.at(20, true).y).toBe(0)
  })

  it('flies without stopping in the air, and lands back where it stood', () => {
    const heron = new HeronActor('stand', {}, 4)
    heron.setBounds({ left: -1300, right: 740, top: 900 })
    heron.at(0, false)
    heron.celebrate(0.01)
    let last = heron.at(0.02, false)
    let stalls = 0
    for (let t = 0.05; t < 25; t += 1 / 30) {
      const p = heron.at(t, false)
      const onScreen = p.x > -1300 && p.x < 740
      // Up in the sky and in view, it is always going somewhere.
      if (p.y > 60 && last.y > 60 && onScreen && Math.abs(p.x - last.x) < 0.5) stalls++
      last = p
    }
    expect(stalls).toBe(0)
    expect(last.y).toBe(0)
    expect(Math.abs(last.x)).toBeLessThan(1)
  })
})

describe('focus sound', () => {
  const sine = (seconds: number, amp: number, rate = 8000) => {
    const ch = new Float32Array(seconds * rate)
    for (let i = 0; i < ch.length; i++) ch[i] = amp * Math.sin((2 * Math.PI * 440 * i) / rate)
    return ch
  }
  it('measures loudness so tracks play evenly', () => {
    const loud = estimateLufs([sine(3, 0.5)], 8000)
    const quiet = estimateLufs([sine(3, 0.05)], 8000)
    expect(loud - quiet).toBeCloseTo(20, 0)
    expect(estimateLufs([new Float32Array(8000)], 8000)).toBe(-70)
    expect(levelFor(-21)).toBeCloseTo(1)
    expect(levelFor(-60)).toBeCloseTo(2.8)
  })

  it('finds the silence an encoder put before the music', () => {
    const ch = new Float32Array(8000)
    for (let i = 400; i < ch.length; i++) ch[i] = 0.2
    const buffer = { sampleRate: 8000, numberOfChannels: 1, getChannelData: () => ch }
    expect(leadingSilence(buffer)).toBeCloseTo(0.05)
    expect(leadingSilence({ ...buffer, getChannelData: () => new Float32Array(8000) })).toBe(0)
  })
})

describe('my space', () => {
  it('knows which files it can show or play', () => {
    expect(kindOf({ name: 'Lake.JPG', type: '' })).toBe('image')
    expect(kindOf({ name: 'x', type: 'video/mp4' })).toBe('video')
    expect(kindOf({ name: 'scene.html', type: '' })).toBe('html')
    expect(kindOf({ name: 'song.flac', type: '' })).toBe('audio')
    expect(kindOf({ name: 'notes.pdf', type: 'application/pdf' })).toBeNull()
    expect(titleOf('my_quiet-room.webm')).toBe('my quiet room')
  })

  it('keeps an animated page off the network', () => {
    expect(sandboxed('<canvas></canvas>')).toContain("default-src 'none'")
    const page = sandboxed('<html><head><title>x</title></head><body></body></html>')
    expect(page.indexOf('Content-Security-Policy')).toBeLessThan(page.indexOf('<title>'))
  })

  it('reads saved choices back, and forgets what no longer makes sense', () => {
    expect(prefsFrom(null)).toEqual(FOCUS_DEFAULTS)
    const p = prefsFrom({
      collection: 'plain',
      music: 4,
      keys: 0.1,
      veil: -1,
      keySet: 'kazoo',
      effect: 'rise',
      hushed: true,
      scenes: { a: 'b', c: 3 },
    })
    expect(p).toMatchObject({
      collection: 'plain',
      music: FOCUS_DEFAULTS.music,
      keys: 0.1,
      veil: FOCUS_DEFAULTS.veil,
      keySet: null,
      effect: 'rise',
      hushed: true,
      scenes: { a: 'b' },
    })
  })
})

describe('Shiro’s music', () => {
  it('knows every track it downloads: where it is, its checksum and its chords', () => {
    expect(Object.keys(DOWNLOADED)).toHaveLength(6)
    for (const t of Object.values(DOWNLOADED)) {
      expect(isPublished(t.file)).toBe(true)
      const p = PUBLISHED[t.file]!
      expect(p.sha256).toMatch(/^[0-9a-f]{64}$/)
      expect(p.bytes).toBeGreaterThan(1_000_000)
      expect(t.lufs).toBeCloseTo(-21, 0)
      expect(t.chords!.length).toBeGreaterThan(3)
      expect(t.title.fr).toBeTruthy()
      expect(t.title.hi).toBeTruthy()
      expect(t.title.ja).toBeTruthy()
    }
    // The track in the app is never downloaded, but knows its chords too.
    expect(isPublished(FIRST_LIGHT.file)).toBe(false)
    expect(FIRST_LIGHT.chords!.length).toBeGreaterThan(3)
  })

  it('gives each Still Water scene its own track, and My space three calm ones', () => {
    const still = BUILT_IN.find((c) => c.id === 'still-water')!
    const ids = new Set(still.music.map((m) => m.id))
    expect(ids.size).toBe(7)
    for (const s of still.scenes) expect(ids.has(s.track!)).toBe(true)
    expect(new Set(still.scenes.map((s) => s.track)).size).toBe(7)
    expect(BUILT_IN.find((c) => c.id === 'my-space')!.music).toHaveLength(3)
  })

  it('follows a looping track’s chords', () => {
    const chords = [
      { at: 0, notes: [2, 6, 9] },
      { at: 30, notes: [11, 2, 6] },
      { at: 60, notes: [7, 11, 2] },
    ]
    expect(chordAt(chords, 10)!.notes[0]).toBe(2)
    expect(chordAt(chords, 45)!.notes[0]).toBe(11)
    expect(chordAt(chords, 89)!.notes[0]).toBe(7)
    expect(chordAt(undefined, 4)).toBeNull()
    expect(loopPosition(50, [0, 90])).toBe(50)
    expect(loopPosition(100, [0, 90])).toBe(10)
    expect(loopPosition(100, [20, 90])).toBe(30)
  })

  it('takes a collection’s chords and scene tracks only when they make sense', () => {
    const base = {
      id: 'c',
      name: 'C',
      scenes: [{ id: 's', name: 'S', kind: 'image', file: 's.png', track: 't' }],
    }
    const good = parseCollection({
      ...base,
      music: [{ id: 't', title: 'T', file: 't.mp3', chords: [{ at: 0, notes: [0, 4, 7] }] }],
    })
    expect(good.ok && good.collection.music[0]!.chords).toEqual([{ at: 0, notes: [0, 4, 7] }])
    expect(good.ok && good.collection.scenes[0]!.track).toBe('t')
    const odd = parseCollection({
      ...base,
      music: [
        {
          title: 'T',
          file: 't.mp3',
          chords: [
            { at: 5, notes: [0] },
            { at: 1, notes: [14] },
          ],
        },
      ],
    })
    expect(odd.ok && odd.collection.music[0]!.chords).toBeUndefined()
  })
})

describe('the collections gallery', () => {
  const sha = (c: string) => c.repeat(64)
  const parsed = parseCollection({
    id: 'night-train',
    name: 'Night train',
    description: 'Windows passing',
    cover: 'cover.jpg',
    scenes: [
      { id: 'station', name: 'Station', kind: 'image', file: 'cover.jpg' },
      { id: 'lights', name: 'Lights', kind: 'html', file: 'scenes/lights.html' },
    ],
    music: [{ title: 'Sleeper', file: 'music/sleeper.mp3' }],
  })
  if (!parsed.ok) throw new Error(parsed.errors.join())
  const c = parsed.collection
  const files = {
    'cover.jpg': { sha256: sha('a'), bytes: 2_000_000 },
    'scenes/lights.html': { sha256: sha('b'), bytes: 4_000 },
    'music/sleeper.mp3': { sha256: sha('c'), bytes: 4_000_000 },
  }

  it('names each file once, and checks a listing gives all of them and nothing else', () => {
    expect(collectionPaths(c)).toEqual(['cover.jpg', 'scenes/lights.html', 'music/sleeper.mp3'])
    expect(checkCollectionFiles(c, files)).toEqual([])
    expect(sizeOf(files)).toBe(6_004_000)
    const short: Record<string, { sha256: string; bytes: number }> = { ...files }
    delete short['music/sleeper.mp3']
    expect(checkCollectionFiles(c, short)).toEqual(['music/sleeper.mp3: missing'])
    expect(checkCollectionFiles(c, { ...files, 'x.png': files['cover.jpg'] })).toEqual([
      'x.png: not named in the collection',
    ])
    expect(
      checkCollectionFiles(c, { ...files, 'cover.jpg': { sha256: 'nope', bytes: 1 } }),
    ).toEqual(['cover.jpg: sha256 must be 64 hex digits'])
    expect(
      checkCollectionFiles(c, {
        ...files,
        'cover.jpg': { sha256: sha('a'), bytes: 101 * 2 ** 20 },
      }),
    ).toEqual(['cover.jpg: size must be at most 100 MB'])
  })

  it('keeps a paid nook’s cover, first backdrop and first track free', () => {
    expect(defaultFreePaths(c)).toEqual(['cover.jpg', 'music/sleeper.mp3'])
    const free = partOf(c, defaultFreePaths(c))!
    expect(free.scenes.map((s) => s.id)).toEqual(['station'])
    expect(free.music.map((m) => m.file)).toEqual(['music/sleeper.mp3'])
    expect(free.cover).toBe('cover.jpg')
    expect(partOf(c, collectionPaths(c))!.scenes).toHaveLength(2)
    expect(partOf(c, ['music/sleeper.mp3'])).toBeNull()
  })

  it('keeps each file with the type it plays as', () => {
    expect(typeOf('scenes/a.webm')).toBe('video/webm')
    expect(typeOf('cover.JPG')).toBe('image/jpeg')
    expect(typeOf('scenes/lights.html')).toBe('text/html')
    expect(typeOf('music/sleeper.mp3')).toBe('audio/mpeg')
    expect(typeOf('odd.bin')).toBe('application/octet-stream')
  })
})

describe('sharing a collection', () => {
  const file = (path: string, text: string) => {
    const f = new File([text], path.split('/').pop()!)
    Object.defineProperty(f, 'webkitRelativePath', { value: `harbour/${path}` })
    return f
  }
  const json = JSON.stringify({
    id: 'harbour',
    name: 'Harbour',
    description: 'Boats at rest',
    scenes: [{ id: 'quay', name: 'Quay', kind: 'image', file: 'quay.png' }],
    music: [],
  })

  it('reads a picked folder and hashes each file it names, nothing else', async () => {
    const p = await prepareShare([
      file('collection.json', json),
      file('quay.png', 'pixels'),
      file('notes.txt', 'not named'),
    ])
    expect(p.errors).toEqual([])
    expect(Object.keys(p.files)).toEqual(['quay.png'])
    // sha256 of "pixels"
    expect(p.files['quay.png']).toEqual({
      sha256: createHash('sha256').update('pixels').digest('hex'),
      bytes: 6,
    })
  })

  it('says what is wrong before anything is uploaded', async () => {
    expect((await prepareShare([file('quay.png', 'x')])).errors).toEqual([
      'collection.json: missing from the folder',
    ])
    expect((await prepareShare([file('collection.json', '{nope')])).errors).toEqual([
      'collection.json: not valid JSON',
    ])
    expect((await prepareShare([file('collection.json', json)])).errors).toEqual([
      'quay.png: missing from the folder',
    ])
  })
})

describe('the page over a nook', () => {
  const room = { w: 1440, h: 900 }

  it('starts where the nook asks, at the text’s width', () => {
    expect(defaultPlace(STILL_WATER_COLLECTION, 640)).toEqual({ x: 0.4, w: 736, t: 40, b: 40 })
    expect(defaultPlace(null, 640).x).toBe(0.5)
  })

  it('stays whole inside the room, and never smaller than a page', () => {
    expect(frameOf({ x: 0.5, w: 736, t: 40, b: 40 }, room)).toEqual({
      left: 352,
      top: 40,
      width: 736,
      height: 820,
    })
    // Pushed off the right edge, it comes back in; too narrow, it widens.
    const f = frameOf({ x: 0.99, w: 100, t: 0, b: 0 }, room)
    expect(f.width).toBe(360)
    expect(f.left + f.width).toBe(room.w - 16)
    // A short window still leaves the page its least height.
    expect(frameOf({ x: 0.5, w: 600, t: 400, b: 400 }, { w: 1000, h: 500 }).height).toBe(240)
  })

  it('moves, snaps to the thirds, and resizes from either side', () => {
    const at = { x: 0.5, w: 736, t: 40, b: 40 }
    expect(dragged(at, 'move', 200, 0, room).x).toBeCloseTo((352 + 200 + 368) / 1440)
    expect(dragged(at, 'move', -235, 0, room).x).toBe(1 / 3)
    const wider = dragged(at, 'right', 64, 0, room)
    expect(wider.w).toBe(800)
    const narrower = dragged(at, 'left', 64, 0, room)
    expect(narrower.w).toBe(672)
    expect(dragged(at, 'left', 9999, 0, room).w).toBe(360)
    expect(dragged(at, 'bottom', 0, -100, room).b).toBe(140)
    expect(snapX(0.51, 1440)).toBe(0.51)
  })

  it('drops a saved place or look that does not hold up', () => {
    expect(placeFrom({ x: 0.3, w: 700, t: 20, b: 20 })).toEqual({ x: 0.3, w: 700, t: 20, b: 20 })
    expect(placeFrom({ x: 2, w: 700, t: 20, b: 20 })).toBeNull()
    expect(placeFrom('left')).toBeNull()
    expect(lookFrom({ tint: 'paper', font: 'mono', size: 20, radius: 16 })).toEqual({
      tint: 'paper',
      font: 'mono',
      size: 20,
      radius: 16,
    })
    expect(lookFrom({ tint: 'neon', font: 'comic', size: 19, radius: 90 })).toEqual({
      tint: 'glass',
      font: null,
      size: null,
      radius: 10,
    })
  })

  it('keeps the new focus choices, and drops the odd ones', () => {
    const p = prefsFrom({
      fullscreen: false,
      resume: false,
      wasIn: true,
      recents: ['still-water', 3, 'my-space'],
      places: { 'still-water': { x: 0.3, w: 700, t: 20, b: 20 }, bad: { x: 9 } },
      looks: { 'still-water': { tint: 'dusk' } },
    })
    expect(p.fullscreen).toBe(false)
    expect(p.resume).toBe(false)
    expect(p.wasIn).toBe(true)
    expect(p.recents).toEqual(['still-water', 'my-space'])
    expect(Object.keys(p.places)).toEqual(['still-water'])
    expect(p.looks['still-water']?.tint).toBe('dusk')
    expect(FOCUS_DEFAULTS.fullscreen).toBe(true)
  })
})

describe('the Hacker nook', () => {
  it('ships six terminal scenes, each with its sound bed and a live track', () => {
    const c = BUILT_IN.find((x) => x.id === 'hacker')!
    expect(c.scenes).toHaveLength(6)
    expect(c.keys).toBe('mech')
    expect(c.typing).toBe('glow')
    for (const s of c.scenes) {
      expect(s.source).toMatchObject({ kind: 'painted', painter: 'terminal' })
      expect(s.name.fr).toBeTruthy()
      expect(s.name.hi).toBeTruthy()
      expect(s.name.ja).toBeTruthy()
      expect(s.description?.fr).toBeTruthy()
      expect(s.description?.hi).toBeTruthy()
      expect(s.description?.ja).toBeTruthy()
      expect(s.light).toBe(true)
      const id = (s.source as { id: string }).id
      expect(HACKER.some((p) => p.id === id)).toBe(true)
      expect(HACKER_AMBIENCE[id]).toBeTruthy()
      expect(c.music.some((m) => m.id === s.track)).toBe(true)
    }
    for (const m of c.music) {
      expect(isLive(m.file)).toBe(true)
      expect(LIVE_SCORES[m.file.slice(5)]).toBeTruthy()
    }
  })

  it('turns through each scene’s palettes over a session', () => {
    for (const scene of HACKER) expect(lightsAt(scene, 0)).toEqual(lightsAt(scene, 1))
  })

  it('keeps synthwave in a nook of its own: seven destinations on the drive painter', () => {
    const c = BUILT_IN.find((x) => x.id === 'synthwave')!
    expect(c.scenes.map((s) => s.id)).toEqual([
      'sunset-grid',
      'night-drive',
      'palms',
      'coast-road',
      'neon-tunnel',
      'desert-mesas',
      'orbit',
    ])
    for (const s of c.scenes) {
      expect(s.source).toMatchObject({ kind: 'painted', painter: 'drive' })
      const id = (s.source as { id: string }).id
      expect(SYNTHWAVE.some((p) => p.id === id)).toBe(true)
      expect(SYNTHWAVE_AMBIENCE[id]).toBeTruthy()
      expect(c.music.some((m) => m.id === s.track)).toBe(true)
      expect(s.description?.fr).toBeTruthy()
      expect(s.description?.hi).toBeTruthy()
      expect(s.description?.ja).toBeTruthy()
    }
    // The radio: four live stations, each with a style of its own.
    expect(c.music.map((m) => m.id)).toEqual(['dreamwave', 'outrun', 'darksynth', 'chillwave'])
    for (const m of c.music) expect(LIVE_SCORES[m.file.slice(5)]?.style).toBeTruthy()
    expect(LIVE_SCORES.outrun!.style).toMatchObject({ gated: true, bass16: true })
    expect(LIVE_SCORES.chillwave!.style?.haze).toBe(true)
  })

  it('builds the Monet nook from seven public-domain paintings on the monet painter', () => {
    const c = BUILT_IN.find((x) => x.id === 'monet')!
    expect(c.scenes.map((s) => s.id)).toEqual([
      'footbridge',
      'lilies',
      'seine',
      'poppies',
      'stacks',
      'parliament',
      'lazare',
    ])
    for (const s of c.scenes) {
      expect(s.source).toMatchObject({ kind: 'painted', painter: 'monet' })
      const id = (s.source as { id: string }).id
      const m = MONET.find((p) => p.id === id)!
      expect(MONET_AMBIENCE[id]).toBeTruthy()
      // The credit names the painter and says the work is in the public domain.
      expect(s.description?.en).toMatch(/Claude Monet, .*public domain\.$/)
      expect(s.description?.fr).toMatch(/domaine public\.$/)
      expect(s.description?.hi).toMatch(/^[^\n]+। क्लॉड मोने, .*सार्वजनिक डोमेन।$/)
      // Japanese: the title in 『』, no space before the credit.
      expect(s.description?.ja).toMatch(/。クロード・モネ『.*パブリックドメイン。$/)
      for (const w of m.works)
        expect(workPage(w)).toMatch(/^https:\/\/www\.(artic\.edu|nga\.gov)\//)
      for (const r of m.regions) {
        for (const [x, y] of r.p) expect(x >= 0 && x <= 1 && y >= 0 && y <= 1).toBe(true)
        // A tone narrows a region to the painting's lights or darks: two different tones.
        if (r.tone) {
          expect(r.tone[0]).not.toBe(r.tone[1])
          for (const v of r.tone) expect(v > 0 && v < 1).toBe(true)
        }
      }
      // Rings lie flat on the water, inside the painting; the air moves a few pixels a second.
      if (m.drops) {
        expect(m.tilt! > 0 && m.tilt! <= 1).toBe(true)
        expect(m.drops[0] < m.drops[2] && m.drops[1] < m.drops[3]).toBe(true)
      }
      if (m.wind) expect(Math.hypot(...m.wind)).toBeLessThan(0.01)
    }
    // Snow falls on the winter stack only.
    const stacks = MONET.find((m) => m.id === 'stacks')!
    expect(stacks.works.map((w) => w.particles ?? stacks.particles)).toEqual([
      'none',
      'snow',
      'none',
      'motes',
    ])
    // The Stacks of Wheat are a series of four, which the scene turns through.
    expect(MONET.find((m) => m.id === 'stacks')!.works).toHaveLength(4)
    // Satie and Debussy, one piece per painting until the writer picks another.
    expect(c.music.map((t) => t.id)).toEqual([
      'gymnopedie-1',
      'gymnopedie-2',
      'gymnopedie-3',
      'arabesque-1',
      'clair-de-lune',
    ])
    for (const s of c.scenes) expect(c.music.some((t) => t.id === s.track)).toBe(true)
    expect(c.keys).toBe('brush')
    expect(c.typing).toBe('dab')
    expect(c.font).toEqual({ kind: 'standard', id: 'cormorant' })
    // Every picture ships in the app, and says which museum image it was taken from.
    for (const w of MONET.flatMap((m) => m.works)) {
      expect(w.file).toMatch(/\.webp$/)
      expect(sourceUrl(w)).toMatch(/^https:\/\/(www\.artic\.edu|api\.nga\.gov)\/iiif\//)
    }
  })

  it('lights a Monet by the day’s words: morning, as it hangs, gold at the goal, dusk past it', () => {
    expect(ARRIVAL).toBeGreaterThan(3)
    expect(PAUSE).toBeGreaterThanOrEqual(30)
    const hangs = { hi: [1, 1, 1], lo: [0, 0, 0] }
    // With no day told (the website's card), and at half the goal, the painting's own colours.
    expect(hourLight()).toEqual(hangs)
    expect(hourLight(0.5)).toEqual(hangs)
    // A cool morning before the first word, gold at the goal, rose past it; none by much.
    const morning = hourLight(0)
    expect(morning.hi[2]!).toBeGreaterThan(morning.hi[0]!)
    const gold = hourLight(1)
    expect(gold.hi[0]!).toBeGreaterThan(gold.hi[2]!)
    const dusk = hourLight(1.5)
    expect(dusk.hi[1]!).toBeLessThan(1)
    for (const d of [0, 0.2, 0.5, 0.8, 1, 1.2, 1.5])
      for (const v of hourLight(d).hi) expect(Math.abs(v - 1)).toBeLessThan(0.13)
    // The light moves on with the words, and dusk holds however far past the goal the day goes.
    expect(hourLight(0.75).hi[0]!).toBeGreaterThan(1)
    expect(hourLight(0.75).hi[0]!).toBeLessThan(gold.hi[0]!)
    expect(hourLight(4)).toEqual(dusk)
    expect(hourLight(-1)).toEqual(morning)
    // A goal is answered in the painting's own voice.
    expect(MONET.map((m) => m.cheer ?? '')).toEqual([
      'birds',
      '',
      '',
      'birds',
      'birds',
      'toll',
      'whistle',
    ])
  })

  it('turns each destination from dusk to night to dawn, or holds the sky', () => {
    const s = SYNTHWAVE[0]!
    expect(nightOf('dusk', 0.7)).toBe(0.1)
    expect(nightOf('night', 0.2)).toBe(0.5)
    expect(nightOf('turn', 1.25)).toBeCloseTo(0.25)
    // The sun sets through dusk, the moon is up at midnight, the sun rises again at dawn.
    expect(skyAt(s, 0.05).sun).toBeGreaterThan(0)
    expect(skyAt(s, 0.5).sun).toBeLessThan(-0.5)
    expect(skyAt(s, 0.5).moon).toBeGreaterThan(0.2)
    expect(skyAt(s, 0.5).stars).toBe(1)
    expect(skyAt(s, 0.99).sun).toBeGreaterThan(0.1)
    // And it wraps without a jump.
    expect(skyAt(s, 0).L.sky[0]).toEqual(skyAt(s, 1).L.sky[0])
    expect(skyAt(s, 0.0001).sun).toBeCloseTo(skyAt(s, 0.9999).sun, 2)
  })

  it('marks the day’s words with signs on the road', () => {
    expect(MILESTONES.slice(0, 4)).toEqual([100, 250, 500, 750])
    expect([...MILESTONES].sort((a, b) => a - b)).toEqual(MILESTONES)
  })

  it('keeps the driver and the sky the writer chose, and sets back what it does not know', () => {
    expect(FOCUS_DEFAULTS.driver).toBe('car')
    expect(FOCUS_DEFAULTS.sky).toBe('turn')
    expect(prefsFrom({ driver: 'bike', sky: 'night' })).toMatchObject({
      driver: 'bike',
      sky: 'night',
    })
    expect(prefsFrom({ driver: 'boat', sky: 'noon' })).toMatchObject({ driver: 'car', sky: 'turn' })
  })

  it('warms with typing, cools after, idles after a long pause, and keeps the letters', () => {
    const a = new TerminalActor()
    expect(a.heat(0)).toBe(0)
    for (let i = 0; i < 40; i++) a.typed(i * 0.2, 'abc'[i % 3])
    const hot = a.heat(8)
    expect(hot).toBeGreaterThan(0.75)
    expect(a.heat(20)).toBeLessThan(hot / 5)
    expect(a.idle(10)).toBe(0)
    expect(a.idle(8 + 40)).toBe(1)
    expect(a.letters(9, '')).toBe('bcabcabca')
    expect(a.take()).toHaveLength(40)
    expect(a.take()).toHaveLength(0)
    a.sentence(50)
    expect(a.beat(50.5, 'sentence', 1)?.u).toBeCloseTo(0.5)
    expect(a.beat(50.5, 'goal', 1)).toBeNull()
    a.celebrate(51)
    expect(a.beatsSince(50, 52).map((b) => b.kind)).toEqual(['goal'])
  })

  it('grows the live band with the heat, and plays the score’s chords', () => {
    const s = LIVE_SCORES['night-shift']!
    expect(partsAt(s, 0)).toMatchObject({ hats: 0, kick: false, clap: false })
    expect(partsAt(s, 1)).toMatchObject({ hats: 16, kick: true, fourFloor: true, clap: true })
    expect(partsAt(LIVE_SCORES['cold-boot']!, 1).kick).toBe(false)
    expect(chordOfStep(s, 0)).toEqual([9, 0, 4])
    expect(chordOfStep(s, 32)).toEqual([5, 9, 0])
    expect(chordOfStep(s, 32 * 4)).toEqual([9, 0, 4])
  })
})

describe('a nook’s font', () => {
  const base = {
    id: 'night-train',
    name: 'Night train',
    scenes: [{ id: 'lights', name: 'Lights', kind: 'image', file: 'lights.png' }],
  }

  it('is one of the standard set, or files the nook brings', () => {
    const std = parseCollection({ ...base, font: 'lora' })
    expect(std.ok && std.collection.font).toEqual({ kind: 'standard', id: 'lora' })
    const own = parseCollection({
      ...base,
      font: { name: 'Courier Prime', regular: 'fonts/cp.woff2', italic: 'fonts/cp-i.woff2' },
    })
    expect(own.ok && own.collection.font).toEqual({
      kind: 'files',
      name: 'Courier Prime',
      files: { regular: 'fonts/cp.woff2', italic: 'fonts/cp-i.woff2' },
    })
    expect(own.ok && collectionPaths(own.collection)).toEqual([
      'lights.png',
      'fonts/cp.woff2',
      'fonts/cp-i.woff2',
    ])
  })

  it('says what is wrong with one', () => {
    const bad = parseCollection({ ...base, font: 'comic' })
    expect(bad.ok).toBe(false)
    const noFile = parseCollection({ ...base, font: { name: 'Mine' } })
    expect(!noFile.ok && noFile.errors).toEqual(['font.regular: the font file for plain text'])
    const wrong = parseCollection({ ...base, font: { name: 'Mine', regular: 'x.png' } })
    expect(!wrong.ok && wrong.errors).toEqual(['font.regular: not a font file in the collection'])
  })

  it('is the page’s font until the writer picks another', () => {
    const hacker = { id: 'hacker', font: { kind: 'standard', id: 'mono' } as const }
    expect(chosenFont(null, hacker)).toBe('nook')
    expect(chosenFont(null, { id: 'still-water' })).toBe('editor')
    expect(chosenFont('nook', { id: 'still-water' })).toBe('editor')
    expect(pageFontCss(null, hacker)).toBe('var(--font-mono)')
    expect(pageFontCss('editor', hacker)).toBeNull()
    expect(fontLabel('baskerville')).toBe('Libre Baskerville')
  })
})

describe('the Mist nook', () => {
  it('holds eight places in fog, each with its sound, its track and its night', () => {
    const c = BUILT_IN.find((x) => x.id === 'mist')!
    expect(c.name).toEqual({
      en: 'Mist',
      fr: 'Brume',
      de: 'Nebel',
      es: 'Bruma',
      hi: 'धुंध',
      ja: '霧',
    })
    expect(c.scenes.map((s) => s.id)).toEqual([
      'snowfield',
      'ridges',
      'harbour',
      'pines',
      'dunes',
      'islands',
      'birches',
      'peaks',
    ])
    const hex = /^#[0-9a-f]{6}$/
    for (const s of c.scenes) {
      expect(s.source).toMatchObject({ kind: 'painted', painter: 'mist' })
      const id = (s.source as { id: string }).id
      const scene = MIST.find((p) => p.id === id)!
      expect(scene).toBeTruthy()
      expect(MIST_AMBIENCE[id]).toBeTruthy()
      expect(c.music.some((m) => m.id === s.track)).toBe(true)
      expect(s.description?.fr).toBeTruthy()
      expect(s.description?.hi).toBeTruthy()
      expect(s.description?.ja).toBeTruthy()
      expect(scene.day.length).toBeGreaterThan(0)
      expect(scene.night.length).toBeGreaterThan(0)
      for (const p of [...scene.day, ...scene.night])
        for (const v of [...p.sky, p.fog, p.far, p.near, p.ink, p.glow]) expect(v).toMatch(hex)
    }
  })

  it('plays its own soft live music first, with no drums whatever the heat', () => {
    const c = BUILT_IN.find((x) => x.id === 'mist')!
    expect(c.music.slice(0, 2).map((m) => m.id)).toEqual(['low-cloud', 'thaw'])
    for (const id of ['low-cloud', 'thaw']) {
      const s = LIVE_SCORES[id]!
      expect(s.style?.ambient).toBe(true)
      const hot = partsAt(s, 1)
      expect(hot.kick || hot.clap).toBe(false)
    }
  })
})

describe('the Far waters nook', () => {
  const src = (name: string) => readFileSync(resolve(__dirname, `../src/focus/${name}`), 'utf8')

  it('ships the crossing and its six places, each with its sound, its track and its night', () => {
    const c = BUILT_IN.find((x) => x.id === 'far-waters')!
    expect(c.name).toEqual({
      en: 'Far waters',
      fr: 'Eaux lointaines',
      de: 'Ferne Gewässer',
      es: 'Aguas lejanas',
      hi: 'सुदूर जल',
      ja: 'はるかな水辺',
    })
    expect(c.scenes.map((s) => s.id)).toEqual([
      'crossing',
      'lotus',
      'islands',
      'blades',
      'gates',
      'glowcaps',
      'moon',
    ])
    // The boat sits right of the middle, so the page leans left.
    expect(c.page).toEqual({ x: 0.3 })
    expect(c.music.slice(0, 2).map((m) => m.id)).toEqual(['far-waters', 'by-lantern'])
    for (const id of ['far-waters', 'by-lantern']) {
      const score = LIVE_SCORES[id]!
      expect(score.style?.ambient).toBe(true)
      const hot = partsAt(score, 1)
      expect(hot.kick || hot.clap).toBe(false)
    }
    const hex = /^#[0-9a-f]{6}$/
    for (const s of c.scenes) {
      expect(s.source).toMatchObject({ kind: 'painted', painter: 'waters', id: s.id })
      expect(c.music.some((m) => m.id === s.track)).toBe(true)
      expect(s.description?.fr).toBeTruthy()
      expect(s.description?.hi).toBeTruthy()
      expect(s.description?.ja).toBeTruthy()
    }
    expect(FAR_WATERS.map((w) => w.id).sort()).toEqual([...CROSSING].sort())
    for (const w of FAR_WATERS) {
      expect(FAR_WATERS_AMBIENCE[w.id]).toBeTruthy()
      for (const l of [w.day, w.night]) {
        for (const v of [...l.sky, l.fog, l.sun, ...l.cloud, ...l.water, ...l.hemi, l.ink, l.air])
          expect(v).toMatch(hex)
        expect(l.lamp).toMatch(hex)
        expect(l.ring).toMatch(hex)
      }
      // A place's night is dark in any case; the two night places are dark by day too.
      expect(w.night.dark).toBe(true)
      for (const v of Object.values(w.tints)) expect(v).toMatch(hex)
    }
    expect(watersLightText('lotus', false)).toBe(false)
    expect(watersLightText('lotus', true)).toBe(true)
    expect(watersLightText('moon', false)).toBe(true)
    expect(watersLightText('glowcaps', false)).toBe(true)
  })

  it('builds everything a place stands along the way, in that place’s colours', () => {
    for (const w of FAR_WATERS)
      for (const sc of w.scatter) {
        const parts = build(sc.prop, w.tints)
        const g = parts.lit!
        const pos = g.getAttribute('position')
        expect(pos.count, `${w.id} ${sc.prop}`).toBeGreaterThan(8)
        expect(Array.from(pos.array as Float32Array).every(Number.isFinite)).toBe(true)
        // What crosses the channel leaves room for the boat and the eye beside it.
        if (sc.place === 'span') {
          let clear = true
          for (let i = 0; i < pos.count; i++)
            if (Math.abs(pos.getX(i)) < 6.5 && pos.getY(i) > 0.3 && pos.getY(i) < 6) clear = false
          expect(clear, `${w.id} ${sc.prop} leaves the channel open`).toBe(true)
        } else if (sc.place === 'sides') expect(sc.near).toBeGreaterThanOrEqual(3)
        if (sc.glow || sc.tintGlow) expect(parts.glow, `${w.id} ${sc.prop}`).toBeTruthy()
      }
    expect(() => build('nothing', {})).toThrow()
  })

  it('crosses the six places over the day’s goal, and moves on every ten minutes left alone', () => {
    expect(CROSSING).toHaveLength(6)
    expect(watersWorldAt('crossing', 0, 0)).toBe('lotus')
    expect(watersWorldAt('crossing', 0.2, 0)).toBe('islands')
    expect(watersWorldAt('crossing', 0.5, 0)).toBe('gates')
    expect(watersWorldAt('crossing', 0.99, 0)).toBe('moon')
    // Past the goal the round starts again.
    expect(watersWorldAt('crossing', 1, 0)).toBe('lotus')
    expect(crossingLeg(0, CROSSING_MINUTES * 60 - 1)).toBe(0)
    expect(watersWorldAt('crossing', 0, CROSSING_MINUTES * 60 + 1)).toBe('islands')
    expect(watersWorldAt('crossing', 0.2, CROSSING_MINUTES * 60 + 1)).toBe('blades')
    // A place on its own stays itself, whatever the day holds.
    expect(watersWorldAt('gates', 0.9, 5000)).toBe('gates')
    expect(watersWorldAt('unknown', 0, 0)).toBe('lotus')
  })

  it('drifts when left alone, runs with the writing, and all but stops after a long pause', () => {
    const a = new WatersActor()
    expect(a.heat(0)).toBe(0)
    expect(boatSpeed(0, 0)).toBe(WATERS_DRIFT)
    for (let i = 0; i < 60; i++) a.typed(10 + i * 0.2)
    const hot = a.heat(22)
    expect(hot).toBeGreaterThan(0.7)
    expect(boatSpeed(hot, 0)).toBeGreaterThan(2)
    expect(boatSpeed(1, 0)).toBe(WATERS_FULL)
    expect(a.heat(40)).toBeLessThan(0.1)
    expect(a.idle(30)).toBe(0)
    expect(a.idle(22 + WATERS_PAUSE + 20)).toBe(1)
    expect(boatSpeed(0, 1)).toBeLessThan(WATERS_DRIFT / 4)
    // The channel bends gently, and its slope is the slope of its line.
    for (const s of [0, 37.5, 410, 9000]) {
      expect(Math.abs(wayX(s))).toBeLessThanOrEqual(14)
      expect(waySlope(s)).toBeCloseTo((wayX(s + 0.001) - wayX(s - 0.001)) / 0.002, 4)
      expect(Math.abs(waySlope(s))).toBeLessThan(0.3)
    }
  })

  it('sends the heron off the bow after a goal and brings it back to its perch', () => {
    const a = new WatersActor()
    expect(a.flying(5)).toBe(-1)
    a.celebrate(100)
    expect(a.flying(100)).toBe(0)
    expect(a.flying(100 + WATERS_FLIGHT / 2)).toBeCloseTo(0.5)
    expect(a.flying(100 + WATERS_FLIGHT)).toBe(-1)
    const start = heronFlight(0)
    const end = heronFlight(1)
    for (const p of [start, end]) {
      expect(Math.hypot(p.x, p.y, p.z)).toBeCloseTo(0, 5)
      expect(p.open).toBeCloseTo(0, 5)
    }
    const mid = heronFlight(0.5)
    expect(mid.open).toBe(1)
    expect(mid.y).toBeGreaterThan(2)
    // It never dips under the bow on its way round.
    for (let u = 0; u <= 1; u += 0.02) expect(heronFlight(u).y).toBeGreaterThanOrEqual(0)
  })

  it('leaves the 3D scene to machines that draw it with a graphics card', () => {
    expect(
      softwareRenderer('ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (LLVM 10.0.0)))'),
    ).toBe(true)
    expect(softwareRenderer('llvmpipe (LLVM 15.0.7, 256 bits)')).toBe(true)
    expect(softwareRenderer('Microsoft Basic Render Driver')).toBe(true)
    expect(softwareRenderer('Apple GPU')).toBe(false)
    expect(softwareRenderer('ANGLE (Apple, ANGLE Metal Renderer: Apple M1 Pro)')).toBe(false)
    expect(softwareRenderer('ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11)')).toBe(false)
    expect(softwareRenderer('')).toBe(false)
  })

  it('keeps three.js out of the app until the nook opens', () => {
    // Only the scene and its kit import three; the painter fetches them when it is made.
    expect(src('farWaters.ts')).not.toMatch(/from 'three/)
    expect(src('farWatersPainter.ts')).not.toMatch(/import [^t][^\n]* from 'three/)
    expect(src('farWatersPainter.ts')).toMatch(/import\('\.\/farWatersScene'\)/)
    expect(src('farWatersPainter.ts')).toMatch(/import type \{ WatersScene \}/)
    // The chooser's pictures are made ahead, one for each backdrop by day and by night, so it
    // shows the nook without the scene's code.
    const thumb = readFileSync(resolve(__dirname, '../src/components/focus/FocusThumb.vue'), 'utf8')
    expect(thumb).not.toMatch(/farWaters(Scene|Kit|Painter)/)
    const c = BUILT_IN.find((x) => x.id === 'far-waters')!
    for (const s of c.scenes)
      for (const light of ['day', 'night'])
        expect(
          existsSync(resolve(__dirname, `../src/assets/focus/far-waters/${s.id}-${light}.webp`)),
          `${s.id} ${light}`,
        ).toBe(true)
    for (const f of ['builtIn.ts', 'farWaters.ts', 'farWatersThumbs.ts'])
      expect(src(f)).not.toMatch(/from '\.\/farWaters(Scene|Kit)'/)
  })
})

describe('the After hours nook', () => {
  it('stops the night tram at seven places in a pixel town, each with its sound and its tune', async () => {
    const { BUILT_IN, AFTER_HOURS_AMBIENCE } = await import('../src/focus/builtIn')
    const c = BUILT_IN.find((x) => x.id === 'after-hours')!
    expect(c.name).toEqual({
      en: 'After hours',
      fr: 'Après minuit',
      de: 'Nach Mitternacht',
      es: 'Pasada la medianoche',
      hi: 'आधी रात के बाद',
      ja: '深夜の街',
    })
    expect(c.scenes.map((s) => s.id)).toEqual([
      'tram',
      'laundromat',
      'noodles',
      'bookshop',
      'rooftop',
      'canal',
      'terminus',
    ])
    expect(c.keys).toBe('felt')
    for (const s of c.scenes) {
      expect(s.source).toMatchObject({ kind: 'painted', painter: 'lofi', id: s.id })
      expect(AFTER_HOURS_AMBIENCE[s.id]).toBeTruthy()
      expect(c.music.some((m) => m.id === s.track)).toBe(true)
      expect(s.description?.fr).toBeTruthy()
      expect(s.description?.hi).toBeTruthy()
      expect(s.description?.ja).toBeTruthy()
    }
  })

  it('plays live lofi, every tune a band with a kit that waits for the typing', async () => {
    const { LIVE_SCORES, LiveSet } = await import('../src/focus/synth')
    for (const id of ['last-tram', 'spin-cycle', 'small-hours', 'dawn-bell']) {
      const s = LIVE_SCORES[id]!
      expect(s.style?.lofi).toBe(true)
      expect(s.drums).toBe(true)
      expect(s.arp).toHaveLength(16)
    }
    // The needle lifts a minute after the typing went cold.
    expect(LiveSet.needleUp(30)).toBe(false)
    expect(LiveSet.needleUp(61)).toBe(true)
  })

  it('sends a tram past every ten minutes and the heron across after a goal', async () => {
    const { tramAt, heronAt, TRAM_EVERY } = await import('../src/focus/afterHoursPainter')
    expect(tramAt(30)).toBe(-1)
    expect(tramAt(TRAM_EVERY + 5)).toBeCloseTo(0.5)
    expect(tramAt(TRAM_EVERY + 30)).toBe(-1)
    expect(heronAt(-5)).toBe(-1)
    expect(heronAt(5)).toBeCloseTo(0.5)
    expect(heronAt(20)).toBe(2)
    expect(heronAt(45)).toBe(-1)
  })
})

describe('the Blue hour nook', () => {
  it('is never in the app: its pictures are sold with the nook', async () => {
    const { BUILT_IN } = await import('../src/focus/builtIn')
    expect(BUILT_IN.find((x) => x.id === 'blue-hour')).toBeUndefined()
    const here = dirname(fileURLToPath(import.meta.url))
    const src = join(here, '..', 'src')
    expect(existsSync(join(src, 'assets/focus/blue-hour'))).toBe(false)
    // The painter asks for its pictures by name; it imports none.
    for (const f of ['focus/blueHour.ts', 'focus/blueHourPainter.ts'])
      expect(readFileSync(join(src, f), 'utf8')).not.toMatch(/\.(webp|png|jpe?g)\?url/)
    const seek = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
        e.isDirectory()
          ? seek(join(dir, e.name))
          : /^(wisps|bank|puffs|clouds|streaks|land|railcar|halt|grass)-(gold|rose|deep|night|small)\./.test(
                e.name,
              )
            ? [e.name]
            : [],
      )
    expect(seek(join(src, 'assets'))).toEqual([])
  })

  it('names a picture for every layer in every light, and turns through them without a jump', async () => {
    const { BLUE_HOUR, BLUE_HOUR_AMBIENCE, BLUE_HOUR_LIGHTS, LAYER_NAMES, LIGHTS, lightAt } =
      await import('../src/focus/blueHour')
    const { pictureName } = await import('../src/focus/blueHour')
    // Back to front: what drifts behind the tower, the tower, the bars in front of its foot.
    expect(LAYER_NAMES).toEqual([
      'wisps',
      'bank',
      'puffs',
      'clouds',
      'streaks',
      'land',
      'railcar',
      'halt',
      'grass',
    ])
    // Four kinds of cloud drift, each at its own pace, the nearest fastest; the tower stays.
    const { DRIFT } = await import('../src/focus/blueHour')
    expect(Object.keys(DRIFT)).toEqual(['wisps', 'bank', 'puffs', 'streaks'])
    expect(DRIFT.wisps).toBeLessThan(DRIFT.bank)
    expect(DRIFT.bank).toBeLessThan(DRIFT.puffs)
    expect('clouds' in DRIFT).toBe(false)
    expect(pictureName('clouds', 'rose')).toBe('clouds-rose')
    const hex = /^#[0-9a-f]{6}$/
    for (const light of LIGHTS)
      for (const v of Object.values(BLUE_HOUR_LIGHTS[light]).flat())
        if (typeof v === 'string') expect(v).toMatch(hex)
    for (const scene of BLUE_HOUR) {
      expect(BLUE_HOUR_AMBIENCE[scene.id]).toBeTruthy()
      for (const light of [...scene.day, ...scene.night]) expect(LIGHTS).toContain(light)
      // It opens in the first light, whole, and night is its own turn.
      expect(lightAt(scene, 0, false)).toEqual({ a: scene.day[0], b: scene.day[1], t: 0 })
      expect(lightAt(scene, 0, true).a).toBe(scene.night[0])
      // Through a whole turn, each step is a small one from the step before.
      let last = lightAt(scene, 0, false)
      for (let i = 1; i <= 4000; i++) {
        const now = lightAt(scene, i / 4000, false)
        const same = now.a === last.a && now.b === last.b
        if (same) expect(Math.abs(now.t - last.t)).toBeLessThanOrEqual(0.05)
        // One light hands over to the next only once it has become it.
        else expect([last.t, now.t, now.a]).toEqual([1, 0, last.b])
        last = now
      }
    }
  })

  it('frames the halt on any screen, the ground at its foot', async () => {
    const { ART, ART_NEED, HERON, LAMP, viewOf } = await import('../src/focus/blueHour')
    // 16:9 shows the frame from its home to its right edge, whole in height.
    const wide = viewOf(1920, 1080)
    expect(wide.s).toBeCloseTo(1.08)
    expect(wide.x).toBeCloseTo(ART.home, 0)
    expect(wide.y).toBeCloseTo(0)
    // A wider screen sees more of the left, then crops the sky rather than stretch.
    expect(viewOf(2400, 1080).x).toBeCloseTo(ART.w - 2400 / 1.08, 0)
    const band = viewOf(4000, 1000)
    expect(band.x).toBe(0)
    expect(band.y).toBeLessThan(0)
    // A phone held upright keeps the heron and the lamp, with plain sky above the frame.
    for (const [w, h] of [
      [430, 900],
      [820, 1180],
      [1024, 768],
    ] as const) {
      const v = viewOf(w, h)
      expect(v.x).toBeLessThan(HERON.x - 40)
      expect(v.x + w / v.s).toBeGreaterThan(LAMP.x + 40)
      expect(w / v.s).toBeGreaterThanOrEqual(ART_NEED - 1e-6)
      expect(v.y + ART.h * v.s).toBeCloseTo(h)
    }
  })

  it('sends the railcar off every ten minutes and brings the next one in', async () => {
    const { CAR_AWAY, CAR_EVERY, carAt } = await import('../src/focus/blueHour')
    // It waits through the first ten minutes.
    for (const t of [0, 30, CAR_EVERY - 1]) expect(carAt(t)).toBe(0)
    // Then it leaves to the left, faster and faster.
    const a = carAt(CAR_EVERY + 6)!
    const b = carAt(CAR_EVERY + 12)!
    expect(a).toBeLessThan(0)
    expect(b).toBeLessThan(a * 2)
    // The halt stands empty, and the next one comes in from the right and stops.
    expect(carAt(CAR_EVERY + 40)).toBeNull()
    const c = carAt(CAR_EVERY + CAR_AWAY + 1)!
    const d = carAt(CAR_EVERY + CAR_AWAY + 8)!
    expect(c).toBeGreaterThan(d)
    expect(d).toBeGreaterThan(0)
    expect(carAt(CAR_EVERY + CAR_AWAY + 30)).toBe(0)
  })

  it('reads the sold nook: one painter, its pictures by name, four tunes played live', () => {
    const files = Object.fromEntries(
      ['wisps', 'bank', 'puffs', 'clouds', 'streaks', 'land', 'railcar', 'halt', 'grass'].flatMap(
        (layer) =>
          ['gold', 'rose', 'deep', 'night', 'small'].map((light) => [
            `${layer}-${light}`,
            `files/${layer}-${light}.webp`,
          ]),
      ),
    )
    const tunes = ['tasogare', 'hotaru', 'kaerimichi', 'yoimachi']
    const parsed = parseCollection({
      id: 'blue-hour',
      name: { en: 'Blue hour', fr: 'L’heure bleue' },
      cover: 'cover.webp',
      scenes: [
        { id: 'halt', name: 'The halt', kind: 'painted', painter: 'dusk', files, light: true },
      ],
      music: tunes.map((id) => ({ id, title: id, file: `live:${id}` })),
      page: { x: 0.3 },
    })
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    const c = parsed.collection
    expect(c.scenes[0]!.source).toMatchObject({ kind: 'painted', painter: 'dusk', id: 'halt' })
    expect(collectionPaths(c)).toHaveLength(46)
    // Only Shiro may publish it, and with only its cover free nothing of it shows unbought.
    expect(usesShiroParts(c)).toBe(true)
    expect(partOf(c, ['cover.webp'])).toBeNull()
    // The lofi band with a koto over it, each tune on a five-note scale of its own.
    const scales = new Set<string>()
    for (const m of c.music) {
      const score = LIVE_SCORES[m.file.slice(5)]!
      expect(score.style).toMatchObject({ lofi: true, koto: true })
      const scale = score.scale!
      expect(new Set(scale).size).toBe(5)
      scales.add(
        scale
          .map((pc) => (pc - scale[0]! + 12) % 12)
          .sort((a, b) => a - b)
          .join(' '),
      )
      // The koto never leaves its strings: two octaves and a little, rising all the way.
      const notes = Array.from({ length: 11 }, (_, d) => scaleNote(scale, d))
      for (let d = 1; d < notes.length; d++) expect(notes[d]!).toBeGreaterThan(notes[d - 1]!)
      expect(notes[5]! - notes[0]!).toBe(12)
      expect(notes[0]!).toBeGreaterThanOrEqual(55)
      expect(notes[0]!).toBeLessThan(67)
      for (const n of notes) expect(scale).toContain(n % 12)
      // Its line has something to say in every bar, and never reaches past those strings.
      const line = score.arp.filter((a) => a >= 0)
      expect(line.length).toBeGreaterThanOrEqual(3)
      expect(Math.max(...line)).toBeLessThanOrEqual(8)
    }
    // Hirajoshi, yo, kumoi and in-sen: four tunings, no two the same.
    expect(scales.size).toBe(4)
  })
})

describe('the Midnight train nook', () => {
  it('is never in the app: its art and recordings are licensed for sale only', async () => {
    const { BUILT_IN } = await import('../src/focus/builtIn')
    expect(BUILT_IN.find((x) => x.id === 'midnight-train')).toBeUndefined()
    const here = dirname(fileURLToPath(import.meta.url))
    const src = join(here, '..', 'src')
    expect(existsSync(join(src, 'assets/focus/midnight-train'))).toBe(false)
    // The painter asks for its files by name; it imports none.
    for (const f of ['focus/midnightTrain.ts', 'focus/midnightTrainPainter.ts'])
      expect(readFileSync(join(src, f), 'utf8')).not.toMatch(/\.(webp|png|mp3|wav)\?url/)
    // And no file of that name has come back anywhere in the package.
    const seek = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
        e.isDirectory()
          ? seek(join(dir, e.name))
          : /^(compartment|night-sky|sunset-sky|rails-(slow|fast))\./.test(e.name)
            ? [e.name]
            : [],
      )
    expect(seek(join(src, 'assets'))).toEqual([])
  })

  it('names seven views, each with its sound bed, for the nook Cloud sells', async () => {
    const { MIDNIGHT_TRAIN, MIDNIGHT_TRAIN_AMBIENCE } = await import('../src/focus/midnightTrain')
    expect(MIDNIGHT_TRAIN.map((s) => s.id)).toEqual([
      'midnight',
      'town',
      'rain',
      'station',
      'snow',
      'sunrise',
      'sunset',
    ])
    for (const s of MIDNIGHT_TRAIN) expect(MIDNIGHT_TRAIN_AMBIENCE[s.id]).toBeTruthy()
    // A stopped train does not sound like a moving one.
    expect(MIDNIGHT_TRAIN_AMBIENCE.station).toBe('station')
    expect(MIDNIGHT_TRAIN_AMBIENCE.rain).toBe('train-rain')
  })

  it('reads a sold nook whose scenes are painted from its own files', () => {
    const nook = {
      id: 'midnight-train',
      name: { en: 'Midnight train', fr: 'Train de minuit' },
      cover: 'cover.webp',
      scenes: [
        {
          id: 'midnight',
          name: 'Midnight',
          kind: 'painted',
          painter: 'train',
          files: { compartment: 'files/compartment.webp', 'rails-slow': 'files/rails-slow.mp3' },
        },
        {
          id: 'sunset',
          name: 'Sunset',
          kind: 'painted',
          painter: 'train',
          files: { compartment: 'files/compartment.webp', 'sunset-sky': 'files/sunset-sky.webp' },
        },
      ],
      music: [{ id: 'hum', title: 'Hum', file: 'live:midnight-whisper' }],
    }
    const parsed = parseCollection(nook)
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    const c = parsed.collection
    expect(c.scenes[0]!.source).toMatchObject({ kind: 'painted', painter: 'train', id: 'midnight' })
    expect(usesShiroParts(c)).toBe(true)
    // Every file it draws with is a file of the nook, and a track played live is not.
    expect(collectionPaths(c).sort()).toEqual([
      'cover.webp',
      'files/compartment.webp',
      'files/rails-slow.mp3',
      'files/sunset-sky.webp',
    ])
    expect(partOf(c, ['cover.webp'])).toBeNull()
    // A view shows only with all its files.
    const part = partOf(c, ['files/compartment.webp', 'files/sunset-sky.webp'])!
    expect(part.scenes.map((s) => s.id)).toEqual(['sunset'])
    expect(part.music).toHaveLength(1)
    // Nobody but Shiro's own painters, and only with files to draw from.
    const bad = (scene: object) =>
      parseCollection({ ...nook, scenes: [{ id: 'x', name: 'X', kind: 'painted', ...scene }] }).ok
    expect(bad({ painter: 'pond', id: 'reeds', files: { a: 'a.webp' } })).toBe(false)
    expect(bad({ painter: 'train' })).toBe(false)
    expect(bad({ painter: 'train', files: { a: '../a.webp' } })).toBe(false)
    expect(parseCollection({ ...nook, music: [{ title: 'T', file: 'live:../x' }] }).ok).toBe(false)
    // An ordinary nook uses none of this.
    expect(
      usesShiroParts({
        scenes: [{ id: 'a', name: { en: 'A' }, source: { kind: 'image', file: 'a.jpg' } }],
        music: [{ id: 'm', title: { en: 'M' }, file: 'm.mp3' }],
      }),
    ).toBe(false)
  })

  it('plays four tunes of its own, and knows where the rails loop', async () => {
    const { LIVE_SCORES, RAIL_TICKS } = await import('../src/focus/synth')
    const { RAILS } = await import('../src/focus/midnightTrain')
    for (const id of ['midnight-whisper', 'lucid-drift', 'starlight-snooze', 'dawn-awakening']) {
      const s = LIVE_SCORES[id]!
      // Its own sound: the same band's parts, on felt and rails, with no record or tape.
      expect(s.style?.rails).toBe(true)
      expect(s.arp).toHaveLength(16)
    }
    // After hours keeps its record.
    expect(LIVE_SCORES['last-tram']!.style?.rails).toBeUndefined()
    expect(RAIL_TICKS).toEqual([0, 1, 8, 9])
    for (const r of [RAILS.slow, RAILS.fast]) expect(r.loop[1]).toBeGreaterThan(r.loop[0])
  })

  it('always covers the screen, with the window right of the page', async () => {
    const { COMPARTMENT, WINDOW, placeCompartment } = await import('../src/focus/midnightTrain')
    for (const [W, H] of [
      [1440, 900],
      [1920, 1080],
      [2560, 1080],
      [1024, 768],
      [390, 844],
      [160, 100],
    ] as const) {
      const bleed = 12
      const p = placeCompartment(W, H, bleed)
      expect(p.x).toBeLessThanOrEqual(-bleed)
      expect(p.y).toBeLessThanOrEqual(-bleed)
      expect(p.x + COMPARTMENT.w * p.s).toBeGreaterThanOrEqual(W + bleed - 0.01)
      expect(p.y + COMPARTMENT.h * p.s).toBeGreaterThanOrEqual(H + bleed - 0.01)
      // The window's middle stays on screen, past the middle of a wide one.
      const mid = p.x + (WINDOW.x + WINDOW.w / 2) * p.s
      expect(mid).toBeGreaterThan(0)
      expect(mid).toBeLessThan(W)
      if (W > H) expect(mid).toBeGreaterThan(W / 2)
    }
  })

  it('goes at the speed the writer set, and the writing pushes it when they want', async () => {
    const { TRAIN_CRUISE, trainSpeed } = await import('../src/focus/midnightTrain')
    expect(trainSpeed(0)).toBe(TRAIN_CRUISE)
    expect(trainSpeed(1)).toBeCloseTo(0.85)
    expect(trainSpeed(0.5, 0.25)).toBeGreaterThan(trainSpeed(0.1, 0.25))
    // Set to nothing, it only moves while they write.
    expect(trainSpeed(0, 0, true)).toBe(0)
    expect(trainSpeed(0.5, 0, true)).toBeGreaterThan(0)
    // Not following, the typing changes nothing.
    expect(trainSpeed(1, 0.4, false)).toBe(0.4)
    expect(trainSpeed(1, 0, false)).toBe(0)
    // The slider's top is never slowed by the typing.
    expect(trainSpeed(1, 1, true)).toBe(1)
  })

  it('keeps the train settings, and sets back what it does not know', () => {
    expect(FOCUS_DEFAULTS).toMatchObject({ trainSpeed: 0.25, trainFollows: true, trainSway: true })
    expect(prefsFrom({ trainSpeed: 0, trainFollows: false, trainSway: false })).toMatchObject({
      trainSpeed: 0,
      trainFollows: false,
      trainSway: false,
    })
    expect(prefsFrom({ trainSpeed: 7, trainFollows: 'yes', trainSway: 1 })).toMatchObject({
      trainSpeed: 0.25,
      trainFollows: true,
      trainSway: true,
    })
  })

  it("hears the rails at the train's speed: silent when stopped, fast at the top", async () => {
    const { railsAt } = await import('../src/focus/midnightTrain')
    expect(railsAt(0).level).toBe(0)
    expect(railsAt(0.25)).toEqual({ level: 1, fast: 0 })
    expect(railsAt(1)).toEqual({ level: 1, fast: 1 })
    expect(railsAt(0.5).fast).toBeGreaterThan(railsAt(0.3).fast)
  })

  it('goes through a tunnel every ten minutes and sends the heron past after a goal', async () => {
    const { TUNNEL_EVERY, TUNNEL_LENGTH, heronAt, kmOf, tunnelAt } =
      await import('../src/focus/midnightTrain')
    expect(tunnelAt(30)).toBe(-1)
    expect(tunnelAt(TUNNEL_EVERY + TUNNEL_LENGTH / 2)).toBeCloseTo(0.5)
    expect(tunnelAt(TUNNEL_EVERY + TUNNEL_LENGTH + 1)).toBe(-1)
    expect(tunnelAt(2 * TUNNEL_EVERY + 1)).toBeGreaterThan(0)
    expect(heronAt(-1)).toBe(-1)
    expect(heronAt(7)).toBeCloseTo(0.5)
    expect(heronAt(15)).toBe(-1)
    expect(kmOf(0)).toBe(0)
    expect(kmOf(49)).toBe(0)
    expect(kmOf(1000)).toBe(20)
  })
})

describe('nooks in Shiro Cloud plans', () => {
  it('keeps three nooks free whole and five in every plan, each with a free backdrop', () => {
    const free = BUILT_IN.filter((c) => !(c.id in IN_PLAN)).map((c) => c.id)
    expect(free.sort()).toEqual(['mist', 'my-space', 'still-water'])
    expect(Object.keys(IN_PLAN).sort()).toEqual([
      'after-hours',
      'far-waters',
      'hacker',
      'monet',
      'synthwave',
    ])
    for (const [id, scene] of Object.entries(IN_PLAN)) {
      const c = BUILT_IN.find((x) => x.id === id)!
      expect(c.scenes.some((s) => s.id === scene)).toBe(true)
      expect(c.scenes.length).toBeGreaterThan(1)
    }
    // The crossing goes through every place: its free part is one place.
    expect(IN_PLAN['far-waters']).not.toBe('crossing')
  })
})
