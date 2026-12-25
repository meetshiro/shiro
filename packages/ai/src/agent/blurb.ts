import { readPublish, sceneInfo, typeOf } from '@shiro/core'
import { complete } from '../types'
import { isHidden, textOf, visibleEntries, type Book } from './book'
import type { ModelHandle } from './harness'
import { BUILTIN_SKILLS } from './skills'
import { writtenIn } from './spelling'
import { countWords } from './text'

/**
 * Blurb kit (AI System section 3, in Publish): a back-cover blurb, three hook lines, a short pitch
 * and seven keywords, drafted from the outline up to the midpoint so nothing past it is spoiled.
 * Nothing is saved: the writer picks what to use in Details.
 */

export interface BlurbKit {
  blurb: string
  hooks: string[]
  pitch: string
  keywords: string[]
}

export const BLURB_SCHEMA = {
  type: 'object',
  properties: {
    blurb: { type: 'string' },
    hooks: { type: 'array', items: { type: 'string' }, maxItems: 3 },
    pitch: { type: 'string' },
    keywords: { type: 'array', items: { type: 'string' }, maxItems: 7 },
  },
  required: ['blurb', 'hooks', 'pitch', 'keywords'],
  additionalProperties: false,
} as const

/** KDP's limits: 4,000 characters of description, 7 keywords of up to 50 characters each. */
export const KDP_DESCRIPTION_MAX = 4000
export const KDP_KEYWORD_MAX = 50
export const PITCH_MAX = 300

/** What the model sees: the book's details, the lead cast, and the outline to the midpoint. */
export function blurbContext(b: Book): string {
  const v = b.vault
  const info = readPublish(v.project)
  const scenes = v.scenes()
  const total = scenes.reduce((n, s) => n + s.words, 0)
  const outline: string[] = []
  let seen = 0
  for (const s of scenes) {
    if (total && seen >= total / 2) break
    seen += s.words
    // A scene hidden from Shiro is not named in the outline.
    if (isHidden(b, s.id)) continue
    const syn = sceneInfo(s).synopsis
    if (syn) outline.push(`- ${s.title}: ${syn}`)
  }
  // The first scene Shiro may read, without the prompts a template left in it.
  const first = scenes.find((s) => !isHidden(b, s.id))
  const opening = first ? textOf(b, first.id).split(/\s+/).slice(0, 400).join(' ') : ''
  const entries = visibleEntries(b)
  const lead = (b.cast ?? [])
    .map((c) => entries.find((e) => e.name === c.entry))
    .filter((e) => !!e)
    .map((e) => `- ${e.name}${e.body.trim() ? `: ${e.body.trim().slice(0, 300)}` : ''}`)
  return [
    `Title: ${v.project.title}`,
    info.subtitle ? `Subtitle: ${info.subtitle}` : '',
    `Kind: ${typeOf(v.project)}. Language: ${v.project.language}.`,
    info.genre ? `Genre: ${info.genre}` : '',
    b.series ? `Series: ${b.series.name}, book ${b.book} of ${b.series.total}` : '',
    lead.length ? `Lead characters:\n${lead.join('\n')}` : '',
    outline.length ? `Outline to the midpoint:\n${outline.join('\n')}` : '',
    opening ? `Opening:\n${opening}` : '',
    info.description ? `The writer's current description:\n${info.description}` : '',
  ]
    .filter(Boolean)
    .join('\n\n')
}

const clean = (s: unknown) => (typeof s === 'string' ? s.replace(/\s+\n/g, '\n').trim() : '')

/** Keeps what fits KDP's limits and drops the rest. */
export function checkKit(raw: Partial<Record<keyof BlurbKit, unknown>>): BlurbKit | null {
  const blurb = clean(raw.blurb).slice(0, KDP_DESCRIPTION_MAX)
  if (!blurb || countWords(blurb) < 20) return null
  const list = (x: unknown) => (Array.isArray(x) ? x.map(clean).filter(Boolean) : [])
  const keywords = [
    ...new Set(list(raw.keywords).filter((k) => k.length <= KDP_KEYWORD_MAX)),
  ].slice(0, 7)
  return {
    blurb,
    hooks: list(raw.hooks).slice(0, 3),
    pitch: clean(raw.pitch).slice(0, PITCH_MAX),
    keywords,
  }
}

export async function blurbKit(
  m: ModelHandle,
  b: Book,
  signal?: AbortSignal,
): Promise<BlurbKit | null> {
  const skill = BUILTIN_SKILLS.find((s) => s.name === 'kdp-blurb')!
  const lang = writtenIn(b.vault.project)
  const prompt = [
    blurbContext(b),
    `Write in ${lang}. Follow this checklist for the blurb:\n${skill.body}`,
    'Also give three hook lines under 20 words for ads and the cover, a pitch of one or two sentences under 300 characters, and seven search keywords or short phrases readers would type on Amazon, none repeating words from the title.',
    'Use only what the material says. Never invent names, places or events.',
  ].join('\n\n')
  const res = await complete(
    m.adapter,
    {
      model: m.id,
      system: [{ text: 'You write book marketing copy for the author. Answer with JSON only.' }],
      messages: [{ role: 'user', content: [{ type: 'text', text: prompt }] }],
      temperature: 0.7,
      maxTokens: 1200,
      ...(m.profile.structuredOutput !== 'prompt'
        ? {
            schema: {
              name: 'blurb_kit',
              schema: BLURB_SCHEMA as unknown as Record<string, unknown>,
            },
          }
        : {}),
    },
    signal,
  )
  try {
    return checkKit(JSON.parse(res.text.replace(/^```(?:json)?|```$/g, '').trim()))
  } catch {
    return null
  }
}
