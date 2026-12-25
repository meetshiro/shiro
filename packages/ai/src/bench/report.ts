import { PROVIDERS, type ProviderId } from '../providers'
import {
  BENCH_GENRES,
  BENCH_LANGS,
  GENRE_NAMES,
  criteriaFor,
  type BenchGenre,
  type BenchLang,
  type BriefEntry,
  type ChapterBrief,
} from './genres'
import { AUTHOR_TEST_CONTEXT, VOICE_CRITERIA } from './judge'
import {
  RECALLED_RUN,
  cutToWords,
  longestShared,
  profileOf,
  repetitionOf,
  styleMatch,
  tellsOf,
} from './metrics'
import { fitRatings, type Match } from './rating'
import { generationKey, type Generation } from './run'
import { flaggedShare, type Detection } from './detect'
import type { VoiceText } from './texts'

/** The benchmark's results as stored, one model at a time, and the leaderboard they make. */
export interface ModelInfo {
  slug: string
  provider: string
  id: string
  name: string
  family: string
}

export interface RubricRecord {
  judge: string
  family: string
  /** The generation's key (`generationKey`). */
  key: string
  scores: Record<string, number>
  notes: string
}

export interface AuthorRecord {
  judge: string
  family: string
  key: string
  passed: number
  notes: string
}

/** The voice judge's scores of one continuation, 0 to 10 by criterion (judge.ts, `judgeVoice`). */
export interface VoiceRecord {
  judge: string
  family: string
  key: string
  scores: Record<string, number>
  notes: string
}

export interface PairRecord {
  judge: string
  family: string
  /** The brief's id and the run both chapters come from. */
  item: string
  genre: BenchGenre
  run: number
  /** Model slugs; `share` is how much `a` won. */
  a: string
  b: string
  share: number
}

/** An AI detector's reading of one generation, or of an author's own text (detect.ts). */
export interface DetectRecord extends Detection {
  detector: string
  /** `generationKey` for a model's page; `human/<text id>/context|real` for the authors'. */
  key: string
}

export interface ModelResults {
  model: ModelInfo
  generations: Generation[]
  rubric: RubricRecord[]
  author: AuthorRecord[]
  voice?: VoiceRecord[]
  detect?: DetectRecord[]
}

/** The three scores a language can be read by on its own (ratings are fitted over both). */
export interface LangScores {
  chapter: number | null
  voice: number | null
  style: number | null
  author: number | null
  /** How much of its writing an AI detector flagged, 0 to 100: lower passes better as human. */
  detected: number | null
}

export interface GenreRow {
  /** Chapter 1: the judges' mean score, 0 to 100. */
  chapter: number | null
  /**
   * Chapter 1: the pairwise rating, only when `bench rank` has run. Not shown and not used to rank:
   * every text is judged on its own. Kept to break ties between models a point or two apart.
   */
  elo: number | null
  /** Continue in voice: how well the voice holds, the voice judge's mean score, 0 to 100. */
  voice: number | null
  /**
   * Continue in voice, unpublished texts only: how far judges took the model's words for the
   * author's, 0 to 100 (50: could not tell). Null until such texts are run.
   */
  author: number | null
  /** Continue in voice: style closeness to the author, 0 to 100. */
  style: number | null
  /** Chapters and continuations: how much an AI detector flagged as AI, 0 to 100. */
  detected: number | null
  /** Continuations that copied the real text (a run of `RECALLED_RUN` words or more). */
  recalled: number
  /** Chapter 1: mean words, and the share within 20% of the target. */
  words: number | null
  onLength: number | null
  tells: number
  repetition: number
  /** Each criterion's mean, 0 to 10. */
  criteria: Record<string, number>
  langs: Record<BenchLang, LangScores>
}

export interface LeaderRow {
  model: ModelInfo
  /** Runs on the writer's own computer (llama.cpp, Ollama, LM Studio). */
  local: boolean
  genres: Record<BenchGenre, GenreRow>
  langs: Record<BenchLang, LangScores>
  chapter: number | null
  elo: number | null
  voice: number | null
  style: number | null
  author: number | null
  detected: number | null
  usd: number | null
  /** Mean seconds per generation. */
  seconds: number
  errors: number
}

export interface Leaderboard {
  date: string
  judges: string[]
  /** The author's own style score against their passage, per voice text: the ceiling. */
  selfStyle: Record<string, number>
  rows: LeaderRow[]
  /** The detectors used, and how much of the authors' own passages they flagged: their false alarms. */
  detectors?: string[]
  humanDetected?: Record<BenchLang, number | null>
  /** By model slug and brief id: how each model's chapter 1 opens (its first run). */
  excerpts: Record<string, Record<string, string>>
  /** Made-up numbers to lay out a page with, never published. */
  sample?: boolean
}

/** How much of each chapter the leaderboard quotes. */
export const EXCERPT_WORDS = 180

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null)
const round = (x: number | null, d = 1) => (x === null ? null : Math.round(x * 10 ** d) / 10 ** d)

/** A judge's records about its own family's model are dropped when another judge spoke. */
function fair<T extends { family: string }>(records: T[], family: string): T[] {
  const others = records.filter((r) => r.family !== family)
  return others.length ? others : records
}

function chapterTarget(g: Generation, targets: Record<string, number>) {
  return targets[g.item] ?? 4000
}

export function leaderboard(
  results: ModelResults[],
  pairs: PairRecord[],
  texts: VoiceText[],
  targets: Record<string, number>,
  date = new Date().toISOString().slice(0, 10),
  human: DetectRecord[] = [],
): Leaderboard {
  const byId = new Map(texts.map((t) => [t.id, t]))
  const selfStyle: Record<string, number> = {}
  for (const t of texts)
    selfStyle[t.id] = styleMatch(profileOf(t.real, t.lang), profileOf(t.context, t.lang))
  const families = new Map(results.map((r) => [r.model.slug, r.model.family]))
  const fairPairs = (ps: PairRecord[]) => {
    const groups = new Map<string, PairRecord[]>()
    for (const p of ps) {
      const k = `${p.item}/${p.run}/${p.a}/${p.b}`
      groups.set(k, [...(groups.get(k) ?? []), p])
    }
    return [...groups.values()].flatMap((g) => {
      const clean = g.filter(
        (p) => p.family !== families.get(p.a) && p.family !== families.get(p.b),
      )
      return clean.length ? clean : g
    })
  }
  const ratings = Object.fromEntries(
    BENCH_GENRES.map((genre) => [
      genre,
      fitRatings(
        fairPairs(pairs.filter((p) => p.genre === genre)).map((p): Match => ({
          a: p.a,
          b: p.b,
          share: p.share,
        })),
      ),
    ]),
  ) as Record<BenchGenre, Record<string, number>>
  const overall = fitRatings(fairPairs(pairs).map((p) => ({ a: p.a, b: p.b, share: p.share })))

  const rows = results.map((res): LeaderRow => {
    const fam = res.model.family
    const ok = res.generations.filter((g) => !g.error && g.text.trim())
    const genres = {} as Record<BenchGenre, GenreRow>
    for (const genre of BENCH_GENRES) {
      const chapters = ok.filter((g) => g.track === 'chapter' && g.genre === genre)
      const voices = ok.filter((g) => g.track === 'voice' && g.genre === genre)
      const criteria: Record<string, number[]> = {}
      const chapterScores = chapters.flatMap((g) => {
        const rs = fair(
          res.rubric.filter((r) => r.key === generationKey(g)),
          fam,
        )
        for (const r of rs)
          for (const [k, v] of Object.entries(r.scores)) (criteria[k] ??= []).push(v)
        const per = rs.map((r) => mean(Object.values(r.scores))!)
        return per.length ? [{ lang: g.lang, score: mean(per)! * 10 }] : []
      })
      let recalled = 0
      const voiceScores: { lang: BenchLang; score: number }[] = []
      const authorScores: { lang: BenchLang; score: number }[] = []
      const styleScores: { lang: BenchLang; score: number }[] = []
      for (const g of voices) {
        const t = byId.get(g.item)
        if (!t) continue
        if (longestShared(g.text, t.real) >= RECALLED_RUN) {
          recalled++
          continue
        }
        styleScores.push({
          lang: g.lang,
          score: styleMatch(profileOf(g.text, g.lang), profileOf(t.context, t.lang)),
        })
        const vs = fair(
          (res.voice ?? []).filter((r) => r.key === generationKey(g)),
          fam,
        )
        if (vs.length)
          voiceScores.push({
            lang: g.lang,
            score: mean(vs.map((r) => mean(Object.values(r.scores))!))! * 10,
          })
        // A judge who may know the book picks the original every time: published texts don't count.
        if (!t.unpublished) continue
        const rs = fair(
          res.author.filter((r) => r.key === generationKey(g)),
          fam,
        )
        if (rs.length)
          authorScores.push({ lang: g.lang, score: mean(rs.map((r) => r.passed))! * 100 })
      }
      const detectScores = [...chapters, ...voices].flatMap((g) => {
        const ds = (res.detect ?? []).filter((d) => d.key === generationKey(g))
        return ds.length ? [{ lang: g.lang, score: mean(ds.map(flaggedShare))! }] : []
      })
      const of = (xs: { lang: BenchLang; score: number }[], lang?: BenchLang) =>
        round(mean(xs.filter((x) => !lang || x.lang === lang).map((x) => x.score)))
      const all = [...chapters, ...voices]
      genres[genre] = {
        chapter: of(chapterScores),
        elo: ratings[genre][res.model.slug] ?? null,
        voice: of(voiceScores),
        style: of(styleScores),
        author: of(authorScores),
        detected: of(detectScores),
        langs: Object.fromEntries(
          BENCH_LANGS.map((l) => [
            l,
            {
              chapter: of(chapterScores, l),
              voice: of(voiceScores, l),
              style: of(styleScores, l),
              author: of(authorScores, l),
              detected: of(detectScores, l),
            },
          ]),
        ) as Record<BenchLang, LangScores>,
        recalled,
        words: round(mean(chapters.map((g) => g.words)), 0),
        onLength: round(
          mean(
            chapters.map((g) => {
              const t = chapterTarget(g, targets)
              return g.words >= t * 0.8 && g.words <= t * 1.2 ? 1 : 0
            }),
          ),
          2,
        ),
        tells: round(mean(all.map((g) => tellsOf(g.text, g.lang as BenchLang).per1k))) ?? 0,
        repetition: round(mean(all.map((g) => repetitionOf(g.text))), 3) ?? 0,
        criteria: Object.fromEntries(
          Object.entries(criteria).map(([k, v]) => [k, round(mean(v))!]),
        ),
      }
    }
    const pick = (f: (r: GenreRow) => number | null) =>
      round(mean(BENCH_GENRES.map((g) => f(genres[g])).filter((x): x is number => x !== null)))
    const langs = Object.fromEntries(
      BENCH_LANGS.map((l) => [
        l,
        {
          chapter: pick((r) => r.langs[l].chapter),
          voice: pick((r) => r.langs[l].voice),
          style: pick((r) => r.langs[l].style),
          author: pick((r) => r.langs[l].author),
          detected: pick((r) => r.langs[l].detected),
        },
      ]),
    ) as Record<BenchLang, LangScores>
    const priced = res.generations.filter((g) => g.usd !== undefined)
    return {
      model: res.model,
      local: PROVIDERS[res.model.provider as ProviderId]?.route === 'local',
      genres,
      langs,
      chapter: pick((r) => r.chapter),
      elo: overall[res.model.slug] ?? null,
      voice: pick((r) => r.voice),
      style: pick((r) => r.style),
      author: pick((r) => r.author),
      detected: pick((r) => r.detected),
      usd: priced.length
        ? round(
            priced.reduce((s, g) => s + g.usd!, 0),
            2,
          )
        : null,
      seconds: round(mean(res.generations.map((g) => g.ms / 1000)), 0) ?? 0,
      errors: res.generations.filter((g) => g.error).length,
    }
  })
  // Ranked by the scores each text earned on its own: chapter 1, then voice.
  rows.sort((x, y) => (y.chapter ?? 0) - (x.chapter ?? 0) || (y.voice ?? 0) - (x.voice ?? 0))
  const judges = [
    ...new Set(
      results.flatMap((r) => [...r.rubric, ...r.author, ...(r.voice ?? [])].map((x) => x.judge)),
    ),
  ].sort()
  const excerpts: Record<string, Record<string, string>> = {}
  for (const res of results) {
    const firsts = new Map<string, Generation>()
    for (const g of res.generations)
      if (g.track === 'chapter' && !g.error && g.text.trim()) {
        const had = firsts.get(g.item)
        if (!had || g.run < had.run) firsts.set(g.item, g)
      }
    excerpts[res.model.slug] = Object.fromEntries(
      [...firsts].map(([item, g]) => [item, cutToWords(g.text, EXCERPT_WORDS)]),
    )
  }
  const detects = [...results.flatMap((r) => r.detect ?? []), ...human]
  const humanOf = (l: BenchLang) =>
    round(
      mean(human.filter((d) => byId.get(d.key.split('/')[1] ?? '')?.lang === l).map(flaggedShare)),
    )
  return {
    date,
    judges,
    selfStyle,
    rows,
    excerpts,
    ...(detects.length
      ? {
          detectors: [...new Set(detects.map((d) => d.detector))].sort(),
          humanDetected: { en: humanOf('en'), fr: humanOf('fr') },
        }
      : {}),
  }
}

/** One judge's reading of one text, kept whole so a reader can check the score against the page. */
export interface TextJudgement {
  judge: string
  scores: Record<string, number>
  notes: string
  /** False when the report left it out: a judge scoring its own family while another judge spoke. */
  counted: boolean
}

/** What the benchmark found in one text, besides the judges. */
interface TextMeasures {
  run: number
  text: string
  words: number
  /** Guard findings Shiro left on the text. */
  findings: number
  /** The judges' counted scores, 0 to 100, and each criterion's mean, 0 to 10. */
  score: number | null
  criteria: Record<string, number>
  judgements: TextJudgement[]
  /** Shiro's AI tells found in the text, each phrase once, as the guards spell them. */
  tells: string[]
  repetition: number
  /** How much of it an AI detector flagged, 0 to 100, when one has read it. */
  detected: number | null
  seconds: number
  usd: number | null
}

export type ChapterText = TextMeasures

export interface VoicePage extends TextMeasures {
  /** It shares `RECALLED_RUN` words in a row with the author's real page: left out of the scores. */
  recalled: boolean
  /** Style closeness to the passage, 0 to 100 (the author's own is `BenchPassage.selfStyle`). */
  style: number | null
  /** The real-author test, unpublished texts only, 0 to 100 (50: the judge could not tell). */
  author: number | null
}

/** What the model was given for chapter 1, as the writer would have set it up. */
export interface BenchBrief {
  genre: BenchGenre
  lang: BenchLang
  title: string
  scene: string
  synopsis: string
  beats: string[]
  pov: string
  cast: string[]
  location: string
  entries: Pick<BriefEntry, 'kind' | 'name' | 'body'>[]
  words: number
}

/**
 * The passage a voice page goes on from. An unpublished text, written for the benchmark, carries
 * no words here: shown, it would no longer be a text no judge can know.
 */
export interface BenchPassage {
  genre: BenchGenre
  lang: BenchLang
  unpublished: boolean
  title: string | null
  author: string | null
  source: string | null
  /** The end of the passage, as the voice judge read it. */
  passage: string | null
  /** The author's own next words, which neither the model nor the voice judge saw. */
  real: string | null
  /** The author's own style score against the passage: the ceiling for `VoicePage.style`. */
  selfStyle: number
}

/** Every text of a run, with what each judge said of it: the pages a reader checks the scores on. */
export interface BenchTexts {
  date: string
  /** The criteria in the order the judges were asked, by track (and genre for chapter 1). */
  criteria: { chapter: Record<BenchGenre, string[]>; voice: string[] }
  briefs: Record<string, BenchBrief>
  passages: Record<string, BenchPassage>
  models: Record<
    string,
    { model: ModelInfo; items: Record<string, { chapter: ChapterText[]; voice: VoicePage[] }> }
  >
}

function judged(records: (RubricRecord | VoiceRecord)[], family: string) {
  const counted = new Set<RubricRecord | VoiceRecord>(fair(records, family))
  const judgements = records.map((r) => ({
    judge: r.judge,
    scores: r.scores,
    notes: r.notes,
    counted: counted.has(r),
  }))
  const used = records.filter((r) => counted.has(r))
  const keys = [...new Set(used.flatMap((r) => Object.keys(r.scores)))]
  const criteria = Object.fromEntries(
    keys.map((k) => [k, round(mean(used.flatMap((r) => (k in r.scores ? [r.scores[k]!] : []))))!]),
  )
  const score = round(mean(used.map((r) => mean(Object.values(r.scores))! * 10)))
  return { judgements, criteria, score }
}

/** Every text with its judges' readings, the briefs and the public passages (`bench report`). */
export function benchTexts(
  results: ModelResults[],
  texts: VoiceText[],
  briefs: ChapterBrief[],
  date = new Date().toISOString().slice(0, 10),
): BenchTexts {
  const byId = new Map(texts.map((t) => [t.id, t]))
  const models: BenchTexts['models'] = {}
  for (const res of results) {
    const fam = res.model.family
    const items: Record<string, { chapter: ChapterText[]; voice: VoicePage[] }> = {}
    const ok = res.generations
      .filter((g) => !g.error && g.text.trim())
      .sort((a, b) => a.item.localeCompare(b.item) || a.run - b.run)
    for (const g of ok) {
      const key = generationKey(g)
      const ds = (res.detect ?? []).filter((d) => d.key === key)
      const base: TextMeasures = {
        run: g.run,
        text: g.text,
        words: g.words,
        findings: g.findings,
        ...judged(
          (g.track === 'chapter' ? res.rubric : (res.voice ?? [])).filter((r) => r.key === key),
          fam,
        ),
        tells: [...new Set(tellsOf(g.text, g.lang).found)],
        repetition: repetitionOf(g.text),
        detected: round(mean(ds.map(flaggedShare))),
        seconds: round(g.ms / 1000, 0)!,
        usd: g.usd === undefined ? null : round(g.usd, 3),
      }
      const item = (items[g.item] ??= { chapter: [], voice: [] })
      if (g.track === 'chapter') {
        item.chapter.push(base)
        continue
      }
      const t = byId.get(g.item)
      const recalled = !!t && longestShared(g.text, t.real) >= RECALLED_RUN
      const authors = t?.unpublished
        ? fair(
            res.author.filter((r) => r.key === key),
            fam,
          )
        : []
      item.voice.push({
        ...base,
        // A recalled page is not scored: the report leaves it out.
        ...(recalled ? { score: null, criteria: {} } : {}),
        recalled,
        style:
          t && !recalled
            ? styleMatch(profileOf(g.text, g.lang), profileOf(t.context, t.lang))
            : null,
        author:
          !recalled && authors.length ? round(mean(authors.map((r) => r.passed))! * 100) : null,
      })
    }
    models[res.model.slug] = { model: res.model, items }
  }
  // The passage's last words as the judge read them, its paragraphs kept for the reader.
  const lastWords = (text: string, n: number) => {
    const words = [...text.matchAll(/\S+/g)]
    return text.slice(words[Math.max(0, words.length - n)]?.index ?? 0)
  }
  return {
    date,
    criteria: {
      chapter: Object.fromEntries(
        BENCH_GENRES.map((g) => [g, criteriaFor(g).map((c) => c.key)]),
      ) as Record<BenchGenre, string[]>,
      voice: VOICE_CRITERIA.map((c) => c.key),
    },
    briefs: Object.fromEntries(
      briefs.map((b) => [
        b.id,
        {
          genre: b.genre,
          lang: b.lang,
          title: b.title,
          scene: b.scene,
          synopsis: b.synopsis,
          beats: b.beats,
          pov: b.pov,
          cast: b.cast,
          location: b.location,
          entries: b.entries.map(({ kind, name, body }) => ({ kind, name, body })),
          words: b.words,
        },
      ]),
    ),
    passages: Object.fromEntries(
      texts.map((t) => [
        t.id,
        {
          genre: t.genre,
          lang: t.lang,
          unpublished: t.unpublished,
          title: t.unpublished ? null : t.title,
          author: t.unpublished ? null : t.author,
          source: t.unpublished ? null : t.source || null,
          passage: t.unpublished ? null : lastWords(t.context, AUTHOR_TEST_CONTEXT),
          real: t.unpublished ? null : t.real,
          selfStyle: styleMatch(profileOf(t.real, t.lang), profileOf(t.context, t.lang)),
        },
      ]),
    ),
    models,
  }
}

const cell = (x: number | null | undefined, suffix = '') =>
  x === null || x === undefined ? '–' : `${x}${suffix}`

/** The leaderboard as Markdown: the overall table, then one per genre. */
export function leaderboardMarkdown(l: Leaderboard): string {
  const out = [
    `# Shiro writing benchmark`,
    '',
    `${l.date}. Judges: ${l.judges.join(', ') || 'none yet'}. A judge never scores its own family's models when another judge can.`,
    '',
    'Every text is judged on its own. Chapter 1: judges’ score out of 100. Voice: how well the next page keeps the author’s voice, judged without the original, out of 100, and style closeness to the author. Author test (unpublished texts only): how often judges took the model’s page for the author’s (50 means they could not tell). AI detected: how much of its writing an AI detector flagged, out of 100.',
    '',
    '| Model | Chapter 1 | Voice | Style | Author test | AI detected | Cost | Time | Errors |',
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- |',
    ...l.rows.map(
      (r) =>
        `| ${r.model.name} | ${cell(r.chapter)} | ${cell(r.voice)} | ${cell(r.style)} | ${cell(r.author)} | ${cell(r.detected)} | ${r.usd === null ? '–' : `$${r.usd}`} | ${r.seconds} s | ${r.errors} |`,
    ),
  ]
  for (const g of BENCH_GENRES) {
    out.push(
      '',
      `## ${GENRE_NAMES[g]}`,
      '',
      '| Model | Chapter 1 | Words | On length | Voice | Style | AI detected | Recalled | Tells per 1k | Repetition |',
      '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |',
      ...[...l.rows]
        .sort(
          (x, y) =>
            (y.genres[g].chapter ?? 0) - (x.genres[g].chapter ?? 0) ||
            (y.genres[g].voice ?? 0) - (x.genres[g].voice ?? 0),
        )
        .map((r) => {
          const x = r.genres[g]
          return `| ${r.model.name} | ${cell(x.chapter)} | ${cell(x.words)} | ${x.onLength === null ? '–' : `${Math.round(x.onLength * 100)}%`} | ${cell(x.voice)} | ${cell(x.style)} | ${cell(x.detected)} | ${x.recalled} | ${x.tells} | ${x.repetition} |`
        }),
    )
  }
  const selves = Object.entries(l.selfStyle)
  if (selves.length)
    out.push(
      '',
      `The authors’ own style score, their next words against their passage: ${selves.map(([id, s]) => `${id} ${s}`).join(', ')}.`,
    )
  if (l.humanDetected)
    out.push(
      '',
      `The authors’ own passages through the same detector (${(l.detectors ?? []).join(', ')}), its false alarms: English ${cell(l.humanDetected.en)}, French ${cell(l.humanDetected.fr)}.`,
    )
  return `${out.join('\n')}\n`
}
