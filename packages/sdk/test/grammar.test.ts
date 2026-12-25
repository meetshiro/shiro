import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { checkPackage, loadPackage, parseManifest, type Shiro } from '../src'
import { testPlugin } from '../src/testing'

// The Grammar and style plugin that ships with Shiro (examples/plugins/grammar), run through the
// same host and checks as in the app.
const dir = new URL('../../../examples/plugins/grammar/', import.meta.url)
const read = (f: string) => readFileSync(new URL(f, dir), 'utf8')
const raw = JSON.parse(read('shiro-plugin.json')) as Record<string, unknown>
const code = read('main.js')
const setup = (shiro: Shiro) =>
  new Function('definePlugin', code)((f: (s: Shiro) => void) => f(shiro)) as void

/** Off until the writer turns them on: the app leaves their issues out, and so does this. */
const off = new Set(
  (
    raw.contributes as { checkers: { rules: { id: string; off?: boolean }[] }[] }
  ).checkers[0]!.rules.filter((r) => r.off).map((r) => r.id),
)
async function checker(
  language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja',
  locale: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja' = language,
) {
  const t = await testPlugin(raw, setup, { language })
  return async (...paragraphs: string[]) =>
    (await t.host.runChecker('grammar', { language, locale, paragraphs })).filter(
      (i) => !off.has(i.rule),
    )
}
/** "rule: the text it covers → the first fix". */
async function found(language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja', text: string) {
  const t = await testPlugin(raw, setup, { language })
  // Every rule, those off by default too.
  const issues = await t.host.runChecker('grammar', {
    language,
    locale: language,
    paragraphs: [text],
  })
  return issues.map(
    (i) =>
      `${i.rule}: ${text.slice(i.start, i.end)}${i.replacements ? ` → ${i.replacements[0]}` : ''}`,
  )
}

describe('the Grammar and style plugin', () => {
  it('passes the gallery’s checks and declares every rule it raises', async () => {
    const m = parseManifest(raw)
    expect(m.ok).toBe(true)
    if (!m.ok) return
    expect(checkPackage({ manifest: m.manifest, files: { 'main.js': code } })).toEqual([])
    expect(loadPackage).toBeTypeOf('function')
    const declared = new Set(m.manifest.contributes.checkers![0]!.rules.map((r) => r.id))
    for (const [, id] of code.matchAll(/id: '([a-z-]+)'/g)) expect(declared).toContain(id)
    for (const r of m.manifest.contributes.checkers![0]!.rules) {
      expect(r.titleFr && r.description && r.descriptionFr, r.id).toBeTruthy()
      expect(code, r.id).toContain(`'${r.id}'`)
    }
  })

  it('finds English slips, with a fix for each', async () => {
    expect(await found('en', 'She ate a apple and an banana.')).toEqual([
      'a-an: a → an',
      'a-an: an → a',
    ])
    expect(await found('en', 'I could of gone. He don’t know. They was late.')).toEqual([
      'could-of: could of → could have',
      'agreement: don’t → doesn’t',
      'agreement: was → were',
    ])
    expect(await found('en', 'The dog wagged it’s own tail. Its been years.')).toEqual([
      'its-it-s: it’s → its',
      'its-it-s: Its → It’s',
    ])
    expect(await found('en', 'She was taller then him, and the the door slammed.')).toEqual([
      'then-than: then → than',
      'repeated-word:  the → ',
    ])
    expect(await found('en', 'He gave free reign to alot of people, so i left.')).toEqual([
      'confused-phrases: free reign → free rein',
      'confused-phrases: alot → a lot',
      'capital-i: i → I',
    ])
    expect(await found('en', 'It ended. then it began,again.')).toEqual([
      'sentence-capital: t → T',
      'missing-space: , → , ',
    ])
    expect(await found('en', 'In order to win, she nodded her head.')).toEqual([
      'wordy: In order to → To',
      'redundancy: nodded her head → nodded',
    ])
    expect(await found('en', '“Go,” he said softly.')).toEqual(['tag-adverb: softly'])
  })

  it('leaves correct English alone', async () => {
    const fine = [
      'An hour later, a unicorn, a European and an honest man met a one-eyed user at a university.',
      'An umbrella, an uncle, an historic day, a UFO and an FBI agent.',
      'Does he have a key? Would it have mattered? I insist that she have it.',
      'It had had its day. “Who?” she asked. See e.g. the notes, or call at 3 p.m. tomorrow.',
      'Its own way, then. Your right hand, your very own. I.e. nothing.',
      'They were taller than us, and then left.',
    ]
    const check = await checker('en')
    expect(await check(...fine)).toEqual([])
  })

  it('finds French slips, with a fix for each', async () => {
    expect(await found('fr', 'Je ai vu le arbre et si il pleut, ca ira.')).toEqual([
      'fr-elision: Je ai → J’ai',
      'fr-elision: le arbre → l’arbre',
      'fr-elision: si il → s’il',
      'fr-accents: ca → ça',
    ])
    expect(await found('fr', 'Il à faim a cause de ses chat.')).toEqual([
      'fr-a-accent: à → a',
      'fr-a-accent: a cause de → à cause de',
      'fr-plural: chat → chats',
    ])
    expect(await found('fr', 'Ils mange, tu parle et je manges.')).toEqual([
      'fr-conjugation: mange → mangent',
      'fr-conjugation: parle → parles',
      'fr-conjugation: manges → mange',
    ])
    expect(await found('fr', 'Quelque soit la raison, il faut monter en haut.')).toEqual([
      'fr-quel-que: Quelque soit → Quel que soit',
      'fr-pleonasm: monter en haut → monter',
    ])
    expect(await found('fr', 'Si j’aurais su, je serais venu.')).toEqual([
      'fr-si-conditional: aurais',
    ])
    expect(await found('fr', 'Vraiment? Il dit : «Non» .')).toEqual([
      'fr-punctuation-space: ? →  ?',
      'fr-punctuation-space:  : →  :',
      'fr-punctuation-space: « → « ',
      'fr-punctuation-space: » →  »',
      'space-before-punctuation:  . → .',
    ])
  })

  it('leaves correct French alone', async () => {
    const fine = [
      'Il a peine à le croire ; donne-le à Paul. Nous nous voyons à 12:30.',
      '— Qui ? demanda-t-elle. « Oui », dit M. Durand, etc. et la suite.',
      'Des deux côtés, plusieurs fois, des plus grands aux moins grands, ces derniers jours.',
      'Il s’est tu quelque temps. Ils le savent et elles se taisent. Je les vois.',
      'Si je pensais à toi, je le dirais. Le yaourt de onze heures.',
    ]
    const check = await checker('fr')
    expect(await check(...fine)).toEqual([])
  })

  it('follows Quebec spacing in a fr-CA project, France’s otherwise', async () => {
    const t = await testPlugin(raw, setup, { language: 'fr' })
    const spacing = async (spelling: string, text: string) =>
      (
        await t.host.runChecker('grammar', {
          language: 'fr',
          spelling,
          locale: 'fr',
          paragraphs: [text],
        })
      )
        .filter((i) => i.rule === 'fr-punctuation-space' || i.rule === 'missing-space')
        .map((i) => `${text.slice(i.start, i.end)} → ${i.replacements?.[0]}`)
    const text = 'Vraiment ? Oui\u00a0! Bien; oui;non : « Non ».'
    expect(await spacing('fr-CA', text)).toEqual([
      ' ? → ?',
      '\u00a0! → !',
      '; → ; ',
      ' : → \u00a0:',
      '«  → «\u00a0',
      ' » → \u00a0»',
    ])
    expect(await spacing('fr-CA', 'Quoi? Oui\u202f! Bien; ici\u00a0: oui.')).toEqual([])
    expect(await spacing('fr-FR', 'Quoi? Bien;')).toEqual(['? → \u202f?', '; → \u202f;'])
  })

  it('writes its messages in the writer’s language, whatever the book’s', async () => {
    const check = await checker('en', 'fr')
    const [i] = await check('a apple')
    expect(i?.message).toMatch(/^En anglais, « an »/)
  })
})
