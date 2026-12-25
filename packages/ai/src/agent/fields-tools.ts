import {
  KIND_FOLDERS,
  SCENE_FIELD_TYPES,
  fieldData,
  hasOptions,
  helpOf,
  retypePlan,
  fieldKey,
  fieldUse,
  fieldsOf,
  optionUse,
  readCustomKinds,
  saveFields,
  type FieldChanges,
  type SceneFieldDef,
  type SceneFieldType,
  type ValueMoves,
} from '@shiro/core'
import { z } from 'zod'
import type { Book } from './book'
import { approved, fail, needConfirm, ok, tool } from './toolkit'
import type { ToolCtx, ToolResult } from './tools'

/**
 * Scene and note fields for agents (docs/fields): the definitions Board › Fields edits, with their
 * type, a list's choices and the files they show on. Values stay on `structure set`. Every change
 * asks in Manual; deleting a field, or a choice scenes use, always asks, since their values go.
 */

const TARGETS = ['scene', 'note', ...Object.keys(KIND_FOLDERS)]

const fieldsSchema = z.object({
  action: z.enum(['list', 'create', 'update', 'delete']),
  field: z.string().optional().describe('update, delete: the field, by name or key.'),
  name: z.string().optional().describe('create: its name. update: a new name.'),
  type: z
    .enum(SCENE_FIELD_TYPES as unknown as [SceneFieldType, ...SceneFieldType[]])
    .optional()
    .describe('create (text by default), update.'),
  choices: z
    .array(z.string())
    .optional()
    .describe(
      'For a list (one of them) or tags (any of them): its choices in menu order. On update, the whole list; a choice left out leaves the scenes that have it (they ask the writer).',
    ),
  rename_choices: z
    .record(z.string(), z.string())
    .optional()
    .describe('update: choices to rename, old name to new; scenes follow.'),
  on: z
    .array(z.string())
    .optional()
    .describe(
      'The files it shows on: scene, note, a Notebook kind (character, place…) or a kind of the book’s own, by its id. Scenes alone by default.',
    ),
  kinds: z
    .array(z.string())
    .optional()
    .describe('For entry and entries fields: the kinds of entries it takes; any when empty.'),
  card: z.boolean().optional().describe('Shown on Board cards.'),
  help: z
    .string()
    .optional()
    .describe(
      'What the field is for and how to fill it, in a sentence (a rating says what 1 and 5 mean): shown by its name’s question mark. Always give it on create. On update, an empty string removes it.',
    ),
  long: z
    .boolean()
    .optional()
    .describe('For a text field: a long answer, shown on several lines on an entry’s page.'),
})
type FieldsInput = z.infer<typeof fieldsSchema>

const lower = (s: string) => s.trim().toLowerCase()

function fieldLine(b: Book, f: SceneFieldDef): string {
  const n = fieldUse(b.vault, f.key)
  const bits = [
    f.type,
    f.options ? `choices: ${f.options.join(', ') || 'none yet'}` : '',
    f.kinds?.length ? `kinds: ${f.kinds.join(', ')}` : '',
    `on: ${(f.on?.length ? f.on : ['scene']).join(', ')}`,
    f.card ? 'on cards' : '',
    f.long ? 'long' : '',
    f.help ? `help: ${f.help}` : '',
    f.scope === 'series' ? 'the series' : f.scope === 'book' ? 'this book only' : '',
    f.filledBy ? `filled by Shiro (${f.filledBy})` : '',
    `${n} with a value`,
  ].filter(Boolean)
  return `- ${f.name} [${f.key}] (${bits.join('; ')})`
}

/** In Manual, the call waits for the writer; null: go ahead. */
function askInManual(ctx: ToolCtx, i: FieldsInput, question: string): ToolResult | null {
  return ctx.mode === 'manual' && !approved(ctx, 'fields', i)
    ? needConfirm(ctx, 'fields', i, question)
    : null
}
const asks = (ctx: ToolCtx, i: FieldsInput, question: string): ToolResult | null =>
  approved(ctx, 'fields', i) ? null : needConfirm(ctx, 'fields', i, question)

/**
 * Checks the targets a field shows on, the book's own kinds (`own`, by id) among them; an error,
 * or the list as kept (scenes alone: none).
 */
function targetsOf(on: string[] | undefined, own: string[]): { on?: string[] } | string {
  if (!on) return {}
  const list = [...new Set(on.map(lower).filter(Boolean))]
  const bad = list.find((x) => !TARGETS.includes(x) && !own.includes(x))
  if (bad)
    return `"${bad}" is not a file a field shows on. Use scene, note, a Notebook kind or one of the book’s own${own.length ? ` (${own.join(', ')})` : ''}.`
  if (!list.length) return 'Give at least one file it shows on: scene, note or a Notebook kind.'
  return list.length === 1 && list[0] === 'scene' ? { on: [] } : { on: list }
}

/**
 * Saves every field definition (all files they show on) the way Board › Fields does. In a series,
 * the series' own fields stay in the series: only this book's are written to its project file.
 */
async function save(b: Book, next: SceneFieldDef[], changes: FieldChanges = {}) {
  const v = b.vault
  const changed = await saveFields(v, next, changes)
  if (v.series)
    await v.saveProject({ fields: next.filter((f) => f.scope !== 'series').map(fieldData) })
  return changed
}

export const fields = tool({
  name: 'fields',
  description:
    "The project's own fields (Board › Fields): list them with their type, choices, the files they show on (scenes, notes, Notebook kinds) and how many have a value; create one; update its name, type, choices, help or files; delete one. Values are set with structure set (fields.custom). Changes ask the writer in Manual; deleting a field, or a choice scenes use, always asks, since their values go. When you create a field, always give it `help`: one sentence on what it is for and how to fill it (a rating's scale, when a checkbox is ticked), in the book's language; read a field's help before you set its value. Shiro's own details (status, POV, location, story time) are fixed, their names and help too.",
  schema: fieldsSchema,
  async run(i, ctx) {
    const b = ctx.book
    const v = b.vault
    const all = fieldsOf(v, 'all')
    const own = (await readCustomKinds((b.world ?? v).fs)).map((k) => k.id)
    if (i.action === 'list')
      return ok(
        all.length
          ? all.map((f) => fieldLine(b, f)).join('\n')
          : 'No fields of the project’s own yet.',
        `Listed ${all.length} fields`,
      )
    if (i.action === 'create') {
      const name = i.name?.trim()
      if (!name) return fail('Give the field’s name.')
      if (all.some((f) => lower(f.name) === lower(name)))
        return fail(`There is already a field "${name}".`)
      const type = i.type ?? 'text'
      const on = targetsOf(i.on, own)
      if (typeof on === 'string') return fail(on)
      if (i.choices && !hasOptions(type)) return fail('Only a list or tags field has choices.')
      if (i.long && type !== 'text') return fail('Only a text field can be long.')
      // A new key never takes one a scene already uses for something else.
      const used = new Set<string>(all.map((f) => f.key))
      for (const n of v.documents()) for (const k of Object.keys(n.meta)) used.add(k)
      const choices = [...new Set((i.choices ?? []).map((c) => c.trim()).filter(Boolean))]
      const def: SceneFieldDef = {
        key: fieldKey(name, used),
        name,
        type,
        ...(hasOptions(type) ? { options: choices } : {}),
        ...((i.card ?? type === 'rating') ? { card: true } : {}),
        ...helpOf(i.help),
        ...(i.long ? { long: true } : {}),
        ...((type === 'entry' || type === 'entries') && i.kinds?.length
          ? { kinds: i.kinds.map(lower) }
          : {}),
        ...(on.on?.length ? { on: on.on } : {}),
        ...(v.series ? { scope: 'book' as const } : {}),
      }
      const wait = askInManual(ctx, i, `Add the field ${name} (${type})?`)
      if (wait) return wait
      await save(b, [...all, def])
      const line = `Added the field ${name} [${def.key}].`
      return ok(line, line)
    }
    const ref = lower(i.field ?? '')
    const f = all.find((x) => x.key === ref || lower(x.name) === ref)
    if (!f)
      return fail(
        `No field "${i.field ?? ''}".${all.length ? ` The fields: ${all.map((x) => x.name).join(', ')}.` : ''}`,
      )
    if (f.scope === 'series')
      return fail(`${f.name} belongs to the series. The writer changes it in Board › Fields.`)
    if (i.action === 'delete') {
      const n = fieldUse(v, f.key)
      const wait = asks(
        ctx,
        i,
        n
          ? `Delete the field ${f.name}? ${n} ${n === 1 ? 'file loses its value' : 'files lose their values'}.`
          : `Delete the field ${f.name}?`,
      )
      if (wait) return wait
      const changed = await save(
        b,
        all.filter((x) => x.key !== f.key),
        { removed: [f.key] },
      )
      const line = `Deleted the field ${f.name}${changed ? `; ${changed} ${changed === 1 ? 'file' : 'files'} lost its value` : ''}.`
      return ok(line, `Deleted the field ${f.name}`)
    }
    // update
    const name = i.name?.trim() || f.name
    if (lower(name) !== lower(f.name) && all.some((x) => x !== f && lower(x.name) === lower(name)))
      return fail(`There is already a field "${name}".`)
    const type = i.type ?? f.type
    const on = targetsOf(i.on, own)
    if (typeof on === 'string') return fail(on)
    if (i.long && type !== 'text') return fail('Only a text field can be long.')
    if ((i.choices || i.rename_choices) && !hasOptions(type))
      return fail('Only a list or tags field has choices.')
    const moved: ValueMoves = {}
    let options = hasOptions(type) ? [...(f.options ?? [])] : undefined
    for (const [from, to] of Object.entries(i.rename_choices ?? {})) {
      const k = options?.findIndex((o) => o === from) ?? -1
      if (k < 0) return fail(`${f.name} has no choice "${from}".`)
      const t = to.trim()
      if (!t || options!.some((o, j) => j !== k && lower(o) === lower(t)))
        return fail(t ? `${f.name} already has a choice "${t}".` : 'A choice needs a name.')
      options![k] = t
      moved[from] = t
    }
    if (i.choices) {
      const next = [...new Set(i.choices.map((c) => c.trim()).filter(Boolean))]
      for (const o of options ?? []) if (!next.includes(o)) moved[originalOf(o, moved)] = null
      options = next
    }
    const dropped = Object.entries(moved)
      .filter(([, to]) => to === null)
      .map(([from]) => from)
    const use = optionUse(v, f.key)
    const losing = dropped.reduce((n, o) => n + (use.get(o) ?? 0), 0)
    const typeChanged = type !== f.type
    // A new type converts the values it can, as Fields does; the rest are lost.
    const plan = typeChanged ? retypePlan(v, f, type) : null
    const valued = plan?.lost ?? 0
    if (plan && hasOptions(type) && !i.choices)
      options = [...new Set([...(options ?? []), ...plan.options])]
    const def: SceneFieldDef = {
      ...f,
      name,
      type,
      ...(options ? { options } : {}),
      ...(i.card !== undefined ? { card: i.card } : {}),
      ...(i.long !== undefined ? { long: i.long } : {}),
      ...(i.help !== undefined ? { help: helpOf(i.help).help } : {}),
      ...(i.kinds ? { kinds: i.kinds.map(lower) } : {}),
      ...(on.on ? { on: on.on } : {}),
    }
    if (!hasOptions(type)) delete def.options
    if (type !== 'entry' && type !== 'entries') delete def.kinds
    if (!def.card) delete def.card
    if (!def.help) delete def.help
    if (!def.long || type !== 'text') delete def.long
    if (!def.on?.length) delete def.on
    const what = [
      name !== f.name ? `rename it ${name}` : '',
      typeChanged ? `make it ${type}` : '',
      dropped.length ? `drop ${dropped.join(', ')}` : '',
    ]
      .filter(Boolean)
      .join(', ')
    const question = `Change the field ${f.name}${what ? ` (${what})` : ''}?`
    // Values that go, or that may no longer read as the field's type, are the writer's to agree to.
    const wait =
      losing || valued
        ? asks(
            ctx,
            i,
            `${question} ${losing ? `${losing} ${losing === 1 ? 'file loses its choice' : 'files lose their choice'}.` : `${valued} ${valued === 1 ? 'value cannot be converted and is cleared' : 'values cannot be converted and are cleared'}.`}`,
          )
        : askInManual(ctx, i, question)
    if (wait) return wait
    const changed = await save(
      b,
      all.map((x) => (x.key === f.key ? def : x)),
      {
        ...(Object.keys(moved).length ? { options: { [f.key]: moved } } : {}),
        ...(typeChanged ? { retyped: { [f.key]: f } } : {}),
      },
    )
    const line = `Updated the field ${name}${changed ? `; ${changed} ${changed === 1 ? 'file' : 'files'} changed` : ''}.`
    return ok(line, `Updated the field ${name}`)
  },
})

/** The choice's name before this call renamed it, for the scenes that still have the old one. */
function originalOf(name: string, moved: ValueMoves): string {
  return Object.entries(moved).find(([, to]) => to === name)?.[0] ?? name
}

export const FIELD_TOOLS = [fields] as const
