import {
  addBookLanguage,
  alignTranslation,
  bookLanguages,
  BOOK_LANGUAGES,
  countWords as bookWords,
  emptyTranslation,
  glossary,
  languageProgress,
  LANGUAGE_NAMES,
  paraHash,
  readTranslation,
  rebuildTranslation,
  removeBookLanguage,
  setGlossaryTerm,
  splitParagraphs,
  TYPOGRAPHY,
  writeTranslation,
  type BookLanguage,
  type ParagraphWrite,
} from '@shiro/core'
import { z } from 'zod'
import { findScene, isHidden } from './book'
import { PROVENANCE_FILE } from './changes'
import { approved, clip, fail, needConfirm, ok, tool } from './toolkit'
import type { ToolCtx } from './tools'
import { countWords as latinWords } from './text'
import { entryNamed } from './world-tools'

/**
 * Words as the book counts them: Hindi keeps its vowel signs inside a word, and each kana and
 * kanji is a word, so passages and budgets stay the right size. Other text keeps the count Shiro
 * has always used.
 */
const countWords = (s: string): number =>
  /[\p{sc=Deva}\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}]/u.test(s) ? bookWords(s) : latinWords(s)

/**
 * Translations for agents (docs/translations.md): what Publish › Translations and Write's side by
 * side view do, from Shiro's chat, over MCP and from the CLI. Shiro reads where a language stands,
 * reads a scene paragraph against paragraph, writes translated paragraphs (they count as
 * generated text of that language), keeps a paragraph whose original changed, and keeps the
 * glossary. Removing a language always asks; writing asks in Manual.
 */

const LANG = z.enum(BOOK_LANGUAGES)

const schema = z.object({
  action: z
    .enum(['list', 'add', 'remove', 'read', 'write', 'keep', 'glossary', 'set_glossary'])
    .describe(
      'list: the book’s languages and how far each follows the original; add / remove a language (remove needs confirmed); read: a scene paragraph by paragraph, original against translation, with each paragraph’s state; write: set translated paragraphs (and the title) of a scene; keep: mark a translated paragraph as following its changed original as it is; glossary: names and invented words and what they become; set_glossary: set (or clear with "") what a term becomes.',
    ),
  language: LANG.optional().describe('The translation’s language code.'),
  scene: z.string().optional().describe('read, write, keep: the scene, by id or title.'),
  paragraphs: z
    .array(z.object({ index: z.number().int().min(1), text: z.string() }))
    .optional()
    .describe(
      'write: translated paragraphs by the original paragraph’s number (from read, 1-based). keep: the numbers to keep, text ignored.',
    ),
  title: z.string().optional().describe('write: the scene’s title in the language.'),
  term: z.string().optional().describe('set_glossary: the name or invented word.'),
  value: z.string().optional().describe('set_glossary: what it becomes; "" keeps it as written.'),
  confirmed: z.boolean().optional().describe('Set after the writer confirmed a remove.'),
})

type Input = z.infer<typeof schema>

function need(i: Input, ctx: ToolCtx): BookLanguage | string {
  if (!i.language) return 'Give the language code in `language`.'
  if (!bookLanguages(ctx.book.vault.project).some((l) => l.code === i.language))
    return `The book has no ${LANGUAGE_NAMES[i.language]} translation. Add it first.`
  return i.language
}

const translations = tool({
  name: 'translations',
  description:
    'The book’s translations, kept inside the book and following the original paragraph by paragraph (Publish › Translations, Write › Side by side). list languages and progress, add or remove a language, read a scene original against translation, write translated paragraphs, keep a paragraph whose original changed, and read or set the glossary (what names and invented words become). When you translate, follow the glossary and the language’s typography, keep paragraphing exactly, and never translate a scene hidden from Shiro.',
  schema,
  async run(i, ctx) {
    const b = ctx.book
    const v = b.vault
    switch (i.action) {
      case 'list': {
        const langs = bookLanguages(v.project)
        if (!langs.length)
          return ok(
            `No translations yet. The original is in ${LANGUAGE_NAMES[v.project.language]}. Languages: ${BOOK_LANGUAGES.filter((c) => c !== v.project.language).join(', ')}.`,
            'Read the translations: none',
          )
        const lines: string[] = []
        for (const l of langs) {
          const p = await languageProgress(v, l.code)
          lines.push(
            `${l.code} (${LANGUAGE_NAMES[l.code]}): ${p.ok} of ${p.total} paragraphs up to date, ${p.changed} changed in the original, ${p.missing} not translated, ${p.removed} no longer in the original; ${p.ai} as Shiro wrote them, ${p.edited} rewritten by the writer.`,
          )
        }
        return ok(
          lines.join('\n'),
          `Read ${langs.length} translation${langs.length === 1 ? '' : 's'}`,
        )
      }
      case 'add': {
        if (!i.language) return fail('Give the language code in `language`.')
        if (i.language === v.project.language) return fail('That is the original’s language.')
        await addBookLanguage(v, i.language)
        b.hooks?.worldChanged?.()
        return ok(
          `Added ${LANGUAGE_NAMES[i.language]}. Typography: ${TYPOGRAPHY[i.language].rules}`,
          `Added ${LANGUAGE_NAMES[i.language]}`,
        )
      }
      case 'remove': {
        const lang = need(i, ctx)
        if (typeof lang !== 'string' || !BOOK_LANGUAGES.includes(lang as BookLanguage))
          return fail(lang)
        if (!i.confirmed && !approved(ctx, 'translations', i))
          return needConfirm(
            ctx,
            'translations',
            i,
            `Remove the ${LANGUAGE_NAMES[lang as BookLanguage]} translation? Its files go to the trash.`,
          )
        await removeBookLanguage(v, lang as BookLanguage)
        b.hooks?.worldChanged?.()
        return ok(
          'Removed; its files are in the trash.',
          `Removed ${LANGUAGE_NAMES[lang as BookLanguage]}`,
        )
      }
      case 'read': {
        const lang = need(i, ctx)
        if (!BOOK_LANGUAGES.includes(lang as BookLanguage)) return fail(lang)
        const s = i.scene ? findScene(b, i.scene) : undefined
        if (!s) return fail(`No scene ${i.scene ?? '(none given)'}.`)
        if (isHidden(b, s.id)) return fail('The writer hid this scene from Shiro.')
        const doc = await readTranslation(v.fs, lang as BookLanguage, s.id)
        const body = v.bodyOf(s.id)
        const paras = splitParagraphs(body).map((p) => p.text)
        const out = [
          `Scene “${s.title}” → ${LANGUAGE_NAMES[lang as BookLanguage]}${doc?.title ? ` (“${doc.title}”)` : ' (no title yet)'}`,
        ]
        for (const r of alignTranslation(body, doc)) {
          const tr = r.tr !== null ? (doc?.paragraphs[r.tr] ?? '') : ''
          const head =
            r.src !== null
              ? `[${r.src + 1}] ${r.state}${r.edited ? ', rewritten by the writer' : ''}`
              : '[–] removed from the original'
          out.push(
            `${head}\nOriginal: ${r.src !== null ? paras[r.src] : '(gone)'}\nTranslation: ${tr || '(none)'}`,
          )
        }
        return ok(out.join('\n\n'), `Read “${clip(s.title)}” side by side`)
      }
      case 'write':
      case 'keep': {
        const lang = need(i, ctx)
        if (!BOOK_LANGUAGES.includes(lang as BookLanguage)) return fail(lang)
        const l = lang as BookLanguage
        const s = i.scene ? findScene(b, i.scene) : undefined
        if (!s) return fail(`No scene ${i.scene ?? '(none given)'}.`)
        if (isHidden(b, s.id)) return fail('The writer hid this scene from Shiro.')
        const body = v.bodyOf(s.id)
        const n = splitParagraphs(body).length
        const list = i.paragraphs ?? []
        if (!list.length && !(i.action === 'write' && i.title))
          return fail('Give the paragraphs (and for write, their text).')
        const bad = list.find((p) => p.index > n)
        if (bad) return fail(`The scene has ${n} paragraphs; there is no ${bad.index}.`)
        if (i.action === 'write' && ctx.mode === 'manual' && !approved(ctx, 'translations', i))
          return needConfirm(
            ctx,
            'translations',
            i,
            `Write ${list.length} translated paragraph${list.length === 1 ? '' : 's'} of “${clip(s.title)}” in ${LANGUAGE_NAMES[l]}?`,
          )
        const doc = (await readTranslation(v.fs, l, s.id)) ?? emptyTranslation(s.id, l)
        const writes = new Map<number, ParagraphWrite>()
        if (i.action === 'keep') {
          const rows = alignTranslation(body, doc)
          for (const p of list) {
            const r = rows.find((x) => x.src === p.index - 1)
            if (r?.tr != null)
              writes.set(p.index - 1, { text: doc.paragraphs[r.tr] ?? '', current: true })
          }
        } else
          for (const p of list) writes.set(p.index - 1, { text: p.text, ai: true, current: true })
        const next = rebuildTranslation(body, doc, writes)
        if (i.action === 'write' && i.title?.trim()) {
          next.title = i.title.trim()
          next.titleFrom = paraHash(s.title)
        }
        await writeTranslation(v.fs, next)
        if (i.action === 'write') {
          const lines = list
            .map((p) =>
              JSON.stringify({
                at: new Date().toISOString(),
                scene: s.id,
                lang: l,
                origin: 'generated',
                words: countWords(p.text),
                text: p.text,
                model: 'agent',
                skills: ['translate'],
                change: `translate-${l}-${s.id}-${p.index - 1}`,
              }),
            )
            .join('\n')
          if (lines) {
            const prev = (await v.fs.exists(PROVENANCE_FILE))
              ? await v.fs.read(PROVENANCE_FILE)
              : ''
            await v.fs.write(PROVENANCE_FILE, `${prev}${lines}\n`)
          }
        }
        b.hooks?.worldChanged?.()
        return ok(
          i.action === 'keep'
            ? `Kept ${writes.size} paragraph${writes.size === 1 ? '' : 's'} as they are.`
            : `Wrote ${writes.size} paragraph${writes.size === 1 ? '' : 's'}${i.title ? ' and the title' : ''}.`,
          `${i.action === 'keep' ? 'Kept' : 'Translated'} “${clip(s.title)}” in ${LANGUAGE_NAMES[l]}`,
        )
      }
      case 'glossary': {
        const g = glossary(b.world)
        if (!g.length) return ok('The World has no names yet.', 'Read the glossary: empty')
        const langs = bookLanguages(v.project).map((x) => x.code)
        const lines = g.map(
          (t) =>
            `${t.term} (${t.kind}): ${langs.map((c) => `${c} ${t.values[c] ?? 'kept'}`).join(', ') || 'no languages yet'}`,
        )
        return ok(lines.join('\n'), `Read the glossary: ${g.length} terms`)
      }
      case 'set_glossary': {
        if (!i.language) return fail('Give the language code in `language`.')
        if (!b.world) return fail('This project has no World.')
        const term = glossary(b.world).find(
          (t) => t.term.toLowerCase() === (i.term ?? '').trim().toLowerCase(),
        )
        const entry = term ? null : entryNamed(b, i.term)
        if (!term && !entry) return fail(`No name or invented word ${i.term ?? '(none given)'}.`)
        await setGlossaryTerm(b.world, term ?? { entry: entry!.id }, i.language, i.value ?? '')
        b.hooks?.worldChanged?.()
        return ok(
          i.value?.trim()
            ? `${term?.term ?? entry!.name} becomes ${i.value.trim()} in ${LANGUAGE_NAMES[i.language]}.`
            : `${term?.term ?? entry!.name} stays as written in ${LANGUAGE_NAMES[i.language]}.`,
          `Glossary: ${clip(term?.term ?? entry!.name)}`,
        )
      }
    }
  },
})

export const TRANSLATION_TOOLS = [translations] as const
