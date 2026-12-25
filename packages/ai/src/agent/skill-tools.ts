import { z } from 'zod'
import { checkSkill, hasErrors, SKILL_LIMITS, skillErrorsText } from './skill-files'
import {
  matchSkill,
  SHORT_TOKENS,
  SKILL_KINDS,
  SKILL_NAME,
  skillFiles,
  skillFolderName,
  skillTitle,
  type Skill,
  type SkillKind,
} from './skills'
import { approved, fail, needConfirm, ok } from './toolkit'
import type { ToolCtx, ToolResult } from './tools'
import { readBookSound, writeBookSound } from './voice'

/**
 * Writing skills for agents (packages/ui stores/skills.ts): the writer's skills are theirs, kept in
 * their library, never in a project. Skills from the gallery, plugins and Shiro itself, and what
 * Shiro keeps of the book (its style, its characters' voices), are read only. Creating and
 * changing a skill asks in Manual; deleting one always asks.
 */

const KINDS = SKILL_KINDS.filter((k) => k !== 'voice') as Exclude<SkillKind, 'voice'>[]

export const skillWriteFields = {
  title: z
    .string()
    .optional()
    .describe(
      'create, update: the name the writer sees in their library, about the writing ("My voice", "Salt and storms"). Never the writer\'s name.',
    ),
  description: z
    .string()
    .optional()
    .describe(
      'create, update: when to use it ("Use when …"), the line models see first and the writer reads in their library. About the writing ("the writer\'s voice in this book"), never naming the writer.',
    ),
  kind: z
    .enum(KINDS as [Exclude<SkillKind, 'voice'>, ...Exclude<SkillKind, 'voice'>[]])
    .optional()
    .describe('create, update: craft (default), style, task or reference.'),
  body: z
    .string()
    .optional()
    .describe(
      `create, update: the skill itself, in Markdown: rules about writing, no code. Quotes from the book or an author stay short: at most ${SKILL_LIMITS.quoteWords} words each, ${SKILL_LIMITS.quotes} in all.`,
    ),
  short: z
    .string()
    .optional()
    .describe(
      `create, update: the rules in about ${SHORT_TOKENS} tokens (at most ${SKILL_LIMITS.shortTokens}), for small models.`,
    ),
  files: z
    .record(z.string(), z.string())
    .optional()
    .describe(
      'create, update: extra Markdown files by name (examples.md). On update they replace files of the same name; an empty text removes one.',
    ),
  styles: z
    .array(z.string())
    .optional()
    .describe(
      "sound: the style skills of the writer's library this book is written in, by name or title; [] for none of theirs.",
    ),
}

export type SkillWriteInput = {
  action: string
  name?: string
} & { [K in keyof typeof skillWriteFields]?: z.infer<(typeof skillWriteFields)[K]> }

/** Extra file names a skill may carry: Markdown or text, beside SKILL.md. */
const FILE_NAME = /^[\w][\w .-]{0,80}\.(md|txt)$/i

function askInManual(ctx: ToolCtx, i: SkillWriteInput, question: string): ToolResult | null {
  return ctx.mode === 'manual' && !approved(ctx, 'skill', i)
    ? needConfirm(ctx, 'skill', i, question)
    : null
}

function filesAfter(
  have: Record<string, string> | undefined,
  given: Record<string, string> | undefined,
): Record<string, string> | string {
  const out = { ...(have ?? {}) }
  for (const [name, text] of Object.entries(given ?? {})) {
    if (name === 'SKILL.md' || !FILE_NAME.test(name) || name.includes('/'))
      return `"${name}" cannot be a skill's file. Use a name like examples.md.`
    if (text.trim()) out[name] = text
    else delete out[name]
  }
  return out
}

/** Keeps the turn's list of skills in step with what was written. */
function remember(ctx: ToolCtx, s: Skill | null, name: string) {
  const at = ctx.skills.findIndex((x) => x.name === name && (!s || x.where === s.where))
  if (s) {
    if (at >= 0) ctx.skills[at] = s
    else ctx.skills.unshift(s)
  } else if (at >= 0) ctx.skills.splice(at, 1)
}

/**
 * The checks the library runs before it keeps a skill (skill-files.ts), run first, so a refusal
 * says what to fix instead of only that it failed.
 */
function checked(s: Skill): ToolResult | null {
  const c = checkSkill(skillFiles(s), 'account')
  if (!hasErrors(c)) return null
  return fail(`The skill was not saved: ${skillErrorsText(c.problems)} Fix that and try again.`)
}

/**
 * skill sound: names the styles from the writer's library the book is written in, in its settings
 * (Publish › Book, How this book sounds), so Shiro's own actions apply them and an agent's
 * project card names them.
 */
async function bookSound(i: SkillWriteInput, ctx: ToolCtx): Promise<ToolResult> {
  if (!i.styles)
    return fail("Give styles: the style skills of the writer's library, or [] for none.")
  const library = ctx.skills.filter((s) => s.where === 'account')
  const styles = library.filter((s) => s.kind === 'style')
  const offer = styles.length
    ? `Styles in the writer's library: ${styles.map((s) => `${s.name} ("${skillTitle(s)}")`).join(', ')}.`
    : "The writer's library has no style yet."
  const picked: Skill[] = []
  for (const want of i.styles) {
    const s = matchSkill(library, want)
    if (!s) return fail(`No style "${want}" in the writer's library. ${offer}`)
    if (s.kind !== 'style')
      return fail(
        `${s.name} is a ${s.kind} skill: only a style is how a book sounds. ${s.kind === 'voice' ? 'The writer’s voices apply to every book already.' : offer}`,
      )
    if (!picked.includes(s)) picked.push(s)
  }
  const fs = ctx.book.vault.fs
  const before = await readBookSound(fs)
  const names = picked.map((s) => s.name)
  if (before.length === names.length && before.every((n) => names.includes(n)))
    return ok(
      names.length
        ? `The book is already written in ${picked.map((s) => skillTitle(s)).join(', ')}.`
        : 'The book has no style from the writer’s library already.',
      'Nothing to change',
    )
  const what = names.length
    ? `Write this book in ${picked.map((s) => `"${skillTitle(s)}"`).join(' and ')}?`
    : 'Stop writing this book in a style from your library?'
  const wait = askInManual(ctx, i, what)
  if (wait) return wait
  await writeBookSound(fs, names)
  const line = names.length
    ? `This book is written in ${picked.map((s) => skillTitle(s)).join(' and ')} now`
    : 'This book has no style from the writer’s library now'
  return ok(
    `${line}: the writer sees it in Publish › Book, How this book sounds, Shiro's own actions apply it, and the project card names it.`,
    line,
  )
}

/** skill create, update, delete, sound. */
export async function skillWrite(i: SkillWriteInput, ctx: ToolCtx): Promise<ToolResult> {
  if (i.action === 'sound') return bookSound(i, ctx)
  if (!(ctx.saveSkill && ctx.deleteSkill))
    return fail("The writer's library is not reachable here: skills can't be changed.")
  const own = ctx.skills.filter((s) => s.where === 'account')
  const raw = i.name?.trim() || (i.action === 'create' ? (i.title ?? '') : '')
  if (!raw.trim())
    return fail(i.action === 'create' ? 'Give the skill a name or a title.' : 'Name the skill.')
  // A title given as the name ("My voice") makes the name, as the skill editor does.
  const given = raw.trim()
  const name = SKILL_NAME.test(given.toLowerCase())
    ? given.toLowerCase()
    : i.action === 'create'
      ? skillFolderName(given)
      : (matchSkill(own, given)?.name ?? given.toLowerCase())
  const title = i.title?.trim() || (i.action === 'create' && given !== name ? given : '')
  const place = "the writer's library"
  if (i.action === 'create') {
    if (!SKILL_NAME.test(name))
      return fail('A skill name is lowercase words joined by hyphens, like hard-boiled-noir.')
    const there = own.find((s) => s.name === name)
    if (there)
      return fail(
        `The writer's library already has "${skillTitle(there)}" (${name}). If the writer means that one, update it (action update, name ${name}); otherwise ask the writer what to call the new one. Never make up a name for it.`,
      )
    const description = i.description?.trim()
    const body = i.body?.trim()
    if (!description || !body) return fail('Give the description and the body.')
    const files = filesAfter(undefined, i.files)
    if (typeof files === 'string') return fail(files)
    const s: Skill = {
      name,
      ...(title ? { title } : {}),
      description,
      kind: i.kind ?? 'craft',
      languages: ['en', 'fr'],
      short: i.short?.trim() ?? '',
      body,
      ...(Object.keys(files).length ? { files } : {}),
      where: 'account',
    }
    const refused = checked(s)
    if (refused) return refused
    const wait = askInManual(ctx, i, `Add the skill ${name} to ${place}?`)
    if (wait) return wait
    await ctx.saveSkill(s)
    remember(ctx, s, name)
    const line = `Added the skill ${name} to ${place}`
    return ok(`${line}.`, line)
  }
  const s = own.find((x) => x.name === name)
  if (!s) {
    const elsewhere = ctx.skills.find((x) => x.name === name)
    if (elsewhere)
      return fail(
        `${name} ${elsewhere.gallery ? 'comes from the gallery' : elsewhere.where === 'plugin' ? 'comes from a plugin' : elsewhere.where === 'project' ? 'is what Shiro keeps of this book (its style or a voice)' : 'is one of Shiro’s own'}: it is read only. Create a skill of your own instead.`,
      )
    const mine = own.filter((x) => !x.gallery)
    return fail(
      `No skill "${given}" in ${place}.${mine.length ? ` It has: ${mine.map((x) => `${x.name} ("${skillTitle(x)}")`).join(', ')}.` : ''}`,
    )
  }
  if (s.gallery)
    return fail(
      `${name} was installed from the gallery: it is read only. Create a skill of your own instead.`,
    )
  if (i.action === 'delete') {
    if (!approved(ctx, 'skill', i))
      return needConfirm(ctx, 'skill', i, `Delete the skill ${name} from ${place}?`)
    await ctx.deleteSkill(name)
    remember(ctx, null, name)
    const line = `Deleted the skill ${name}`
    return ok(`${line}.`, line)
  }
  // update
  const files = filesAfter(s.files, i.files)
  if (typeof files === 'string') return fail(files)
  const changed = (['title', 'description', 'kind', 'body', 'short'] as const).filter(
    (k) => i[k] !== undefined,
  )
  if (!changed.length && !i.files)
    return fail('Give what to change: title, description, kind, body, short or files.')
  if (s.kind === 'voice' && i.kind)
    return fail('A voice skill stays a voice: it was learned from the writer’s text.')
  const next: Skill = {
    ...s,
    ...(i.title !== undefined ? { title: i.title.trim() } : {}),
    ...(i.description?.trim() ? { description: i.description.trim() } : {}),
    ...(i.kind ? { kind: i.kind } : {}),
    ...(i.body?.trim() ? { body: i.body.trim() } : {}),
    ...(i.short !== undefined ? { short: i.short.trim() } : {}),
  }
  if (!next.title) delete next.title
  if (Object.keys(files).length) next.files = files
  else delete next.files
  const what = [...changed, ...(i.files ? ['files'] : [])].join(', ')
  const refused = checked(next)
  if (refused) return refused
  const wait = askInManual(ctx, i, `Change the skill ${name} (${what})?`)
  if (wait) return wait
  await ctx.saveSkill(next)
  remember(ctx, next, name)
  const line = `Changed the skill ${name}: ${what}`
  return ok(`${line}.`, line)
}
