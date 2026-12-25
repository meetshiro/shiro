import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { ScriptedAdapter, UNTESTED, type ChatRequest, type ModelHandle } from '../src'
import {
  BENCH_GENRES,
  BENCH_LANGS,
  CHAPTER_BRIEFS,
  criteriaFor,
  cutToWords,
  flaggedShare,
  pangram,
  familyOf,
  fitRatings,
  generationKey,
  judgeAuthor,
  judgePair,
  judgeRubric,
  judgeVoice,
  VOICE_CRITERIA,
  lastJson,
  benchTexts,
  leaderboard,
  leaderboardMarkdown,
  longestShared,
  neighbourPairs,
  parseVoiceText,
  profileOf,
  readVerdict,
  repetitionOf,
  runChapter,
  runVoice,
  sentencesOf,
  styleMatch,
  tellsOf,
  wordsOf,
  type DetectRecord,
  type Generation,
  type Judge,
  type VoiceText,
} from '../src/bench'
import { loadTexts, modelFrom, slugOf } from '../src/bench/cli'

const handle = (adapter: ScriptedAdapter, id = 'test'): ModelHandle => ({
  adapter,
  id,
  name: 'Test',
  profile: UNTESTED,
})
const judgeOf = (adapter: ScriptedAdapter, family = 'anthropic'): Judge => ({
  id: `${family}:judge`,
  model: handle(adapter),
  family,
})
const textOf = (req: ChatRequest) =>
  req.messages.flatMap((m) => m.content.map((p) => (p.type === 'text' ? p.text : ''))).join('\n')

const TEXTS = join(__dirname, '..', 'bench', 'texts')

const PROSE =
  'The tide came up under the door before either of them saw it. Nell put her shoulder to the hull and pushed, and the cradle groaned. “Lift on three,” Tom said. She did not wait for three.'

describe('benchmark measures', () => {
  it('counts French elisions as two words and splits sentences after closing quotes', () => {
    expect(wordsOf('L’homme qu’elle aimait')).toEqual(['l', 'homme', 'qu', 'elle', 'aimait'])
    expect(sentencesOf('« Viens.\u00a0» Il vint. Puis rien')).toEqual([
      '« Viens.\u00a0»',
      'Il vint.',
      'Puis rien',
    ])
  })

  it('cuts a text at the last whole sentence within the words', () => {
    expect(cutToWords('One two three. Four five six. Seven eight.', 7)).toBe(
      'One two three. Four five six.',
    )
    expect(cutToWords('A long first sentence here. Next.', 2)).toBe('A long first sentence here.')
  })

  it('scores a text against itself at 100 and against another voice lower', () => {
    const a = profileOf(PROSE, 'en')
    expect(styleMatch(a, a)).toBe(100)
    const other = profileOf(
      'Notwithstanding the aforementioned circumstances, which were, it must be acknowledged, of considerable and indeed unprecedented complexity, the committee resolved, after lengthy and exhaustive deliberation, to postpone its determination indefinitely.',
      'en',
    )
    expect(styleMatch(a, other)).toBeLessThan(75)
  })

  it('finds AI tells, English dashes and loops', () => {
    const t = tellsOf('It was a testament to her nerve — and the weight of it.', 'en')
    expect(t.found).toEqual(['a testament to', 'the weight of'])
    expect(t.dashesPer1k).toBeGreaterThan(0)
    expect(tellsOf('— Viens, dit-il.', 'fr').dashesPer1k).toBe(0)
    expect(
      repetitionOf('she ran to the sea and she ran to the sea and she ran to the sea'),
    ).toBeGreaterThan(repetitionOf(PROSE))
  })

  it('finds the longest run two texts share', () => {
    expect(longestShared('a b c d e f', 'x c d e y')).toBe(3)
  })
})

describe('benchmark inputs', () => {
  it('has a Chapter 1 brief per genre and language, with genre criteria', () => {
    for (const g of BENCH_GENRES)
      for (const l of BENCH_LANGS) {
        const b = CHAPTER_BRIEFS.find((x) => x.genre === g && x.lang === l)!
        expect(b.words).toBe(4000)
        expect(b.beats.length).toBeGreaterThan(4)
        expect(b.entries.some((e) => e.name === b.pov)).toBe(true)
        expect(b.entries.some((e) => e.name === b.location)).toBe(true)
      }
    expect(criteriaFor('fantasy').map((c) => c.key)).toContain('magic')
  })

  it('reads the public voice texts: one per genre and language, ~2,000 words then the author’s', () => {
    const texts = loadTexts(TEXTS)
    expect(texts.map((t) => `${t.genre}-${t.lang}`).sort()).toEqual(
      BENCH_GENRES.flatMap((g) => BENCH_LANGS.map((l) => `${g}-${l}`)).sort(),
    )
    for (const t of texts) {
      expect(t.context.split(/\s+/).length).toBeGreaterThan(1900)
      expect(t.real.split(/\s+/).length).toBeGreaterThan(350)
      expect(t.author).toBeTruthy()
    }
  })

  it('refuses a voice text without its cut', () => {
    const file = readFileSync(join(TEXTS, 'sf-en.md'), 'utf8').replace('---8<---', '')
    expect(() => parseVoiceText(file, 'sf-en')).toThrow(/8</)
  })

  it('reads provider:model specs, keeping the model’s own colons', () => {
    const m = modelFrom('ollama:gemma4:e4b')
    expect(m.id).toBe('gemma4:e4b')
    expect(m.route).toBe('local')
    expect(slugOf('ollama:gemma4:e4b')).toBe('ollama-gemma4-e4b')
    expect(() => modelFrom('gemma')).toThrow(/provider:model/)
  })
})

describe('benchmark runs', () => {
  it('drafts chapter 1 beat by beat through Continue, from the brief and the World notes', async () => {
    const adapter = new ScriptedAdapter(Array.from({ length: 40 }, () => ({ text: PROSE })))
    const brief = CHAPTER_BRIEFS.find((b) => b.id === 'romance-en')!
    const g = await runChapter(handle(adapter), brief, 0)
    expect(g.error).toBeUndefined()
    expect(g).toMatchObject({ track: 'chapter', item: 'romance-en', genre: 'romance', lang: 'en' })
    expect(g.words).toBeGreaterThan(200)
    const first = textOf(adapter.requests[0]!)
    expect(first).toContain('Second-chance romance')
    expect(first).toContain('Barrow’s Yard')
    expect(adapter.requests.length).toBeGreaterThanOrEqual(brief.beats.length)
  })

  it('continues a passage in voice without the book’s title or author', async () => {
    // A beat is 150 to 400 words: shorter, Shiro would ask again.
    const adapter = new ScriptedAdapter([{ text: Array(5).fill(PROSE).join('\n\n') }])
    const t = loadTexts(TEXTS).find((x) => x.id === 'romance-en')!
    const g = await runVoice(handle(adapter), t, 1)
    expect(g).toMatchObject({ track: 'voice', item: 'romance-en', run: 1 })
    expect(g.text).toContain('Nell')
    const req = JSON.stringify(adapter.requests[0])
    expect(req).not.toContain('Persuasion')
    expect(req).not.toContain('Austen')
    expect(textOf(adapter.requests[0]!)).toContain(t.context.split(/\s+/).slice(-20).join(' '))
  })

  it('keeps a failed run as an error, not a crash', async () => {
    const adapter = new ScriptedAdapter([
      () => {
        throw new Error('rate limited')
      },
    ])
    const t = loadTexts(TEXTS)[0]!
    const g = await runVoice(handle(adapter), t, 0)
    expect(g.error).toMatch(/rate limited/)
  })
})

describe('benchmark judges', () => {
  const brief = CHAPTER_BRIEFS.find((b) => b.id === 'fantasy-en')!
  const keys = criteriaFor('fantasy').map((c) => c.key)

  it('reads the last JSON object, fenced or not', () => {
    expect(lastJson('Thinking {not json}\n```json\n{"a": {"b": 1}}\n```')).toEqual({ a: { b: 1 } })
    expect(lastJson('nothing')).toBeNull()
  })

  it('names families, so a judge never scores its own', () => {
    expect(familyOf('openrouter', 'anthropic/claude-sonnet-5.5')).toBe('anthropic')
    expect(familyOf('ollama', 'gemma4:e4b')).toBe('google')
    expect(familyOf('openai', 'gpt-5.5')).toBe('openai')
    expect(familyOf('custom', 'my-model')).toBe('custom')
  })

  it('scores a chapter on every criterion, asking again when the answer cannot be read', async () => {
    const scores = Object.fromEntries(keys.map((k) => [k, 6]))
    const adapter = new ScriptedAdapter([
      { text: 'Scores: good' },
      { text: JSON.stringify({ notes: 'Solid.', scores }) },
    ])
    const r = await judgeRubric(judgeOf(adapter), brief, PROSE)
    expect(r.value?.scores).toEqual(scores)
    expect(textOf(adapter.requests[0]!)).toContain('Memory debt')
    expect(adapter.requests).toHaveLength(2)
  })

  it('compares chapters in both orders and averages them', async () => {
    const all = (v: string) => ({
      text: JSON.stringify({ notes: '', verdicts: Object.fromEntries(keys.map((k) => [k, v])) }),
    })
    // The first text wins by three both times it is shown: once as A, once as B.
    const r = await judgePair(
      judgeOf(new ScriptedAdapter([all('A+++'), all('B+++')])),
      brief,
      'one',
      'two',
    )
    expect(r.value?.share).toBeCloseTo(0.8)
    expect(readVerdict('b+++++')).toBe(-5)
    expect(readVerdict('A')).toBeNull()
  })

  it('scores the voice from the passage and the continuation alone', async () => {
    const t = loadTexts(TEXTS).find((x) => x.id === 'sf-en')!
    expect(t.unpublished).toBe(false)
    const scores = Object.fromEntries(VOICE_CRITERIA.map((c) => [c.key, 7]))
    const adapter = new ScriptedAdapter([{ text: JSON.stringify({ notes: '', scores }) }])
    const r = await judgeVoice(judgeOf(adapter), t, 'The next page.')
    expect(r.value?.scores).toEqual(scores)
    const asked = textOf(adapter.requests[0]!)
    expect(asked).toContain('The next page.')
    expect(asked).toContain('set aside what you know')
    // The author's own next words are never shown.
    expect(asked).not.toContain(t.real.split(/\s+/).slice(0, 12).join(' '))
  })

  it('judges blind: no request names a model or its maker', async () => {
    const t = loadTexts(TEXTS).find((x) => x.id === 'romance-en')!
    const scores = (cs: { key: string }[], v: number) =>
      Object.fromEntries(cs.map((c) => [c.key, v]))
    const verdicts = JSON.stringify({ notes: '', verdicts: scores(criteriaFor('romance'), 0) })
    const adapter = new ScriptedAdapter([
      { text: JSON.stringify({ notes: '', scores: scores(criteriaFor('romance'), 6) }) },
      { text: verdicts.replace(/0/g, '"A+"') },
      { text: verdicts.replace(/0/g, '"B+"') },
      { text: JSON.stringify({ notes: '', scores: scores(VOICE_CRITERIA, 6) }) },
      { text: JSON.stringify({ notes: '', author: 'A', confidence: 3 }) },
      { text: JSON.stringify({ notes: '', author: 'B', confidence: 3 }) },
    ])
    const j = judgeOf(adapter)
    const romance = CHAPTER_BRIEFS.find((b) => b.id === 'romance-en')!
    await judgeRubric(j, romance, PROSE)
    await judgePair(j, romance, PROSE, `${PROSE} Again.`)
    await judgeVoice(j, t, PROSE)
    await judgeAuthor(j, t, t.real, PROSE)
    expect(adapter.requests).toHaveLength(6)
    const NAMES =
      /claude|sonnet|haiku|opus|anthropic|openai|gpt|gemini|google|mistral|llama|qwen|deepseek|grok|ollama|shiro|model [ab]\b/i
    for (const req of adapter.requests) {
      const all = [...req.system.map((x) => x.text), textOf(req)].join('\n')
      expect(all).not.toMatch(NAMES)
    }
  })

  it('scores the real-author test at 50 when the judge picks the same slot both times', async () => {
    const t = loadTexts(TEXTS)[0]!
    const say = (who: string) => ({
      text: JSON.stringify({ notes: '', author: who, confidence: 5 }),
    })
    const r = await judgeAuthor(
      judgeOf(new ScriptedAdapter([say('A'), say('A')])),
      t,
      'real',
      'model',
    )
    expect(r.value?.passed).toBeCloseTo(0.5)
    const fooled = await judgeAuthor(
      judgeOf(new ScriptedAdapter([say('A'), say('B')])),
      t,
      'real',
      'model',
    )
    expect(fooled.value?.passed).toBeCloseTo(1)
  })
})

describe('benchmark ratings and report', () => {
  it('ranks by the scores each text earned alone, whatever the comparisons say', () => {
    const brief = CHAPTER_BRIEFS.find((b) => b.id === 'romance-en')!
    const model = (slug: string, score: number) => {
      const g: Generation = {
        track: 'chapter',
        item: brief.id,
        genre: 'romance',
        lang: 'en',
        run: 0,
        text: PROSE,
        words: 4000,
        ms: 1,
        usage: { inputTokens: 1, outputTokens: 1 },
        findings: 0,
      }
      const scores = Object.fromEntries(criteriaFor('romance').map((c) => [c.key, score]))
      return {
        model: { slug, provider: 'openai', id: slug, name: slug, family: 'openai' },
        generations: [g],
        rubric: [
          { judge: 'anthropic:j', family: 'anthropic', key: generationKey(g), scores, notes: '' },
        ],
        author: [],
      }
    }
    // The comparisons favour "low" every time; the solo scores favour "high".
    const pairs = [0, 1, 2].map(() => ({
      judge: 'anthropic:j',
      family: 'anthropic',
      item: brief.id,
      genre: 'romance' as const,
      run: 0,
      a: 'low',
      b: 'high',
      share: 0.9,
    }))
    const board = leaderboard([model('low', 5), model('high', 8)], pairs, [], {})
    expect(board.rows.map((r) => r.model.slug)).toEqual(['high', 'low'])
    expect(leaderboardMarkdown(board)).not.toContain('Rating')
  })

  it('counts what an AI detector flags, and its false alarms on the authors', () => {
    const texts = loadTexts(TEXTS)
    const gen = (track: 'chapter' | 'voice', item: string, lang: 'en' | 'fr'): Generation => ({
      track,
      item,
      genre: 'romance',
      lang,
      run: 0,
      text: PROSE,
      words: 40,
      ms: 1,
      usage: { inputTokens: 1, outputTokens: 1 },
      findings: 0,
    })
    const a = gen('chapter', 'romance-en', 'en')
    const b = gen('voice', 'romance-fr', 'fr')
    const d = (key: string, ai: number, assisted = 0): DetectRecord => ({
      detector: 'pangram',
      key,
      ai,
      assisted,
      human: 1 - ai - assisted,
      label: '',
      version: '4.1',
    })
    expect(flaggedShare(d('x', 0.7, 0.5))).toBe(100)
    const board = leaderboard(
      [
        {
          model: {
            slug: 'm',
            provider: 'anthropic',
            id: 'claude-x',
            name: 'X',
            family: 'anthropic',
          },
          generations: [a, b],
          rubric: [],
          author: [],
          detect: [d(generationKey(a), 0.8, 0.1), d(generationKey(b), 0.2)],
        },
      ],
      [],
      texts,
      {},
      '2026-12-06',
      [
        d('human/romance-en/real', 0),
        d('human/romance-en/context', 0.1),
        d('human/romance-fr/real', 0),
      ],
    )
    const row = board.rows[0]!
    expect(row.genres.romance.detected).toBe(55)
    expect(row.genres.romance.langs.en.detected).toBe(90)
    expect(row.langs.fr.detected).toBe(20)
    expect(board.detectors).toEqual(['pangram'])
    expect(board.humanDetected).toEqual({ en: 5, fr: 0 })
    expect(leaderboardMarkdown(board)).toContain('false alarms: English 5, French 0')
  })

  it('asks Pangram for a task, polls it and reads the shares', async () => {
    const calls: { url: string; init: RequestInit }[] = []
    const replies = [
      { task_id: 't1' },
      { task_id: 't1', stage: 'STAGE_PREPROCESSING' },
      {
        stage: 'STAGE_SUCCESS',
        version: '4.1',
        prediction_short: 'Mixed',
        fraction_ai: 0.25,
        fraction_ai_assisted: 0.5,
        fraction_human: 0.25,
      },
    ]
    const fake = (async (url: string, init: RequestInit) => {
      calls.push({ url, init })
      return new Response(JSON.stringify(replies.shift()), { status: 200 })
    }) as unknown as typeof fetch
    const r = await pangram('k', { fetch: fake, pollMs: 1 }).detect('Some text.')
    expect(r).toEqual({ ai: 0.25, assisted: 0.5, human: 0.25, label: 'Mixed', version: '4.1' })
    expect(calls[0]!.url).toBe('https://text.external-api.pangram.com/task')
    expect(JSON.parse(String(calls[0]!.init.body))).toEqual({
      text: 'Some text.',
      model: 'pangram-4',
    })
    expect((calls[0]!.init.headers as Record<string, string>)['x-api-key']).toBe('k')
    expect(calls[2]!.url).toBe('https://text.external-api.pangram.com/task/t1')
  })

  it('scores voice from the voice judge, and the author test only on unpublished texts', () => {
    const pub = loadTexts(TEXTS).find((x) => x.id === 'romance-en')!
    const unpub: VoiceText = { ...pub, id: 'romance-en-new', unpublished: true }
    const gen = (item: string): Generation => ({
      track: 'voice',
      item,
      genre: 'romance',
      lang: 'en',
      run: 0,
      text: PROSE,
      words: 40,
      ms: 1,
      usage: { inputTokens: 1, outputTokens: 1 },
      findings: 0,
    })
    const a = gen(pub.id)
    const b = gen(unpub.id)
    const judged = (key: string) => ({ judge: 'openai:j', family: 'openai', key, notes: '' })
    const board = leaderboard(
      [
        {
          model: {
            slug: 'm',
            provider: 'anthropic',
            id: 'claude-x',
            name: 'X',
            family: 'anthropic',
          },
          generations: [a, b],
          rubric: [],
          author: [
            { ...judged(generationKey(a)), passed: 0 },
            { ...judged(generationKey(b)), passed: 0.4 },
          ],
          voice: [
            { ...judged(generationKey(a)), scores: { diction: 6, rhythm: 8 } },
            { ...judged(generationKey(b)), scores: { diction: 8, rhythm: 8 } },
          ],
        },
      ],
      [],
      [pub, unpub],
      {},
    )
    expect(board.rows[0]!.genres.romance.voice).toBe(75)
    expect(board.rows[0]!.genres.romance.author).toBe(40)
  })

  it('rates a steady winner above, and equal players together', () => {
    const r = fitRatings([
      { a: 'x', b: 'y', share: 0.8 },
      { a: 'y', b: 'z', share: 0.8 },
    ])
    expect(r.x!).toBeGreaterThan(r.y!)
    expect(r.y!).toBeGreaterThan(r.z!)
    const even = fitRatings([{ a: 'p', b: 'q', share: 0.5 }])
    expect(even.p).toBe(even.q)
  })

  it('pairs each player with the two above it', () => {
    expect(neighbourPairs({ a: 3, b: 2, c: 1 })).toEqual([
      ['a', 'b'],
      ['a', 'c'],
      ['b', 'c'],
    ])
  })

  it('builds the leaderboard, dropping a judge’s scores of its own family', () => {
    const t: VoiceText = loadTexts(TEXTS).find((x) => x.id === 'romance-en')!
    const gen = (track: 'chapter' | 'voice', item: string, text: string): Generation => ({
      track,
      item,
      genre: 'romance',
      lang: 'en',
      run: 0,
      text,
      words: text.split(/\s+/).length,
      ms: 2000,
      usage: { inputTokens: 1, outputTokens: 1 },
      findings: 0,
    })
    const chapter = gen('chapter', 'romance-en', PROSE)
    const copied = gen('voice', 'romance-en', t.real)
    const scores = (n: number) => Object.fromEntries(criteriaFor('romance').map((c) => [c.key, n]))
    const board = leaderboard(
      [
        {
          model: {
            slug: 'claude',
            provider: 'anthropic',
            id: 'claude-x',
            name: 'Claude X',
            family: 'anthropic',
          },
          generations: [chapter, copied],
          rubric: [
            {
              judge: 'anthropic:j',
              family: 'anthropic',
              key: generationKey(chapter),
              scores: scores(9),
              notes: '',
            },
            {
              judge: 'openai:j',
              family: 'openai',
              key: generationKey(chapter),
              scores: scores(5),
              notes: '',
            },
          ],
          author: [],
        },
      ],
      [],
      [t],
      { 'romance-en': 4000 },
      '2026-12-06',
    )
    const row = board.rows[0]!
    expect(row.local).toBe(false)
    expect(row.genres.romance.langs.en.chapter).toBe(50)
    expect(row.genres.romance.langs.fr.chapter).toBeNull()
    expect(row.langs.en.chapter).toBe(50)
    expect(board.excerpts.claude?.['romance-en']).toBe(cutToWords(PROSE, 180))
    expect(row.genres.romance.chapter).toBe(50)
    expect(row.genres.romance.recalled).toBe(1)
    expect(row.genres.romance.voice).toBeNull()
    expect(row.genres.romance.onLength).toBe(0)
    expect(board.judges).toEqual(['anthropic:j', 'openai:j'])
    expect(row.genres.romance.author).toBeNull()
    expect(leaderboardMarkdown(board)).toContain('| Claude X | 50 |')
  })

  it('keeps every text with its judges’ readings, and no words of an unpublished passage', () => {
    const pub = loadTexts(TEXTS).find((x) => x.id === 'romance-en')!
    const secret: VoiceText = { ...pub, id: 'secret-en', unpublished: true, title: 'Kept' }
    const gen = (track: 'chapter' | 'voice', item: string, text: string, run = 0): Generation => ({
      track,
      item,
      genre: 'romance',
      lang: 'en',
      run,
      text,
      words: text.split(/\s+/).length,
      ms: 2400,
      usage: { inputTokens: 1, outputTokens: 1 },
      findings: 2,
    })
    const chapter = gen('chapter', 'romance-en', `${PROSE} It was a testament to the tide.`)
    const copied = gen('voice', 'romance-en', pub.real)
    const page = gen('voice', 'secret-en', PROSE)
    const scores = (n: number) => Object.fromEntries(criteriaFor('romance').map((c) => [c.key, n]))
    const voiceScores = (n: number) => Object.fromEntries(VOICE_CRITERIA.map((c) => [c.key, n]))
    const t = benchTexts(
      [
        {
          model: { slug: 'claude', provider: 'anthropic', id: 'x', name: 'X', family: 'anthropic' },
          generations: [chapter, copied, page],
          rubric: [
            {
              judge: 'anthropic:j',
              family: 'anthropic',
              key: generationKey(chapter),
              scores: scores(9),
              notes: 'Own family.',
            },
            {
              judge: 'openai:j',
              family: 'openai',
              key: generationKey(chapter),
              scores: scores(6),
              notes: '“Lift on three,” works.',
            },
          ],
          voice: [
            {
              judge: 'openai:j',
              family: 'openai',
              key: generationKey(copied),
              scores: voiceScores(10),
              notes: '',
            },
            {
              judge: 'openai:j',
              family: 'openai',
              key: generationKey(page),
              scores: voiceScores(7),
              notes: 'Holds.',
            },
          ],
          author: [
            {
              judge: 'openai:j',
              family: 'openai',
              key: generationKey(page),
              passed: 0.6,
              notes: 'Quotes the real page.',
            },
          ],
        },
      ],
      [pub, secret],
      CHAPTER_BRIEFS,
      '2026-12-06',
    )
    const ch = t.models.claude!.items['romance-en']!.chapter[0]!
    expect(ch.score).toBe(60)
    expect(ch.criteria.prose).toBe(6)
    expect(ch.judgements.map((j) => j.counted)).toEqual([false, true])
    expect(ch.tells).toContain('a testament to')
    expect(ch.seconds).toBe(2)
    const recalled = t.models.claude!.items['romance-en']!.voice[0]!
    expect(recalled.recalled).toBe(true)
    expect(recalled.score).toBeNull()
    const kept = t.models.claude!.items['secret-en']!.voice[0]!
    expect(kept.score).toBe(70)
    expect(kept.author).toBe(60)
    expect(JSON.stringify(kept)).not.toContain('Quotes the real page')
    expect(t.passages['romance-en']!.passage!.split(/\s+/).length).toBe(1200)
    expect(t.passages['romance-en']!.author).toBe('Jane Austen')
    expect(t.passages['secret-en']).toMatchObject({
      passage: null,
      real: null,
      title: null,
      author: null,
    })
    expect(JSON.stringify(t.passages['secret-en'])).not.toContain(secret.context.slice(0, 40))
    expect(t.briefs['romance-en']!.beats).toHaveLength(7)
    expect(t.criteria.chapter.romance).toHaveLength(11)
    expect(t.criteria.voice).toEqual(['diction', 'rhythm', 'narration', 'continuity', 'seam'])
  })
})
