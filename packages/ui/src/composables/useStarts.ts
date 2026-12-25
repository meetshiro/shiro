import {
  skillStartInputs,
  startMessage,
  startMissing,
  startValues,
  startValueText,
  type Attachment,
  type OutlineIdea,
  type StartInput,
  type StartRecord,
} from '@shiro/ai'
import { bookOf, chapterWordsOf, langOf, lengthsAround, readPublish, targetOf } from '@shiro/core'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useShiroStore } from '../stores/shiro'
import { useWorkspaceStore } from '../stores/workspace'
import { useSkillLabels } from './useSkillLabels'

/** A start as its card shows it: what it is called, what it asks, and what it sends. */
export interface StartSpec {
  id: string
  title: string
  /** The request the card sends, ahead of the values. */
  ask: string
  /** The button that sends it. */
  go: string
  inputs: StartInput[]
}

export const OUTLINE_FEELS = ['quiet', 'tense', 'funny', 'dark', 'hopeful'] as const
/** Chapters only, or chapters grouped in parts: asked before the first outline, not after. */
export const OUTLINE_SHAPES = ['chapters', 'parts'] as const

/**
 * Guided starts (docs/ai, "Guided starts"): Shiro's own (the outline) and the writer's skills
 * that declare inputs. Each opens a new conversation on its card; the card's values become the
 * message. Skills answer in the chat only; the outline lands on the Board.
 */
export function useStarts() {
  const { t, n: num, locale } = useI18n()
  const shiro = useShiroStore()
  const workspace = useWorkspaceStore()
  const skillLabel = useSkillLabels()

  const book = () => {
    const v = workspace.vault
    return v ? bookOf(v.project, v.series) : { fiction: true, genre: null }
  }
  /** The book's length: its target, else its genre's. */
  const words = () => workspace.vault?.project.goals?.target || targetOf(book())
  const baseWords = () => targetOf(book())

  function outline(): StartSpec {
    const v = workspace.vault
    const inParts = !!v?.manuscript.children.some((c) => v.isPart(c))
    return {
      id: 'outline',
      title: t('starts.outline.title'),
      ask: t('starts.outline.ask'),
      go: t('starts.outline.go'),
      inputs: [
        {
          id: 'about',
          type: 'text',
          label: t('starts.outline.about'),
          placeholder: t('starts.outline.aboutPlaceholder'),
          prefill: 'book.description',
        },
        {
          id: 'length',
          type: 'choice',
          label: t('starts.outline.length'),
          default: String(words()),
          // In words, as writers count (docs/start-with-ai, "Length in words"): three around the
          // book's target, else its genre's.
          options: lengthsAround(baseWords(), v?.project.goals?.target ?? null).map((w) => ({
            value: String(w),
            label: t('starts.outline.words', { n: num(w) }),
          })),
        },
        {
          id: 'parts',
          type: 'choice',
          label: t('starts.outline.parts'),
          default: inParts ? 'parts' : 'chapters',
          options: OUTLINE_SHAPES.map((x) => ({
            value: x,
            label: t(`starts.outline.shapes.${x}`),
          })),
        },
        {
          id: 'feel',
          type: 'tags',
          label: t('starts.outline.feel'),
          optional: true,
          options: OUTLINE_FEELS.map((f) => ({ value: f, label: t(`starts.outline.feels.${f}`) })),
        },
      ],
    }
  }

  function spec(id: string): StartSpec | null {
    if (id === 'outline') return outline()
    if (!id.startsWith('skill:')) return null
    const s = shiro.skills.find((x) => x.name === id.slice('skill:'.length))
    if (!s?.inputs?.length) return null
    const title = skillLabel.title(s)
    return {
      id,
      title,
      ask: t('starts.skill.ask', { title }),
      go: t('starts.skill.go'),
      inputs: skillStartInputs(s, langOf(locale.value)),
    }
  }

  /** Every start the chat's `/` menu offers: the outline, then skills with inputs. */
  const all = computed<StartSpec[]>(() => [
    outline(),
    ...shiro.skills
      .filter((s) => s.inputs?.length)
      .map((s) => spec(`skill:${s.name}`))
      .filter((s): s is StartSpec => !!s),
  ])

  /** Opens the start's card on a new conversation, filled from the book. */
  function begin(id: string) {
    const sp = spec(id)
    const project = workspace.vault?.project
    if (!sp || !project) return
    const values = startValues(sp.inputs, {
      title: project.title,
      description: readPublish(project).description ?? '',
    })
    shiro.begin({ id, values })
  }

  const missing = (sp: StartSpec, r: StartRecord) => startMissing(sp.inputs, r.values)

  /** Sends the card: the outline is made at once, a skill is asked in the chat. */
  async function send(r: StartRecord, files: Attachment[] = []) {
    const sp = spec(r.id)
    if (!sp || missing(sp, r).length) return
    const message = startMessage(sp.ask, sp.inputs, r.values)
    if (sp.id !== 'outline') return shiro.sendStart(r, message, undefined, files)
    const length = Number(r.values.length)
    const feel = sp.inputs.find((i) => i.id === 'feel')!
    return shiro.sendStart(r, message, {
      premise: String(r.values.about ?? ''),
      options: {
        ...(length > 0 ? { words: length, chapterWords: chapterWordsOf(book()) } : {}),
        ...(r.values.parts === 'parts' || r.values.parts === 'chapters'
          ? { parts: r.values.parts === 'parts' }
          : {}),
        feel: startValueText(feel, r.values.feel)
          .split(', ')
          .filter(Boolean)
          .map((f) => f.toLowerCase()),
      },
      title: sp.title,
      reply: (o: OutlineIdea | null) =>
        o
          ? t('starts.outline.done', {
              chapters: o.chapters.length,
              scenes: o.chapters.reduce((n, c) => n + c.scenes.length, 0),
            })
          : t('ideas.choices.failed.none'),
    })
  }

  /**
   * "Ask me instead": the card becomes a conversation. Shiro asks what it needs, one question at
   * a time, then proposes (the outline on the Board, a skill's answer in the chat).
   */
  async function askMe(r: StartRecord, files: Attachment[] = []) {
    const sp = spec(r.id)
    if (!sp) return
    const ask =
      sp.id === 'outline' ? t('starts.outline.askMe') : t('starts.skill.askMe', { title: sp.title })
    return shiro.sendStart(r, startMessage(ask, sp.inputs, r.values), undefined, files)
  }

  return { spec, all, begin, send, askMe, missing }
}
