import type { ProviderId } from '@shiro/ai'

/**
 * Model families, read from a model's name, for the Ask Shiro model menu (picked 2026-11-06): the
 * menu groups models by family and says the family once, in the group's heading, so a row reads
 * "Haiku 5.5" under "Claude" instead of "Claude Haiku 5.5 · Anthropic (Claude)".
 */
const FAMILIES = [
  'Claude',
  'GPT',
  'Gemini',
  'Gemma',
  'Mistral',
  'Ministral',
  'Magistral',
  'Devstral',
  'Qwen',
  'Llama',
  'DeepSeek',
  'Phi',
  'Grok',
  'Kimi',
]

/**
 * The family a model's name starts with, and the name without it. The family stays in the name
 * when only a number would be left ("Gemma 4 E2B", "GPT-6.1 Sol"). Unknown names have no family.
 */
export function familyOf(name: string): { family: string | null; short: string } {
  const trimmed = name.trim()
  const m = /^([A-Za-z]+)(.*)$/s.exec(trimmed)
  const family = m ? (FAMILIES.find((f) => f.toLowerCase() === m[1]!.toLowerCase()) ?? null) : null
  if (!m || !family) return { family: null, short: trimmed }
  const rest = m[2]!
  return { family, short: /^\s+\p{L}/u.test(rest) ? rest.trim() : trimmed }
}

/**
 * A model's name without the maker some services put before it ("OpenAI: GPT-6.1 Sol" on
 * OpenRouter), so the same model reads the same from every source.
 */
export function bareName(name: string): string {
  return name.trim().replace(/^[\p{L}\d .&-]{1,24}:\s+/u, '')
}

/** The maker's mark that heads a family in the model menu; families without one get none. */
export const FAMILY_MARK: Partial<Record<string, ProviderId>> = {
  Claude: 'anthropic',
  GPT: 'openai',
  Gemini: 'google',
  Gemma: 'google',
  Mistral: 'mistral',
  Ministral: 'mistral',
  Magistral: 'mistral',
  Devstral: 'mistral',
}
