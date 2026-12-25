import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

// One word per concept (docs/templates/README.md, “One name per thing”): "kit" meant five things,
// and each use now has the word of its own (book template, genre template, setup, outline, Add from
// a template, the plugins' plain names). Nothing in the template code, Shiro's own templates, the
// template components and stores, or the interface's strings may say kit again, as a word or
// inside an identifier, except the kits that are not this one.

const repo = resolve(__dirname, '../../..')

/** Where the word must not come back: folders (every file in them) and single files. */
const WATCHED = [
  'packages/core/src/templates',
  'packages/core/templates',
  'packages/ui/src/components/templates',
  'packages/ui/src/components/home',
  'packages/ui/src/components/settings/BookPage.vue',
  'packages/ui/src/components/settings/StructurePage.vue',
  'packages/ui/src/components/write/StructureChips.vue',
  'packages/ui/src/stores/templates.ts',
  'packages/ui/src/stores/plugins.ts',
  'packages/ui/src/i18n/en.ts',
  'packages/ui/src/i18n/fr.ts',
]

/** The kits that are not this one, and stay: each pattern is taken out of a line before it is read. */
const ALLOWED: { pattern: RegExp; why: string }[] = [
  { pattern: /-?webkit/gi, why: 'WebKit, its CSS prefixes and webkitdirectory' },
  { pattern: /StarterKit/g, why: 'TipTap’s StarterKit' },
  { pattern: /\bkit: 'Kit'/g, why: 'the Kit mailing provider (readers.ts)' },
  { pattern: /'Blurb kit'|'Kit de quatrième'/g, why: 'Publish’s Blurb kit' },
  { pattern: /backItems/g, why: 'Publish’s back matter, not a kit (bac-kItems)' },
]

function files(path: string): string[] {
  const abs = join(repo, path)
  if (!statSync(abs).isDirectory()) return [abs]
  return readdirSync(abs, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => join(e.parentPath, e.name))
}

describe('one word per concept', () => {
  it('has no kit in the template code, the built-ins or the interface’s strings', () => {
    const found: string[] = []
    for (const file of WATCHED.flatMap(files)) {
      const lines = readFileSync(file, 'utf8').split('\n')
      lines.forEach((line, i) => {
        const rest = ALLOWED.reduce((l, a) => l.replace(a.pattern, ''), line)
        if (/kit/i.test(rest)) found.push(`${relative(repo, file)}:${i + 1}: ${line.trim()}`)
      })
    }
    expect(found).toEqual([])
  })

  it('reads every place it watches', () => {
    for (const path of WATCHED) expect(files(path).length, path).toBeGreaterThan(0)
  })
})

// One name each (docs/templates/README.md, “One name per thing”): a genre template is called what
// its genre is, in each language, so the shelf, the book's settings and Publish never give it two
// names.
describe('a genre template', () => {
  it('has its genre’s name, in English and in French', async () => {
    const { builtinTemplates } = await import('@shiro/core')
    const en = (await import('../src/i18n/en')).default as {
      book: { genres: Record<string, string> }
    }
    const fr = (await import('../src/i18n/fr')).default as {
      book: { genres: Record<string, string> }
    }
    const off: string[] = []
    for (const [lang, words] of [
      ['en', en],
      ['fr', fr],
    ] as const)
      for (const t of builtinTemplates(lang))
        if (t.kind === 'book' && t.genre && t.name !== words.book.genres[t.genre])
          off.push(`${lang} ${t.id}: “${t.name}”, its genre “${words.book.genres[t.genre]}”`)
    expect(off).toEqual([])
  })
})
