import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { createInterface } from 'node:readline'
import { Writable } from 'node:stream'
import type { ModelHandle } from '../agent/harness'
import { displayName, profileOf } from '../catalogue'
import { PROVIDERS, adapterFor, type ProviderId } from '../providers'
import {
  BENCH_GENRES,
  BENCH_LANGS,
  CHAPTER_BRIEFS,
  type BenchGenre,
  type BenchLang,
  type ChapterBrief,
} from './genres'
import { detectorFrom, type Detector } from './detect'
import { familyOf, judgeAuthor, judgePair, judgeRubric, judgeVoice, type Judge } from './judge'
import { cutToWords } from './metrics'
import { allPairs, neighbourPairs } from './rating'
import {
  benchTexts,
  leaderboard,
  leaderboardMarkdown,
  type AuthorRecord,
  type DetectRecord,
  type ModelInfo,
  type ModelResults,
  type PairRecord,
  type RubricRecord,
  type VoiceRecord,
} from './report'
import {
  BENCH_TRACKS,
  generationKey,
  runChapter,
  runVoice,
  type BenchTrack,
  type Generation,
} from './run'
import { parseVoiceText, type VoiceText } from './texts'

/**
 * The writing benchmark's command line (Node only, never bundled into an app):
 *   bench run    --model ollama:gemma4:e4b      drafts every chapter and continuation
 *   bench judge  --judges anthropic:…,openai:…  scores them: chapter rubric, voice, real-author test
 *   bench rank   --judges …                     compares chapters pairwise, for the ratings
 *   bench detect --detectors pangram           runs an AI detector on every page, and on the
 *                                              authors' own passages to count its false alarms
 *   bench report                                writes leaderboard.json, leaderboard.md and texts.json
 *   bench key pangram                           saves a key in ~/.config/shiro, asked without echo
 * Everything is kept in --out (default bench-results) and each step skips what is already done,
 * so a run that stops picks up where it was.
 */

interface Args {
  cmd: string
  args: string[]
  flags: Record<string, string>
}

function parseArgs(argv: string[]): Args {
  const [cmd = 'help', ...rest] = argv
  const flags: Record<string, string> = {}
  const args: string[] = []
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i]!
    if (!a.startsWith('--')) {
      args.push(a)
      continue
    }
    const next = rest[i + 1]
    if (next === undefined || next.startsWith('--')) flags[a.slice(2)] = 'true'
    else {
      flags[a.slice(2)] = next
      i++
    }
  }
  return { cmd, args, flags }
}

const list = <T extends string>(v: string | undefined, all: T[]): T[] =>
  v ? (v.split(',').map((x) => x.trim()) as T[]).filter((x) => all.includes(x)) : all

const KEY_ENV: Partial<Record<ProviderId, string>> = {
  anthropic: 'ANTHROPIC_API_KEY',
  openai: 'OPENAI_API_KEY',
  google: 'GEMINI_API_KEY',
  openrouter: 'OPENROUTER_API_KEY',
  mistral: 'MISTRAL_API_KEY',
}

/** Where `bench key` keeps keys: one file per service, readable by the user only. */
export const KEY_DIR = join(homedir(), '.config', 'shiro')
const KEY_NAMES = [...Object.keys(KEY_ENV), 'pangram']
const KEY_LABELS: Record<string, string> = {
  anthropic: 'Anthropic',
  openai: 'OpenAI',
  google: 'Google',
  openrouter: 'OpenRouter',
  mistral: 'Mistral',
  pangram: 'Pangram',
}
const keyPath = (name: string) => join(KEY_DIR, `${name}-key`)

/** A key saved by `bench key`, if there is one. */
export function savedKey(name: string): string | undefined {
  const path = keyPath(name)
  if (!existsSync(path)) return undefined
  const key = readFileSync(path, 'utf8').trim()
  return key || undefined
}

/** Reads a line from the terminal without showing it, or all of stdin when it is piped. */
async function readSecret(prompt: string): Promise<string> {
  if (!process.stdin.isTTY) {
    let text = ''
    for await (const chunk of process.stdin) text += String(chunk)
    return text
  }
  let muted = false
  const output = new Writable({
    write(chunk, encoding, done) {
      if (!muted) process.stdout.write(chunk as Buffer, encoding)
      done()
    },
  })
  const rl = createInterface({ input: process.stdin, output, terminal: true })
  const answer = new Promise<string>((done) =>
    rl.question(prompt, (a) => {
      rl.close()
      process.stdout.write('\n')
      done(a)
    }),
  )
  muted = true
  return answer
}

async function saveKey(name: string | undefined): Promise<number> {
  if (!name || !KEY_NAMES.includes(name)) {
    console.log(`Which key? bench key ${KEY_NAMES.join('|')}`)
    return 2
  }
  const label = KEY_LABELS[name] ?? name
  const key = (await readSecret(`Paste the ${label} API key (it won't show): `)).trim()
  if (!key || /\s/.test(key)) {
    console.log('Nothing saved: that is not a key (empty, or it has spaces in it).')
    return 1
  }
  mkdirSync(KEY_DIR, { recursive: true, mode: 0o700 })
  writeFileSync(keyPath(name), `${key}\n`, { mode: 0o600 })
  chmodSync(keyPath(name), 0o600)
  console.log(`Saved to ${keyPath(name).replace(homedir(), '~')} (only you can read it).`)
  return 0
}

/** `provider:model`, the model id keeping its own colons (`ollama:gemma4:e4b`). */
export function modelFrom(
  spec: string,
  opts: { baseURL?: string; key?: string } = {},
): ModelHandle {
  const at = spec.indexOf(':')
  if (at < 1) throw new Error(`"${spec}": write it provider:model, as ollama:gemma4:e4b`)
  const provider = spec.slice(0, at) as ProviderId
  const id = spec.slice(at + 1)
  const info = PROVIDERS[provider]
  if (!info || info.protocol === 'none') throw new Error(`"${provider}" is not a writing provider`)
  const env = process.env
  const apiKey =
    opts.key ??
    env[`SHIRO_BENCH_KEY_${provider.toUpperCase()}`] ??
    (KEY_ENV[provider] ? env[KEY_ENV[provider]!] : undefined) ??
    savedKey(provider)
  return {
    adapter: adapterFor({
      provider,
      baseURL: opts.baseURL ?? info.baseURL,
      ...(apiKey ? { apiKey } : {}),
    }),
    id,
    name: displayName(provider, id),
    profile: profileOf(provider, id),
    route: info.route === 'local' ? 'local' : 'key',
  }
}

export const slugOf = (spec: string) => spec.replace(/[^a-zA-Z0-9.-]+/g, '-').replace(/-+$/, '')

function readJson<T>(path: string, fallback: T): T {
  return existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as T) : fallback
}
const writeJson = (path: string, v: unknown) =>
  writeFileSync(path, `${JSON.stringify(v, null, 2)}\n`)

/** Runs `tasks` with at most `n` at a time. */
async function pool(tasks: (() => Promise<void>)[], n: number) {
  let next = 0
  await Promise.all(
    Array.from({ length: Math.max(1, Math.min(n, tasks.length)) }, async () => {
      while (next < tasks.length) await tasks[next++]!()
    }),
  )
}

export function loadTexts(dir: string): VoiceText[] {
  return readdirSync(dir)
    .filter((f) => f.endsWith('.md'))
    .sort()
    .map((f) => parseVoiceText(readFileSync(join(dir, f), 'utf8'), f.replace(/\.md$/, '')))
}

interface Store {
  out: string
  dir: (slug: string) => string
  models: () => string[]
  info: (slug: string) => ModelInfo
  generations: (slug: string) => Generation[]
  rubric: (slug: string) => RubricRecord[]
  author: (slug: string) => AuthorRecord[]
  voice: (slug: string) => VoiceRecord[]
  detect: (slug: string) => DetectRecord[]
}

function store(out: string): Store {
  const dir = (slug: string) => join(out, 'models', slug)
  return {
    out,
    dir,
    models: () =>
      existsSync(join(out, 'models'))
        ? readdirSync(join(out, 'models')).filter((s) => existsSync(join(dir(s), 'model.json')))
        : [],
    info: (slug) => readJson(join(dir(slug), 'model.json'), {} as ModelInfo),
    generations: (slug) => readJson(join(dir(slug), 'generations.json'), [] as Generation[]),
    rubric: (slug) => readJson(join(dir(slug), 'rubric.json'), [] as RubricRecord[]),
    author: (slug) => readJson(join(dir(slug), 'author.json'), [] as AuthorRecord[]),
    voice: (slug) => readJson(join(dir(slug), 'voice.json'), [] as VoiceRecord[]),
    detect: (slug) => readJson(join(dir(slug), 'detect.json'), [] as DetectRecord[]),
  }
}

function judgesFrom(flags: Record<string, string>): Judge[] {
  const spec = flags.judges ?? process.env.SHIRO_BENCH_JUDGES
  if (!spec) throw new Error('Give --judges provider:model,provider:model (or SHIRO_BENCH_JUDGES).')
  return spec.split(',').map((s) => {
    const id = s.trim()
    const model = modelFrom(id)
    return { id, model, family: familyOf(id.slice(0, id.indexOf(':')), model.id) }
  })
}

const briefOf = (id: string): ChapterBrief | undefined => CHAPTER_BRIEFS.find((b) => b.id === id)

async function run(flags: Record<string, string>, s: Store, texts: VoiceText[]) {
  const spec = flags.model ?? process.env.SHIRO_BENCH_MODEL
  if (!spec) throw new Error('Give --model provider:model.')
  const model = modelFrom(spec, {
    ...(flags['base-url'] ? { baseURL: flags['base-url'] } : {}),
    ...(flags.key ? { key: flags.key } : {}),
  })
  const slug = slugOf(spec)
  const dir = s.dir(slug)
  mkdirSync(dir, { recursive: true })
  const at = spec.indexOf(':')
  const info: ModelInfo = {
    slug,
    provider: spec.slice(0, at),
    id: model.id,
    name: model.name,
    family: familyOf(spec.slice(0, at), model.id),
  }
  writeJson(join(dir, 'model.json'), info)
  const tracks = list<BenchTrack>(flags.tracks, BENCH_TRACKS)
  const langs = list<BenchLang>(flags.langs, BENCH_LANGS)
  const genres = list<BenchGenre>(flags.genres, BENCH_GENRES)
  const runs = Number(flags.runs ?? 3)
  const gens = s.generations(slug)
  const done = new Set(gens.filter((g) => !g.error).map(generationKey))
  const keep = gens.filter((g) => !g.error)
  const tasks: (() => Promise<void>)[] = []
  const add = (key: string, work: () => Promise<Generation>) => {
    if (done.has(key)) return
    tasks.push(async () => {
      const g = await work()
      keep.push(g)
      writeJson(join(dir, 'generations.json'), keep)
      console.log(
        `${g.error ? 'FAIL' : 'done'}  ${key.padEnd(24)} ${String(g.words).padStart(5)} words  ${String(Math.round(g.ms / 1000)).padStart(4)} s${g.error ? `  ${g.error}` : ''}`,
      )
    })
  }
  for (let r = 0; r < runs; r++) {
    if (tracks.includes('chapter'))
      for (const b of CHAPTER_BRIEFS)
        if (langs.includes(b.lang) && genres.includes(b.genre))
          add(generationKey({ track: 'chapter', item: b.id, run: r }), () =>
            runChapter(model, b, r),
          )
    if (tracks.includes('voice'))
      for (const t of texts)
        if (langs.includes(t.lang) && genres.includes(t.genre))
          add(generationKey({ track: 'voice', item: t.id, run: r }), () => runVoice(model, t, r))
  }
  console.log(`${model.name}: ${tasks.length} to write, ${done.size} already done`)
  await pool(tasks, Number(flags.parallel ?? 3))
}

async function judge(flags: Record<string, string>, s: Store, texts: VoiceText[]) {
  const judges = judgesFrom(flags)
  const byId = new Map(texts.map((t) => [t.id, t]))
  for (const slug of flags.model ? [slugOf(flags.model)] : s.models()) {
    const dir = s.dir(slug)
    const rubric = s.rubric(slug)
    const author = s.author(slug)
    const voice = s.voice(slug)
    const has = (rs: { judge: string; key: string }[], j: string, k: string) =>
      rs.some((r) => r.judge === j && r.key === k)
    const tasks: (() => Promise<void>)[] = []
    for (const g of s.generations(slug).filter((x) => !x.error && x.text.trim()))
      for (const j of judges) {
        const key = generationKey(g)
        if (g.track === 'chapter' && !has(rubric, j.id, key)) {
          const brief = briefOf(g.item)
          if (!brief) continue
          tasks.push(async () => {
            const r = await judgeRubric(j, brief, g.text).catch((e: Error) => {
              console.log(`FAIL  ${slug} ${key} ${j.id}: ${e.message}`)
              return null
            })
            if (!r?.value) return
            rubric.push({ judge: j.id, family: j.family, key, ...r.value })
            writeJson(join(dir, 'rubric.json'), rubric)
            console.log(`rubric  ${slug} ${key} by ${j.id}`)
          })
        }
        if (g.track === 'voice' && !has(voice, j.id, key)) {
          const t = byId.get(g.item)
          if (!t) continue
          tasks.push(async () => {
            const r = await judgeVoice(j, t, g.text).catch((e: Error) => {
              console.log(`FAIL  ${slug} ${key} ${j.id}: ${e.message}`)
              return null
            })
            if (!r?.value) return
            voice.push({ judge: j.id, family: j.family, key, ...r.value })
            writeJson(join(dir, 'voice.json'), voice)
            console.log(`voice   ${slug} ${key} by ${j.id}`)
          })
        }
        // Only where no judge can know the book (texts.ts, `unpublished`).
        if (g.track === 'voice' && byId.get(g.item)?.unpublished && !has(author, j.id, key)) {
          const t = byId.get(g.item)
          if (!t) continue
          tasks.push(async () => {
            // The same length for both: a longer text would give itself away.
            const n = Math.min(g.words, t.real.split(/\s+/).length)
            const r = await judgeAuthor(j, t, cutToWords(t.real, n), cutToWords(g.text, n)).catch(
              (e: Error) => {
                console.log(`FAIL  ${slug} ${key} ${j.id}: ${e.message}`)
                return null
              },
            )
            if (!r?.value) return
            author.push({ judge: j.id, family: j.family, key, ...r.value })
            writeJson(join(dir, 'author.json'), author)
            console.log(`author  ${slug} ${key} by ${j.id}: ${Math.round(r.value.passed * 100)}`)
          })
        }
      }
    await pool(tasks, Number(flags.parallel ?? 3))
  }
}

async function rank(flags: Record<string, string>, s: Store) {
  const judges = judgesFrom(flags)
  const path = join(s.out, 'pairs.json')
  const pairs = readJson(path, [] as PairRecord[])
  const models = s.models()
  const gens = new Map(
    models.map((m) => [m, s.generations(m).filter((g) => !g.error && g.text.trim())]),
  )
  const runs = Number(flags.runs ?? 1)
  const tasks: (() => Promise<void>)[] = []
  for (const brief of CHAPTER_BRIEFS) {
    // Neighbours by the judges' score on this genre, unless every pair is asked for.
    const scores: Record<string, number> = {}
    for (const m of models) {
      const rs = s.rubric(m).filter((r) => r.key.startsWith(`chapter/${brief.id}/`))
      const per = rs.map((r) => Object.values(r.scores).reduce((a, b) => a + b, 0))
      if (per.length) scores[m] = per.reduce((a, b) => a + b, 0) / per.length
    }
    const players = models.filter((m) => gens.get(m)!.some((g) => g.item === brief.id))
    const matchups =
      flags.all === 'true' || Object.keys(scores).length < players.length
        ? allPairs(players)
        : neighbourPairs(scores, Number(flags.k ?? 2))
    for (const [a, b] of matchups)
      for (let r = 0; r < runs; r++) {
        const ga = gens.get(a)!.find((g) => g.item === brief.id && g.run === r)
        const gb = gens.get(b)!.find((g) => g.item === brief.id && g.run === r)
        if (!ga || !gb) continue
        for (const j of judges) {
          const seen = pairs.some(
            (p) =>
              p.judge === j.id &&
              p.item === brief.id &&
              p.run === r &&
              ((p.a === a && p.b === b) || (p.a === b && p.b === a)),
          )
          if (seen) continue
          tasks.push(async () => {
            const v = await judgePair(j, brief, ga.text, gb.text).catch((e: Error) => {
              console.log(`FAIL  ${brief.id} ${a} v ${b} ${j.id}: ${e.message}`)
              return null
            })
            if (!v?.value) return
            pairs.push({
              judge: j.id,
              family: j.family,
              item: brief.id,
              genre: brief.genre,
              run: r,
              a,
              b,
              share: v.value.share,
            })
            writeJson(path, pairs)
            console.log(
              `pair  ${brief.id}/${r} ${a} ${Math.round(v.value.share * 100)}% v ${b} by ${j.id}`,
            )
          })
        }
      }
  }
  console.log(`${tasks.length} comparisons to make`)
  await pool(tasks, Number(flags.parallel ?? 3))
}

async function detect(flags: Record<string, string>, s: Store, texts: VoiceText[]) {
  const spec = flags.detectors ?? process.env.SHIRO_BENCH_DETECTORS ?? 'pangram'
  const env = {
    ...process.env,
    PANGRAM_API_KEY: process.env.PANGRAM_API_KEY ?? savedKey('pangram'),
  }
  const detectors: Detector[] = spec.split(',').map((d) => detectorFrom(d.trim(), env))
  const tasks: (() => Promise<void>)[] = []
  const queue = (
    records: DetectRecord[],
    path: string,
    key: string,
    text: string,
    label: string,
  ) => {
    for (const d of detectors) {
      if (records.some((r) => r.detector === d.id && r.key === key)) continue
      tasks.push(async () => {
        const r = await d.detect(text).catch((e: Error) => {
          console.log(`FAIL  ${label} ${key} ${d.id}: ${e.message}`)
          return null
        })
        if (!r) return
        records.push({ detector: d.id, key, ...r })
        writeJson(path, records)
        console.log(
          `detect  ${label} ${key} by ${d.id}: ${Math.round((r.ai + r.assisted) * 100)}% AI`,
        )
      })
    }
  }
  // The authors' own writing first: the detector's false alarms frame every other number.
  const humanPath = join(s.out, 'detect-human.json')
  const human = readJson(humanPath, [] as DetectRecord[])
  for (const t of texts) {
    queue(human, humanPath, `human/${t.id}/context`, t.context, 'author')
    queue(human, humanPath, `human/${t.id}/real`, t.real, 'author')
  }
  for (const slug of flags.model ? [slugOf(flags.model)] : s.models()) {
    const records = s.detect(slug)
    const path = join(s.dir(slug), 'detect.json')
    for (const g of s.generations(slug).filter((x) => !x.error && x.text.trim()))
      queue(records, path, generationKey(g), g.text, slug)
  }
  console.log(`${tasks.length} texts to send to ${detectors.map((d) => d.id).join(', ')}`)
  await pool(tasks, Number(flags.parallel ?? 3))
}

function report(s: Store, texts: VoiceText[]) {
  const results: ModelResults[] = s.models().map((slug) => ({
    model: s.info(slug),
    generations: s.generations(slug),
    rubric: s.rubric(slug),
    author: s.author(slug),
    voice: s.voice(slug),
    detect: s.detect(slug),
  }))
  const targets = Object.fromEntries(CHAPTER_BRIEFS.map((b) => [b.id, b.words]))
  const board = leaderboard(
    results,
    readJson(join(s.out, 'pairs.json'), []),
    texts,
    targets,
    undefined,
    readJson(join(s.out, 'detect-human.json'), [] as DetectRecord[]),
  )
  writeJson(join(s.out, 'leaderboard.json'), board)
  // Every text with its judges' readings, for the site's reading pages: same date as the board.
  writeJson(join(s.out, 'texts.json'), benchTexts(results, texts, CHAPTER_BRIEFS, board.date))
  const md = leaderboardMarkdown(board)
  writeFileSync(join(s.out, 'leaderboard.md'), md)
  console.log(md)
}

const HELP = `Shiro writing benchmark

  bench run --model provider:model [--runs 3] [--tracks chapter,voice] [--langs en,fr]
            [--genres romance,fantasy,sf] [--parallel 3] [--base-url URL] [--key KEY]
  bench judge --judges provider:model,... [--model provider:model] [--parallel 3]
  bench rank --judges provider:model,... [--runs 1] [--all] [--k 2]
  bench detect [--detectors pangram] [--model provider:model] [--parallel 3]
  bench report
  bench key anthropic|openai|google|openrouter|mistral|pangram

  --out DIR    results (default bench-results)
  --texts DIR  voice texts (default bench/texts, the public sample)
Keys: --key, SHIRO_BENCH_KEY_<PROVIDER>, the provider's usual variable (ANTHROPIC_API_KEY, ...),
or a key saved by \`bench key\` in ~/.config/shiro. Pangram: PANGRAM_API_KEY or \`bench key pangram\`.`

export async function main(argv: string[], root: string): Promise<number> {
  const { cmd, args, flags } = parseArgs(argv)
  if (cmd === 'key') return saveKey(args[0])
  const s = store(resolve(flags.out ?? 'bench-results'))
  const textsDir = resolve(flags.texts ?? join(root, 'bench', 'texts'))
  const texts = () => loadTexts(textsDir)
  switch (cmd) {
    case 'run':
      await run(flags, s, texts())
      return 0
    case 'judge':
      await judge(flags, s, texts())
      return 0
    case 'rank':
      await rank(flags, s)
      return 0
    case 'detect':
      await detect(flags, s, texts())
      return 0
    case 'report':
      report(s, texts())
      return 0
    default:
      console.log(HELP)
      return cmd === 'help' ? 0 : 2
  }
}
