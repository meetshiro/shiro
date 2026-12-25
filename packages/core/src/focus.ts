// Focus collections (docs/focus/README.md): a name, a description, scenes around one idea, music
// and key sounds. Built-in collections ship with Shiro; later ones install like plugins, from the
// gallery or a file, and are checked by `parseCollection` before anything of theirs is shown.

/** Text in English and in Shiro's other languages; English is the fallback. */
export type Localized = {
  en: string
  fr?: string
  de?: string
  es?: string
  hi?: string
  ja?: string
}

/** What a scene shows: one of Shiro's painted scenes, a picture, a video loop, or an HTML page. */
export type SceneSource =
  | {
      kind: 'painted'
      painter:
        | 'pond'
        | 'paper'
        | 'terminal'
        | 'drive'
        | 'mist'
        | 'monet'
        | 'lofi'
        | 'train'
        | 'dusk'
        | 'waters'
      id: string
      /**
       * What this painter draws with, by the name it asks for each: a path in the collection, a URL
       * once installed. Only a nook Shiro sells has them, so its pictures stay out of the app.
       */
      files?: Record<string, string>
    }
  | { kind: 'image'; file: string }
  | { kind: 'video'; file: string }
  /** An animated page, run in a sandboxed frame with scripts but no access to Shiro or the network. */
  | { kind: 'html'; file: string }

export interface CollectionScene {
  id: string
  name: Localized
  description?: Localized
  source: SceneSource
  /** Text over this scene is light (a night scene, a dark picture). Painted scenes say for themselves. */
  light?: boolean
  /** The id of the track this scene plays until the writer picks one. */
  track?: string
}

export interface CollectionTrack {
  id: string
  title: Localized
  /** A WAV, MP3, OGG, FLAC or M4A file, or a URL the app can fetch. */
  file: string
  /** Seconds: where the loop starts and ends, for a seamless loop. Whole file when left out. */
  loop?: [number, number]
  /** Integrated loudness in LUFS; Shiro evens tracks out to the same level from it. */
  lufs?: number
  /** The scale the music is in, for tuned key sounds. */
  scale?: string
  /** When each chord starts, in seconds, and its notes (0 = C, root first), for tuned key sounds. */
  chords?: { at: number; notes: number[] }[]
}

/** Synthesised key sounds built into Shiro; a collection can also bring its own files. */
export const KEY_SETS = [
  'typewriter',
  'mech',
  'soft',
  'wood',
  'brush',
  'drops',
  'tuned',
  'felt',
  'off',
] as const
export type KeySet = (typeof KEY_SETS)[number]

export const TYPING_EFFECTS = ['ink', 'rise', 'glow', 'dab', 'none'] as const
export type TypingEffect = (typeof TYPING_EFFECTS)[number]

/** The fonts every nook offers for the page, all bundled with Shiro. */
export const FOCUS_FONTS = [
  'serif',
  'literata',
  'lora',
  'baskerville',
  'crimson',
  'source-serif',
  'cormorant',
  'sans',
  'source-sans',
  'lato',
  'mono',
  'hyperlegible',
  'dyslexic',
] as const
export type FocusFont = (typeof FOCUS_FONTS)[number]

export const FONT_FILE_FACES = ['regular', 'italic', 'bold', 'boldItalic'] as const
export type FontFileFace = (typeof FONT_FILE_FACES)[number]

/**
 * A nook's own font for the page: one of the standard ones, or font files it brings (WOFF2, WOFF,
 * TTF or OTF), named as the writer will see it.
 */
export type NookFont =
  | { kind: 'standard'; id: FocusFont }
  | {
      kind: 'files'
      name: string
      files: { regular: string } & Partial<Record<FontFileFace, string>>
    }

export interface Collection {
  id: string
  version: number
  name: Localized
  description: Localized
  author: string
  scenes: CollectionScene[]
  music: CollectionTrack[]
  keys: KeySet
  typing: TypingEffect
  /** A picture for the gallery's card: a path in the collection, or a URL once installed. */
  cover?: string
  /** Ships with Shiro. */
  builtIn?: boolean
  /** What the nook feels like, for the chooser's filters. */
  moods?: Mood[]
  /**
   * Where the page sits by default, so it leaves the scene's subject clear: the middle of the page
   * as a share of the window's width (0.5 is the centre). The writer can move it.
   */
  page?: { x: number }
  /** Who made the pictures and the music, credited on the retreat's card in Extras. */
  credits?: { art?: string; music?: string }
  /** The page's font in this nook until the writer picks another. */
  font?: NookFont
}

/** The moods a nook can carry; the chooser filters by them. */
export const MOODS = ['calm', 'nature', 'water', 'rain', 'snow', 'night', 'warm', 'city'] as const
export type Mood = (typeof MOODS)[number]

export const MAX_SCENES = 24
export const MAX_TRACKS = 24

const FILE =
  /^(?!\/)(?!.*\.\.)[\w\-./ ]+\.(png|jpe?g|webp|avif|gif|webm|mp4|html?|wav|mp3|ogg|opus|flac|m4a|woff2?|ttf|otf)$/i
const KINDS: Record<string, RegExp> = {
  image: /\.(png|jpe?g|webp|avif|gif)$/i,
  video: /\.(webm|mp4)$/i,
  html: /\.html?$/i,
  audio: /\.(wav|mp3|ogg|opus|flac|m4a)$/i,
  font: /\.(woff2?|ttf|otf)$/i,
  asset: /\.(png|jpe?g|webp|avif|gif|wav|mp3|ogg|opus|flac|m4a)$/i,
}

/** Painters a published collection may use: they draw from the files it names. */
const PUBLISHED_PAINTERS = ['train', 'dusk'] as const
/** A track played live by the app (synth.ts) has no file: `live:<score>`. */
const LIVE_TRACK = /^live:[a-z0-9][a-z0-9-]{0,63}$/
const isLiveTrack = (file: string) => LIVE_TRACK.test(file)
const isId = (v: unknown): v is string =>
  typeof v === 'string' && /^[a-z0-9][a-z0-9-]{0,63}$/.test(v)

function localized(v: unknown, path: string, errors: string[]): Localized | null {
  if (typeof v === 'string' && v.trim()) return { en: v.trim() }
  const o = v as Record<string, unknown> | null
  if (o && typeof o === 'object' && typeof o.en === 'string' && o.en.trim())
    return {
      en: o.en.trim(),
      ...(typeof o.fr === 'string' && o.fr.trim() ? { fr: o.fr.trim() } : {}),
      ...(typeof o.de === 'string' && o.de.trim() ? { de: o.de.trim() } : {}),
      ...(typeof o.es === 'string' && o.es.trim() ? { es: o.es.trim() } : {}),
      ...(typeof o.hi === 'string' && o.hi.trim() ? { hi: o.hi.trim() } : {}),
      ...(typeof o.ja === 'string' && o.ja.trim() ? { ja: o.ja.trim() } : {}),
    }
  errors.push(`${path}: needs a name in English`)
  return null
}

/** A file a collection names: inside its package, of the kind it is used as. */
function file(v: unknown, kind: keyof typeof KINDS, path: string, errors: string[]): string | null {
  if (typeof v !== 'string' || !FILE.test(v) || !KINDS[kind]!.test(v)) {
    errors.push(`${path}: not a ${kind} file in the collection`)
    return null
  }
  return v
}

/** A track's chords, when they are times in order and notes from 0 to 11. */
function chordsOf(v: unknown): { at: number; notes: number[] }[] | null {
  if (!Array.isArray(v) || !v.length || v.length > 2000) return null
  let last = -1
  for (const c of v as { at?: unknown; notes?: unknown }[]) {
    if (typeof c?.at !== 'number' || c.at < last || !Array.isArray(c.notes) || !c.notes.length)
      return null
    if (!c.notes.every((n) => Number.isInteger(n) && n >= 0 && n < 12)) return null
    last = c.at
  }
  return (v as { at: number; notes: number[] }[]).map((c) => ({ at: c.at, notes: [...c.notes] }))
}

export type Parsed = { ok: true; collection: Collection } | { ok: false; errors: string[] }

/** Checks a collection.json from outside Shiro: what is wrong is listed, nothing is guessed. */
export function parseCollection(raw: unknown): Parsed {
  const errors: string[] = []
  const o = (raw ?? {}) as Record<string, unknown>
  if (!isId(o.id)) errors.push('id: lowercase letters, digits and dashes')
  const name = localized(o.name, 'name', errors)
  const description = localized(o.description ?? o.name, 'description', errors)
  const scenes: CollectionScene[] = []
  const rawScenes = Array.isArray(o.scenes) ? o.scenes : []
  if (!rawScenes.length) errors.push('scenes: at least one')
  if (rawScenes.length > MAX_SCENES) errors.push(`scenes: at most ${MAX_SCENES}`)
  rawScenes.slice(0, MAX_SCENES).forEach((s: Record<string, unknown>, i) => {
    const at = `scenes[${i}]`
    if (!isId(s?.id)) return void errors.push(`${at}.id: lowercase letters, digits and dashes`)
    const n = localized(s.name, `${at}.name`, errors)
    const kind = s.kind
    let source: SceneSource | null = null
    if (kind === 'image' || kind === 'video' || kind === 'html') {
      const f = file(s.file, kind, `${at}.file`, errors)
      if (f) source = { kind, file: f }
    } else if (kind === 'painted') {
      const painter = s.painter as (typeof PUBLISHED_PAINTERS)[number]
      if (!PUBLISHED_PAINTERS.includes(painter))
        errors.push(`${at}.painter: ${PUBLISHED_PAINTERS.join(' or ')}`)
      const files: Record<string, string> = {}
      const named = (s.files ?? {}) as Record<string, unknown>
      for (const [k, v] of Object.entries(named)) {
        if (!isId(k)) errors.push(`${at}.files: ${k} is not a name`)
        const f = file(v, 'asset', `${at}.files.${k}`, errors)
        if (f) files[k] = f
      }
      if (!Object.keys(files).length) errors.push(`${at}.files: names what it draws with`)
      if (PUBLISHED_PAINTERS.includes(painter)) source = { kind, painter, id: s.id, files }
    } else errors.push(`${at}.kind: image, video, html or painted`)
    if (n && source)
      scenes.push({
        id: s.id,
        name: n,
        source,
        ...(s.light === true ? { light: true } : {}),
        ...(isId(s.track) ? { track: s.track } : {}),
        ...(s.description
          ? { description: localized(s.description, `${at}.description`, errors)! }
          : {}),
      })
  })
  const music: CollectionTrack[] = []
  const rawMusic = Array.isArray(o.music) ? o.music : []
  if (rawMusic.length > MAX_TRACKS) errors.push(`music: at most ${MAX_TRACKS}`)
  rawMusic.slice(0, MAX_TRACKS).forEach((m: Record<string, unknown>, i) => {
    const at = `music[${i}]`
    const f =
      typeof m?.file === 'string' && isLiveTrack(m.file)
        ? m.file
        : file(m?.file, 'audio', `${at}.file`, errors)
    const title = localized(m?.title, `${at}.title`, errors)
    const loop =
      Array.isArray(m?.loop) &&
      m.loop.length === 2 &&
      m.loop.every((x: unknown) => typeof x === 'number' && x >= 0) &&
      (m.loop[1] as number) > (m.loop[0] as number)
        ? (m.loop as [number, number])
        : undefined
    if (m?.loop !== undefined && !loop) errors.push(`${at}.loop: [start, end] in seconds`)
    const lufs = typeof m?.lufs === 'number' && m.lufs < 0 && m.lufs > -70 ? m.lufs : undefined
    if (f && title)
      music.push({
        id: isId(m.id) ? m.id : `track-${i + 1}`,
        title,
        file: f,
        ...(loop ? { loop } : {}),
        ...(lufs !== undefined ? { lufs } : {}),
        ...(typeof m.scale === 'string' ? { scale: m.scale } : {}),
        ...(chordsOf(m.chords) ? { chords: chordsOf(m.chords)! } : {}),
      })
  })
  const keys = (KEY_SETS as readonly string[]).includes(o.keys as string)
    ? (o.keys as KeySet)
    : 'drops'
  const typing = (TYPING_EFFECTS as readonly string[]).includes(o.typing as string)
    ? (o.typing as TypingEffect)
    : 'ink'
  let cover: string | undefined
  if (o.cover !== undefined) cover = file(o.cover, 'image', 'cover', errors) ?? undefined
  // Moods Shiro does not know are left out rather than refused: a newer nook still installs.
  const moods = Array.isArray(o.moods)
    ? [...new Set(o.moods.filter((m): m is Mood => (MOODS as readonly unknown[]).includes(m)))]
    : []
  const px = (o.page as { x?: unknown } | undefined)?.x
  if (o.page !== undefined && !(typeof px === 'number' && px >= 0.2 && px <= 0.8))
    errors.push('page.x: a share of the width between 0.2 and 0.8')
  const cr = (o.credits ?? null) as Record<string, unknown> | null
  const credit = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 120) : '')
  const credits =
    cr && typeof cr === 'object'
      ? {
          ...(credit(cr.art) ? { art: credit(cr.art) } : {}),
          ...(credit(cr.music) ? { music: credit(cr.music) } : {}),
        }
      : {}
  const font = fontOf(o.font, errors)
  if (errors.length || !name || !description) return { ok: false, errors }
  return {
    ok: true,
    collection: {
      id: o.id as string,
      version: typeof o.version === 'number' ? o.version : 1,
      name,
      description,
      author: typeof o.author === 'string' ? o.author : '',
      scenes,
      music,
      keys,
      typing,
      ...(cover ? { cover } : {}),
      ...(moods.length ? { moods } : {}),
      ...(typeof px === 'number' && px >= 0.2 && px <= 0.8 ? { page: { x: px } } : {}),
      ...(Object.keys(credits).length ? { credits } : {}),
      ...(font ? { font } : {}),
    },
  }
}

/** A nook's font: a standard one by id, or `{ name, regular, italic?, bold?, boldItalic? }`. */
function fontOf(v: unknown, errors: string[]): NookFont | undefined {
  if (v === undefined) return undefined
  if (typeof v === 'string') {
    if ((FOCUS_FONTS as readonly string[]).includes(v))
      return { kind: 'standard', id: v as FocusFont }
    errors.push(`font: one of ${FOCUS_FONTS.join(', ')}, or a name and its files`)
    return undefined
  }
  const o = (v ?? {}) as Record<string, unknown>
  const name = typeof o.name === 'string' ? o.name.trim().slice(0, 60) : ''
  if (!name || !/^[\p{L}\p{M}\p{N} -]+$/u.test(name)) {
    errors.push('font.name: letters, digits, spaces and dashes')
    return undefined
  }
  const files: Partial<Record<FontFileFace, string>> = {}
  for (const face of FONT_FILE_FACES) {
    if (o[face] === undefined) continue
    const f = file(o[face], 'font', `font.${face}`, errors)
    if (f) files[face] = f
  }
  if (!files.regular) {
    if (o.regular === undefined) errors.push('font.regular: the font file for plain text')
    return undefined
  }
  return { kind: 'files', name, files: files as { regular: string } & typeof files }
}

/** The files a nook's font brings, if any. */
export const fontPaths = (c: Pick<Collection, 'font'>): string[] =>
  c.font?.kind === 'files' ? Object.values(c.font.files) : []

// ------------------------------------------------------------------ the gallery

/** A published collection's files: each path its collection.json names, with its sha256 and size. */
export type CollectionFiles = Record<string, { sha256: string; bytes: number }>

/** The largest file a collection may hold, and the most all its files may weigh together. */
export const MAX_COLLECTION_FILE_BYTES = 100 * 1024 * 1024
export const MAX_COLLECTION_BYTES = 500 * 1024 * 1024

/** Every file a collection names: its cover, its scenes' files and its tracks. */
export function collectionPaths(c: Collection): string[] {
  const paths = [
    ...(c.cover ? [c.cover] : []),
    ...c.scenes.flatMap(sceneFiles),
    ...c.music.map((m) => m.file).filter((f) => !isLiveTrack(f)),
    ...fontPaths(c),
  ]
  return [...new Set(paths)]
}

/** The files a scene needs. A painted one of Shiro's own draws from nothing. */
function sceneFiles(s: CollectionScene): string[] {
  if (s.source.kind === 'painted') return Object.values(s.source.files ?? {})
  return [s.source.file]
}

/**
 * What only Shiro may publish, which Cloud refuses from anyone else: its painters and its live
 * music are part of the app, and showing them as a writer's own would be someone else's work.
 */
export function usesShiroParts(c: Pick<Collection, 'scenes' | 'music'>): boolean {
  return (
    c.scenes.some((s) => s.source.kind === 'painted') || c.music.some((m) => isLiveTrack(m.file))
  )
}

/**
 * The part of a paid nook that stays free for everyone (docs/extras.md): its cover, its first
 * backdrop and its first track. Painted backdrops have no file and are always there.
 */
export function defaultFreePaths(c: Collection): string[] {
  const scene = c.scenes.find((s) => s.source.kind !== 'painted' || s.source.files)
  const paths = [
    ...(c.cover ? [c.cover] : []),
    ...(scene ? sceneFiles(scene) : []),
    ...(c.music[0] && !isLiveTrack(c.music[0].file) ? [c.music[0].file] : []),
    ...fontPaths(c),
  ]
  return [...new Set(paths)]
}

/**
 * A collection cut to the files a writer holds: backdrops and tracks whose file is not among
 * `have` are left out, and so is the cover. Null when nothing to show is left.
 */
export function partOf(c: Collection, have: Iterable<string>): Collection | null {
  const h = new Set(have)
  const scenes = c.scenes.filter((s) => sceneFiles(s).every((f) => h.has(f)))
  if (!scenes.length) return null
  const music = c.music.filter((m) => isLiveTrack(m.file) || h.has(m.file))
  const { cover, font, ...rest } = c
  const fontKept = font && fontPaths({ font }).every((p) => h.has(p))
  return {
    ...rest,
    ...(cover && h.has(cover) ? { cover } : {}),
    ...(fontKept ? { font } : {}),
    scenes,
    music,
  }
}

/** What is wrong with a published collection's file list: every file named, none other, sizes. */
export function checkCollectionFiles(c: Collection, files: unknown): string[] {
  const errors: string[] = []
  const f = (files ?? {}) as Record<string, { sha256?: unknown; bytes?: unknown }>
  if (typeof f !== 'object' || Array.isArray(f)) return ['files: a map of path to sha256 and size']
  const named = new Set(collectionPaths(c))
  let total = 0
  for (const p of named) {
    const x = f[p]
    if (!x) {
      errors.push(`${p}: missing`)
      continue
    }
    if (typeof x.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(x.sha256))
      errors.push(`${p}: sha256 must be 64 hex digits`)
    if (
      typeof x.bytes !== 'number' ||
      !Number.isInteger(x.bytes) ||
      x.bytes <= 0 ||
      x.bytes > MAX_COLLECTION_FILE_BYTES
    )
      errors.push(`${p}: size must be at most ${MAX_COLLECTION_FILE_BYTES / 1024 / 1024} MB`)
    else total += x.bytes
  }
  for (const p of Object.keys(f))
    if (!named.has(p)) errors.push(`${p}: not named in the collection`)
  if (total > MAX_COLLECTION_BYTES)
    errors.push(`files: at most ${MAX_COLLECTION_BYTES / 1024 / 1024} MB in all`)
  return errors
}

/** The text for the app's language. */
export const say = (l: Localized | undefined, locale: string) => {
  if (!l) return ''
  const lang = locale.toLowerCase().slice(0, 2)
  return (
    (lang === 'fr' || lang === 'de' || lang === 'es' || lang === 'hi' || lang === 'ja'
      ? l[lang]
      : undefined) ?? l.en
  )
}
