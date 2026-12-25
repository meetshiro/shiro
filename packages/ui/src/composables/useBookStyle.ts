import {
  BUILTIN_SKILLS,
  countWords,
  learnVoice,
  MIN_SAMPLE_WORDS,
  plainProse,
  SAMPLE_WORDS,
  skillTitle,
  STYLE_DESCRIBE,
  STYLE_OWN,
  STYLE_PAGES,
  styleSkillOf,
  voiceSkillName,
  type OfferedStyle,
  type Skill,
  type WrittenStyle,
} from '@shiro/ai'
import { computed } from 'vue'
import { useAiStore } from '../stores/ai'
import { useSkillsStore } from '../stores/skills'

/**
 * The book's style as a skill (docs/start-with-ai, "How it reads"): what With AI's style question
 * turns on when the book is made, and what the Beats foot's Change sets after. A style lives in the
 * project's skills, the normal path every action, the outline and the draft read.
 */

/** The project skill a style Shiro wrote or the writer described is kept as. */
export const BOOK_STYLE = 'book-style'

type Lang = 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'

/** The style skills to offer: the library's and Shiro's, in the book's language. */
export function styleOffered(
  lang: Lang,
  locale = 'en',
): (OfferedStyle & { where: 'account' | 'builtin' | 'plugin' })[] {
  return useSkillsStore()
    .all.filter((s) => s.kind === 'style' && s.where !== 'project' && s.languages.includes(lang))
    .map((s) => ({
      name: s.name,
      title: skillTitle(s, locale),
      short: s.short || s.description,
      where: s.where as 'account' | 'builtin' | 'plugin',
    }))
}

/**
 * Whether a file reads as the writer's prose (a scene, a chapter, an essay), not notes: most of its
 * words are in paragraphs of whole sentences, not in lists, headings or short lines.
 */
export function readsAsProse(text: string): boolean {
  const body = plainProse(text)
  const total = countWords(body)
  if (!total) return false
  let prose = 0
  for (const p of body.split(/\n\s*\n/)) {
    const lines = p.split('\n').filter((l) => l.trim())
    // A list, a table or a run of short lines is notes, whatever their words.
    if (lines.some((l) => /^\s*([-*•+|]|\d+[.)])\s/.test(l))) continue
    const words = countWords(p)
    const sentences = (p.match(/[.!?…。！？]["”»’)]*(\s|$)/g) ?? []).length
    if (words >= 25 && sentences >= 2 && words / lines.length >= 12) prose += words
  }
  return prose / total >= 0.6
}

/**
 * The writer's prose among what they gave With AI: the files that read as prose, never the notes
 * (docs/start-with-ai, "How it reads": a page of their own prose).
 */
export const prosePages = (files: string[]) => files.filter(readsAsProse).join('\n\n')

/** The writer's pages, as a voice is learned from them: prose only, at most a full sample. */
function pagesSample(text: string): string {
  const prose = plainProse(text)
  const words = prose.split(/\s+/)
  return words.length > SAMPLE_WORDS ? words.slice(0, SAMPLE_WORDS).join(' ') : prose
}

export function useBookStyle() {
  const skills = useSkillsStore()

  /** The style the book has: its own style skill, if any. */
  const current = computed(
    () => skills.all.find((s) => s.where === 'project' && s.kind === 'style') ?? null,
  )

  /** A style With AI put in the project: a copy of one from the library or Shiro, or its own. */
  const ours = (s: Skill) =>
    s.name === BOOK_STYLE ||
    BUILTIN_SKILLS.some((b) => b.name === s.name) ||
    skills.account.some((a) => a.name === s.name)

  /** Enough of the writer's own text to learn a voice from. */
  const enoughPages = (text: string) => countWords(plainProse(text)) >= MIN_SAMPLE_WORDS

  /** The style With AI put in goes, never one the writer made in the project. */
  async function clear(keep?: string) {
    const c = current.value
    if (c && c.name !== keep && ours(c)) await skills.remove(c)
  }

  /** A style skill from the library or Shiro, copied into the project. */
  async function copy(name: string) {
    if (current.value?.name === name) return true
    const s = skills.all.find((x) => x.name === name && x.where !== 'project' && x.kind === 'style')
    if (!s) return false
    await clear()
    const { where: _where, ...d } = s
    void _where
    await skills.save(d, 'project')
    return true
  }

  /** A style in words (Shiro's, or the writer's own), kept as the project's `book-style`. */
  async function own(o: { title: string; rules: string; lang: Lang; description: string }) {
    await clear(BOOK_STYLE)
    await skills.save(
      {
        name: BOOK_STYLE,
        title: o.title,
        description: o.description,
        kind: 'style',
        languages: [o.lang],
        short: o.rules.length > 1200 ? `${o.rules.slice(0, 1199)}…` : o.rules,
        body: o.rules,
      },
      'project',
    )
  }

  /**
   * A voice learned from the writer's pages, as the book's voice in the project. A voice the book or
   * the library has already under that name is never replaced nor hidden: the new one takes a name
   * of its own ("your-voice-2").
   */
  async function learn(text: string, lang: Lang, still?: () => boolean) {
    const m = await useAiStore().handle('learn-voice')
    if (!m) return null
    const r = await learnVoice({ model: m, sample: pagesSample(text), lang }).catch(() => null)
    // Learned once the book it was for is closed, or Make stopped: kept in none.
    if (!r || still?.() === false) return null
    // The style before goes once the voice is learned: a voice that cannot be leaves it.
    await clear()
    const taken = new Set(skills.all.map((s) => s.name))
    let name = voiceSkillName()
    for (let i = 2; taken.has(name); i++) name = `${voiceSkillName()}-${i}`
    const skill = { ...r.skill, name }
    await skills.save(skill, 'project')
    return skill
  }

  /**
   * The answer to the style question, turned on (Make the book). The name the book is written in,
   * for the last look and the Beats foot; null for Shiro's own, or when nothing could be turned on
   * (the style the book had then stays).
   */
  async function apply(
    id: string,
    o: {
      written: WrittenStyle[]
      described: string
      pages: string
      lang: Lang
      /** The described style's skill title ("The book's style"). */
      describedTitle: string
      /** False once the book it is for is not the open one: a voice learned is then kept nowhere. */
      still?: () => boolean
    },
  ): Promise<string | null> {
    if (!id || id === STYLE_OWN) {
      await clear()
      return null
    }
    if (id === STYLE_PAGES) {
      const v = o.pages.trim() ? await learn(o.pages, o.lang, o.still) : null
      return v ? skillTitle(v) : null
    }
    if (id === STYLE_DESCRIBE) {
      const text = o.described.trim()
      // Emptied by the writer: no style of their own, as the last look says.
      if (!text) {
        await clear()
        return null
      }
      await own({
        title: o.describedTitle,
        rules: text,
        lang: o.lang,
        description: 'Use for every scene of this book: the style the writer described.',
      })
      return o.describedTitle
    }
    const w = o.written.find((x) => x.id === id)
    if (w) {
      await own({
        title: w.name,
        rules: w.rules,
        lang: o.lang,
        description: `Use for every scene of this book: ${w.line || w.name}.`,
      })
      return w.name
    }
    const name = styleSkillOf(id)
    if (name && (await copy(name)))
      return skillTitle(skills.all.find((s) => s.name === name) ?? { name })
    return null
  }

  return { current, ours, clear, copy, own, apply, enoughPages }
}
