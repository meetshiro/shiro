import {
  factAtPosition,
  factTypeOf,
  findMentions,
  linkTarget,
  mentionMatcher,
  sceneInfo,
  type Entry,
} from '@shiro/core'
import { textOf, visibleEntries, type Book } from '../agent/book'

/**
 * What Knowledge's prompt holds besides the scene (docs/analysis 8.3): the characters name matching
 * finds in the scene with its point of view, so a first-person narrator is a holder even when never
 * named, and at most 40 secrets in 2,000 tokens. Nothing a reading found is in it: Knowledge reads
 * the scene alone, so nothing upstream changes it (principle 7).
 */

export const SECRETS_MAX = 40
export const SECRETS_TOKENS = 2000
/** About four characters to a token, as the budget counts them. */
const tokens = (s: string) => Math.ceil(s.length / 4)

const PEOPLE = ['character']
const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
const links = (v: unknown): string[] =>
  (Array.isArray(v) ? v : v ? [v] : []).map((x) => linkTarget(String(x)) ?? String(x))

/** The scene's characters, by name matching, and its point of view marked as such. */
export function knowledgeCast(b: Book, scene: string): string {
  const n = b.vault.node(scene)
  if (!n) return ''
  const people = visibleEntries(b).filter((e) => PEOPLE.includes(e.kind))
  const text = `${n.title}\n${textOf(b, scene)}`
  const hits = new Set(findMentions(text, mentionMatcher(people)).map((m) => m.id))
  const info = sceneInfo(n)
  const pov = info.pov ? (linkTarget(info.pov) ?? info.pov).toLowerCase() : ''
  const isPov = (e: Entry) => !!pov && [e.name, ...e.aliases].some((x) => x.toLowerCase() === pov)
  const lines: string[] = []
  const povEntry = people.find(isPov)
  if (povEntry) lines.push(`- ${povEntry.name} (point of view: "I" in a first-person scene)`)
  else if (pov) lines.push(`- ${info.pov} (point of view: "I" in a first-person scene)`)
  for (const e of people)
    if (hits.has(e.id) && e !== povEntry)
      lines.push(`- ${e.name}${e.aliases.length ? ` (also ${e.aliases.join(', ')})` : ''}`)
  return lines.join('\n') || 'none named'
}

/** A secret as the prompt names it: its name, its statement, and whether it is true. */
function secretLine(e: Entry): string {
  const statement = str(e.data.statement)
  const truth = str(e.data.truth)
  const t = truth === 'false' ? ' (false: a rumour or a lie)' : truth === 'open' ? ' (open)' : ''
  return `- ${e.name}${statement && statement !== e.name ? `: ${statement}` : ''}${t}`
}

/**
 * At most 40 secrets in 2,000 tokens: first those whose name, aliases or `about` entries appear in
 * the scene, then the most recent others (the last in the World's order).
 */
export function knowledgeSecrets(b: Book, scene: string): string {
  const all = visibleEntries(b).filter((e) => e.kind === 'secret')
  if (!all.length) return 'none yet'
  const text = textOf(b, scene)
  const named = new Set(findMentions(text, mentionMatcher(all)).map((m) => m.id))
  const people = visibleEntries(b).filter((e) => e.kind !== 'secret')
  const mentioned = new Set(
    findMentions(text, mentionMatcher(people)).map((m) => people.find((e) => e.id === m.id)!.name),
  )
  const about = (e: Entry) =>
    links(e.data.about).some((a) => [...mentioned].some((m) => m.toLowerCase() === a.toLowerCase()))
  const first = all.filter((e) => named.has(e.id) || about(e))
  const rest = all.filter((e) => !first.includes(e)).reverse()
  const out: string[] = []
  let used = 0
  for (const e of [...first, ...rest]) {
    if (out.length >= SECRETS_MAX) break
    const line = secretLine(e)
    if (used + tokens(line) > SECRETS_TOKENS) break
    used += tokens(line)
    out.push(line)
  }
  return out.join('\n')
}

/**
 * `{{facts.<type>}}`: what is kept of a fact type for the characters of the scene, as of the scene
 * (12). Only what the writer kept, never what a reading found, so a tracker's reading never feeds
 * on its own findings.
 */
export function keptFacts(b: Book, scene: string, type: string): string {
  const n = b.vault.node(scene)
  if (!n) return ''
  const types = b.story?.types ?? []
  const lines: string[] = []
  for (const e of visibleEntries(b)) {
    const raw = e.data[type]
    if (raw === undefined || raw === null || raw === '') continue
    const t = factTypeOf(types, type, e.kind)
    const at = b.story
      ? factAtPosition(raw, scene, { index: b.story.index, order: t.order }, t).value
      : raw
    const vals = (Array.isArray(at) ? at : at === null || at === undefined ? [] : [at]).map((v) =>
      typeof v === 'object' && v && 'value' in v ? (v as { value: unknown }).value : v,
    )
    if (vals.length)
      lines.push(`- ${e.name}: ${vals.map((v) => linkTarget(String(v)) ?? String(v)).join('; ')}`)
  }
  return lines.join('\n') || 'none'
}
