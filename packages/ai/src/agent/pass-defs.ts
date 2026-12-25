import { langOf } from '@shiro/core'
import {
  LABEL_COLORS,
  PASS_TEMPLATES,
  clearPassColours,
  forgetPassInScenes,
  passFromTemplate,
  passId,
  passesOf,
  savePasses,
  type PassDef,
  type PassScope,
  type PassTemplate,
} from '@shiro/core'
import { z } from 'zod'
import { findChapter, findScene, isHidden } from './book'
import { approved, fail, needConfirm, ok } from './toolkit'
import type { ToolCtx, ToolResult } from './tools'

/**
 * Pass definitions for agents (docs/revision, packages/ui stores/passes.ts): a new pass from one of
 * Shiro's templates or the writer's own name, checklist and scope; changing them; deleting one,
 * which forgets it in every scene. Definitions are no edit of the text: they ask in Manual, and
 * deleting always asks.
 */

export const passDefFields = {
  template: z
    .enum(PASS_TEMPLATES as unknown as [PassTemplate, ...PassTemplate[]])
    .optional()
    .describe("create: one of Shiro's passes, with its checklist."),
  name: z.string().optional().describe("create (the writer's own pass), update: its name."),
  checklist: z
    .array(z.string())
    .optional()
    .describe('create, update: what to check in every scene, in order. Replaces the list.'),
  scope: z
    .enum(['all', 'chapters', 'status', 'scenes'])
    .optional()
    .describe(
      'create, update: which scenes it covers: all, some chapters, a status, or picked scenes.',
    ),
  within: z
    .array(z.string())
    .optional()
    .describe('With scope: the chapters, the statuses or the scenes, by name.'),
}

export type PassDefInput = {
  action: string
  pass?: string
} & { [K in keyof typeof passDefFields]?: z.infer<(typeof passDefFields)[K]> }

/** In Manual, the call waits for the writer; null: go ahead. */
function askInManual(ctx: ToolCtx, i: PassDefInput, question: string): ToolResult | null {
  return ctx.mode === 'manual' && !approved(ctx, 'passes', i)
    ? needConfirm(ctx, 'passes', i, question)
    : null
}

/** The scope a call asks for, or an error. Hidden scenes are never picked by name. */
function scopeOf(i: PassDefInput, ctx: ToolCtx): PassScope | string | undefined {
  if (!i.scope)
    return i.within ? 'Give the scope the list is for: chapters, status or scenes.' : undefined
  if (i.scope === 'all') return { kind: 'all' }
  const list = (i.within ?? []).map((x) => x.trim()).filter(Boolean)
  if (!list.length) return `Give the ${i.scope === 'status' ? 'statuses' : i.scope} in within.`
  if (i.scope === 'status') return { kind: 'status', values: list }
  const b = ctx.book
  const ids: string[] = []
  for (const ref of list) {
    if (i.scope === 'chapters') {
      const c = findChapter(b, ref)
      if (!c) return `No chapter "${ref}".`
      ids.push(c.folderId ?? c.id)
    } else {
      const n = findScene(b, ref)
      if (!n || n.kind !== 'scene' || isHidden(b, n.id)) return `No scene "${ref}".`
      ids.push(n.id)
    }
  }
  return { kind: i.scope, ids }
}

const scopeText = (s: PassScope) =>
  s.kind === 'all'
    ? 'every scene'
    : s.kind === 'status'
      ? `scenes at ${s.values.join(', ')}`
      : s.kind === 'chapters'
        ? `${s.ids.length} ${s.ids.length === 1 ? 'chapter' : 'chapters'}`
        : `${s.ids.length} ${s.ids.length === 1 ? 'scene' : 'scenes'}`

/** passes create, update, delete. */
export async function passDefine(
  i: PassDefInput,
  ctx: ToolCtx,
  found: PassDef | null,
): Promise<ToolResult> {
  const b = ctx.book
  const v = b.vault
  const all = passesOf(v.project)
  const checklist = i.checklist?.map((c) => c.trim()).filter(Boolean)
  const scope = scopeOf(i, ctx)
  if (typeof scope === 'string') return fail(scope)
  if (i.action === 'create') {
    const lang = langOf(v.project.language)
    const name = i.name?.trim()
    if (!i.template && !name) return fail("Give a template, or the pass's name and checklist.")
    if (name && all.some((d) => d.name.toLowerCase() === name.toLowerCase()))
      return fail(`There is already a pass "${name}".`)
    const base: Omit<PassDef, 'id' | 'state'> = i.template
      ? passFromTemplate(i.template, lang)
      : {
          name: name!,
          color: LABEL_COLORS.find((c) => !all.some((d) => d.color === c)) ?? 'slate',
          checklist: [],
          scope: { kind: 'all' },
        }
    const def: PassDef = {
      ...base,
      ...(name ? { name } : {}),
      ...(checklist ? { checklist } : {}),
      ...(scope ? { scope } : {}),
      id: passId(
        i.template ?? name!,
        all.map((d) => d.id),
      ),
      state: 'todo',
    }
    const wait = askInManual(
      ctx,
      i,
      `Add the ${def.name} (${def.checklist.length} checks, ${scopeText(def.scope)})?`,
    )
    if (wait) return wait
    await savePasses(v, [...all, def])
    b.hooks?.passesChanged?.()
    const line = `Added the ${def.name} [${def.id}]`
    return ok(`${line}. The writer starts it, or start it with passes start.`, line)
  }
  if (!found) return fail(i.pass ? `No pass "${i.pass}". List them first.` : 'Name the pass.')
  if (i.action === 'delete') {
    if (!approved(ctx, 'passes', i))
      return needConfirm(
        ctx,
        'passes',
        i,
        `Delete the ${found.name}? Every scene forgets where it was in it, and its revision colours go. The text stays as it is.`,
      )
    await clearPassColours(v.fs, found.id)
    const n = await forgetPassInScenes(v, found.id)
    await savePasses(
      v,
      passesOf(v.project).filter((d) => d.id !== found.id),
    )
    b.hooks?.passesChanged?.()
    const line = `Deleted the ${found.name}`
    return ok(`${line}${n ? `; ${n} ${n === 1 ? 'scene' : 'scenes'} forgot it` : ''}.`, line)
  }
  // update
  const name = i.name?.trim()
  if (
    name &&
    name.toLowerCase() !== found.name.toLowerCase() &&
    all.some((d) => d.name.toLowerCase() === name.toLowerCase())
  )
    return fail(`There is already a pass "${name}".`)
  if (!name && !checklist && !scope) return fail('Give a new name, checklist or scope.')
  const next: PassDef = {
    ...found,
    ...(name ? { name } : {}),
    ...(checklist ? { checklist } : {}),
    ...(scope ? { scope } : {}),
  }
  const what = [
    name && name !== found.name ? `name ${name}` : '',
    checklist ? `${checklist.length} checks` : '',
    scope ? scopeText(scope) : '',
  ]
    .filter(Boolean)
    .join(', ')
  const wait = askInManual(ctx, i, `Change the ${found.name}: ${what}?`)
  if (wait) return wait
  await savePasses(
    v,
    all.map((d) => (d.id === found.id ? next : d)),
  )
  b.hooks?.passesChanged?.()
  const line = `Changed the ${next.name}: ${what}`
  return ok(`${line}.`, line)
}
