import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'

// Content (docs/templates/README.md, “French”): no French template says
// "il" of a character it does not know. A subject "il", an inversion ("veut-il") or a stressed
// "lui" ("pour lui", "lui-même") fails, unless it is about a thing or impersonal: then the allow
// list holds it, with what it refers to. An indirect "lui" ("lui fait honte") says no gender.

const ROOT = join(__dirname, '..', 'templates')

// Word edges by letter, not by `\b`, which takes "œ" for a gap ("clin d’œil").
const B = '(?<!\\p{L})'
const E = '(?!\\p{L})'
const MASCULINE = new RegExp(
  `(-t-il${E}|(?<=\\p{L})-il${E}|${B}[Ii]l${E}|${B}(?:pour|de|à|avec|sans|chez|sur|contre|que|qu’|sauf de|envers|vers|par) lui${E}|${B}lui-même${E}|${B}lui seul${E}|${B}Lui${E})`,
  'u',
)
/** "Il y a", "il faut", "que s’est-il passé": no one. */
const IMPERSONAL = new RegExp(
  `${B}[Ii]l (?:y a|y avait|y aura|faut|fallait|faudra|reste|s’agit|vaut mieux|est temps|se passe|arrive)${E}|(?:s’est|se passe|se passera|arrive|arrivera|reste|faut|manque|y a)-t?-?il${E}|${B}s’il (?:te|vous) plaît${E}`,
  'gu',
)

function frenchFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name)
    if (statSync(p).isDirectory()) return frenchFiles(p)
    return /\.fr\.(md|ya?ml)$/.test(name) ? [p] : []
  })
}

interface Allowed {
  file: string
  text: string
  why: string
}

describe('French templates', () => {
  const allow = JSON.parse(
    readFileSync(join(__dirname, 'fixtures', 'french-gender-allow.json'), 'utf8'),
  ) as Allowed[]
  const lines = frenchFiles(ROOT).flatMap((p) =>
    readFileSync(p, 'utf8')
      .split('\n')
      .map((text, i) => ({ file: relative(ROOT, p), line: i + 1, text })),
  )

  it('never say "il" of a character whose gender they cannot know', () => {
    const found = lines
      .filter((l) => MASCULINE.test(l.text.replace(IMPERSONAL, '')))
      .filter((l) => !allow.some((a) => a.file === l.file && l.text.includes(a.text)))
      .map((l) => `${l.file}:${l.line}: ${l.text.trim()}`)
    expect(found).toEqual([])
  })

  it('allow only what is still there, each with what it refers to', () => {
    const stale = allow
      .filter(
        (a) => !a.why.trim() || !lines.some((l) => l.file === a.file && l.text.includes(a.text)),
      )
      .map((a) => `${a.file}: ${a.text}`)
    expect(stale).toEqual([])
  })
})
