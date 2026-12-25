import { describe, expect, it } from 'vitest'
import {
  builtinAction,
  checkSkill,
  DEFAULT_GUARDS,
  hasErrors,
  HOSTED_MODELS,
  learnVoice,
  measureVoice,
  parseSkill,
  plainProse,
  runAction,
  ScriptedAdapter,
  serializeSkill,
  skillsForScene,
  voiceDrift,
  voiceGuards,
  voiceSample,
  voicesFor,
  type ModelHandle,
  type Skill,
} from '../src'
import { makeBook, sceneId } from './helpers'

const profile = HOSTED_MODELS.find((m) => m.id === 'claude-sonnet-5-5')!.profile
const handle = (adapter: ScriptedAdapter): ModelHandle => ({ adapter, id: 'm', name: 'M', profile })

/** Short, plain, past-tense third person. */
const terse = Array.from(
  { length: 40 },
  (_, i) =>
    `She walked to the dock. The rope was wet. He said nothing at all. The gulls turned over the water ${i}.`,
).join('\n\n')

/** Long, ornate, present-tense first person, with dashes. */
const ornate = Array.from(
  { length: 40 },
  (_, i) =>
    `I am standing at the very edge of the harbour wall — the wind is pulling relentlessly at my coat, and I am thinking, inevitably and endlessly, of everything my mother has ever told me about the sea and its ${i} quiet patience.`,
).join('\n\n')

const voice = (over: Partial<Skill> = {}): Skill => ({
  name: 'your-voice',
  description: 'Use when writing.',
  kind: 'voice',
  languages: ['en'],
  short: 'Short sentences.',
  body: 'Short sentences. Plain words.',
  where: 'project',
  ...over,
})

describe('measuring a voice', () => {
  it('reads sentence length, person and tense in code', () => {
    const a = measureVoice(terse, 'en')
    const b = measureVoice(ornate, 'en')
    expect(a.sentence).toBeLessThan(7)
    expect(b.sentence).toBeGreaterThan(30)
    expect(a.first).toBeLessThan(0.2)
    expect(b.first).toBeGreaterThan(0.8)
    expect(a.present).toBeLessThan(0.3)
    expect(b.present).toBeGreaterThan(0.7)
    expect(b.dashes).toBeGreaterThan(a.dashes)
    expect(b.adverbs).toBeGreaterThan(a.adverbs)
  })

  it('scores the same voice high and another voice low, saying why', () => {
    const v = measureVoice(terse, 'en')
    expect(voiceDrift(v, measureVoice(terse, 'en')).score).toBeGreaterThan(90)
    const d = voiceDrift(v, measureVoice(ornate, 'en'))
    expect(d.score).toBeLessThan(40)
    expect(d.off.map((o) => o.key)).toContain('sentence')
    expect(voiceDrift(v, measureVoice('Too short to tell.', 'en')).score).toBeNull()
  })

  it('reads the text as it reads, without CriticMarkup or Markdown', () => {
    expect(
      plainProse('She *ran*.{-- Gone.--} {++Here.++} {>>note<<}[[Mara Vey|Mara]] [@doe]'),
    ).toBe('She ran. Here. Mara')
  })
})

describe('voice skills', () => {
  it('keeps the POV, banned words and fingerprint through SKILL.md', () => {
    const f = measureVoice(terse, 'en')
    const s = voice({ name: 'voice-mara', pov: ['Mara Vey'], banned: ['delve'], fingerprint: f })
    const back = parseSkill(serializeSkill(s), 'project')!
    expect(back.pov).toEqual(['Mara Vey'])
    expect(back.banned).toEqual(['delve'])
    expect(back.fingerprint).toEqual(f)
  })

  it('gives a scene its POV character’s voice, by name or alias, else the book’s', async () => {
    const b = await makeBook()
    const book = voice()
    const mara = voice({ name: 'voice-mara', pov: ['Mara'] })
    const joss = voice({ name: 'voice-joss', pov: ['Joss Tamberlane'] })
    const craft = voice({ name: 'beats', kind: 'craft' })
    const all = [book, mara, joss, craft]
    expect(voicesFor(all, 'Mara Vey', b.world)).toEqual([mara])
    expect(voicesFor(all, 'Rousse', b.world)).toEqual([book])
    expect(voicesFor(all, null, b.world)).toEqual([book])
    expect(skillsForScene(all, 'Joss', b.world)).toEqual([joss, craft])
    // The project's voice wins over the library's.
    const lib = voice({ name: 'my-voice', where: 'account' })
    expect(voicesFor([lib, book], null, b.world)).toEqual([book])
    expect(voicesFor([lib, mara], null, b.world)).toEqual([lib])
  })

  it('adds a voice’s banned words to the guards once', () => {
    const g = voiceGuards({ ...DEFAULT_GUARDS, banned: ['Suddenly'] }, [
      voice({ banned: ['suddenly', 'tapestry'] }),
    ])
    expect(g.banned).toEqual(['Suddenly', 'tapestry'])
  })

  it('uses only the scene’s voice in an action, and checks its banned words', async () => {
    const b = await makeBook()
    const id = sceneId(b, 'The Harbour')
    const words = Array.from({ length: 70 }, () => 'grey').join(' ')
    const ad = new ScriptedAdapter([{ text: `${words} it was a tapestry of rain.` }])
    const r = await runAction({
      action: builtinAction('continue'),
      model: () => handle(ad),
      book: b,
      place: { scene: id, before: 'Mara reached the harbour.', after: '' },
      locale: 'en',
      skills: [
        voice({ short: 'BOOK VOICE' }),
        voice({ name: 'voice-mara', pov: ['Mara'], short: 'MARA VOICE', banned: ['rain'] }),
        voice({ name: 'voice-joss', pov: ['Joss'], short: 'JOSS VOICE' }),
      ],
      guards: DEFAULT_GUARDS,
    })
    const system = JSON.stringify(ad.requests[0]!.system)
    expect(system).toContain('MARA VOICE')
    expect(system).not.toContain('JOSS VOICE')
    expect(system).not.toContain('BOOK VOICE')
    if (r.kind !== 'write') throw new Error(r.kind)
    expect(r.findings[0]!.map((f) => f.message)).toContain('rain')
  })
})

describe('learning a voice', () => {
  it('samples the writer’s own sentences, leaving out what Shiro wrote', async () => {
    const b = await makeBook()
    const id = sceneId(b, 'The Harbour')
    const s = voiceSample(b, [id], {
      provenance: [
        {
          at: '',
          scene: id,
          origin: 'generated',
          words: 20,
          text: 'She looked everywhere for the ferry but it was not there anymore, and the water was grey and empty.',
          model: 'm',
          skills: [],
          change: null,
        },
      ],
      text: 'Pasted from another chapter.',
    })
    expect(s.text).toContain('Mara reached the harbour as the storm broke.')
    expect(s.text).not.toContain('ferry')
    expect(s.text).toContain('Pasted from another chapter.')
    expect(s.aiWords).toBeGreaterThan(15)
    const cut = voiceSample(b, [id, sceneId(b, 'The Wheelhouse')], { maxWords: 12 })
    expect(cut.cutWords).toBeGreaterThan(0)
    expect(cut.text).toContain('Rousse kept his eyes on the channel markers.')
  })

  it('turns the model’s description into a POV voice skill that passes the checks', async () => {
    const ad = new ScriptedAdapter([
      {
        text: JSON.stringify({
          summary: 'Clipped, physical, past tense, close on Mara.',
          diction: ['Plain Anglo-Saxon words; no Latinate abstractions.'],
          rhythm: ['Most sentences under eight words.', 'A longer sentence closes a paragraph.'],
          pov_tense: ['Close third on Mara, past tense.'],
          dialogue: ['Only "said"; few tags.'],
          imagery: ['Weather and rope, never metaphors of music.'],
          never: ['Never explain a feeling the action shows.'],
          banned: ['delve', '“tapestry”'],
          short:
            'Short, plain sentences in close third past. Only "said". Show feeling through action.',
          excerpts: [
            {
              quote: 'She walked to the dock. The rope was wet. He said nothing at all.',
              shows: 'Rhythm.',
            },
            { quote: 'A sentence the writer never wrote at all, made up.', shows: 'Nothing.' },
          ],
        }),
      },
    ])
    const r = (await learnVoice({
      model: handle(ad),
      sample: terse,
      lang: 'en',
      pov: { name: 'Mara Vey', notes: 'Never says sorry.' },
    }))!
    const s = r.skill
    expect(s.name).toBe('voice-mara-vey')
    expect(s.title).toBe('Mara Vey’s voice')
    expect(s.kind).toBe('voice')
    expect(s.pov).toEqual(['Mara Vey'])
    expect(s.banned).toEqual(['delve', 'tapestry'])
    expect(s.fingerprint!.words).toBeGreaterThan(500)
    expect(s.description).toMatch(/^Use when writing or rewriting scenes told from Mara Vey’s/)
    expect(s.body).toContain('## Sentence rhythm')
    expect(s.body).toContain('> She walked to the dock.')
    expect(s.body).not.toContain('made up')
    const prompt = JSON.stringify(ad.requests[0]!.messages)
    expect(prompt).toContain('Never says sorry.')
    expect(prompt).toContain('Sentences: ')
    const checked = checkSkill({ 'SKILL.md': serializeSkill(s) })
    expect(hasErrors(checked)).toBe(false)
    expect(checked.skill!.fingerprint).toEqual(s.fingerprint)
  })
})

describe('voice drift', () => {
  it('scores a scene against its POV voice and quotes the passages that drift', async () => {
    const b = await makeBook()
    const id = sceneId(b, 'The Harbour')
    await b.vault.saveScene(id, ornate, b.vault.node(id)!.meta)
    const quote = ornate.split('\n\n')[0]!.split(' — ')[0]!
    const ad = new ScriptedAdapter([
      {
        text: JSON.stringify({
          comments: [
            { quote, note: 'Too long for Mara; break it.' },
            { quote: 'Not in the scene.', note: 'Dropped.' },
          ],
        }),
      },
    ])
    const r = await runAction({
      action: builtinAction('voice'),
      model: () => handle(ad),
      book: b,
      place: { scene: id },
      locale: 'en',
      skills: [
        voice({
          name: 'voice-mara',
          title: 'Mara’s voice',
          pov: ['Mara'],
          fingerprint: measureVoice(terse, 'en'),
        }),
      ],
      guards: DEFAULT_GUARDS,
    })
    if (r.kind !== 'analyze' || r.to !== 'comments') throw new Error(r.kind)
    expect(r.comments).toHaveLength(2)
    expect(r.comments[0]!.quote).toBe('')
    expect(r.comments[0]!.note).toMatch(
      /^Voice: \d+\/100 against “Mara’s voice”\. Sentences average/,
    )
    expect(r.comments[1]).toMatchObject({ scene: id, quote, kind: 'voice' })
    expect(JSON.stringify(ad.requests[0]!.messages)).toContain('Short sentences. Plain words.')
  })

  it('asks for a voice when the scenes have none', async () => {
    const b = await makeBook()
    await expect(
      runAction({
        action: builtinAction('voice'),
        model: () => handle(new ScriptedAdapter([])),
        book: b,
        place: { scene: sceneId(b, 'The Harbour') },
        locale: 'en',
        skills: [voice({ name: 'voice-joss', pov: ['Joss'] })],
        guards: DEFAULT_GUARDS,
      }),
    ).rejects.toMatchObject({ code: 'no-voice' })
  })

  it('says when one scene is too short to score', async () => {
    const b = await makeBook()
    const ad = new ScriptedAdapter([])
    const r = await runAction({
      action: builtinAction('voice'),
      model: () => handle(ad),
      book: b,
      place: { scene: sceneId(b, 'The Harbour') },
      locale: 'en',
      skills: [voice({ title: 'Your voice', fingerprint: measureVoice(terse, 'en') })],
      guards: DEFAULT_GUARDS,
    })
    if (r.kind !== 'analyze' || r.to !== 'comments') throw new Error(r.kind)
    expect(r.comments.map((c) => c.note)).toEqual([
      'Voice: too short to score against “Your voice” (under 120 words).',
    ])
    // Under 40 words, the model is not asked either.
    expect(ad.requests).toHaveLength(0)
  })

  it('leaves scenes that hold the voice alone across a chapter', async () => {
    const b = await makeBook()
    const id = sceneId(b, 'The Harbour')
    await b.vault.saveScene(id, terse, b.vault.node(id)!.meta)
    const ad = new ScriptedAdapter([])
    const r = await runAction({
      action: builtinAction('voice'),
      model: () => handle(ad),
      book: b,
      place: { scene: id },
      scope: 'chapter',
      locale: 'en',
      skills: [voice({ fingerprint: measureVoice(terse, 'en') })],
      guards: DEFAULT_GUARDS,
    })
    if (r.kind !== 'analyze' || r.to !== 'comments') throw new Error(r.kind)
    expect(r.comments).toEqual([])
    expect(ad.requests).toHaveLength(0)
  })
})
