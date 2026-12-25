import { LABEL_COLORS, saveLabels, valueUse, vaultLabels, type LabelColor } from '@shiro/core'
import { z } from 'zod'
import { findScene, isHidden, isLocked } from './book'
import { addOp, approved, fail, needConfirm, ok, tool } from './toolkit'

/**
 * The project's labels for agents: one coloured label per scene (Scrivener's labels), from a list
 * the project keeps in menu order. Shiro reads the list with the scenes that use each, adds labels
 * and changes their name or colour (scenes follow a new name), deletes one when the writer says
 * yes, and labels several scenes in one go. Labelling scenes is a change to their details, so it
 * waits for the writer in Manual as `structure set` does.
 */

const colour = z.enum(LABEL_COLORS as unknown as [LabelColor, ...LabelColor[]])

const schema = z.object({
  action: z.enum(['list', 'create', 'update', 'delete', 'assign']),
  name: z
    .string()
    .optional()
    .describe(
      'The label: for create, the new one; for update and delete, the one to change; for assign, the label to give, or "" to take it off.',
    ),
  names: z.array(z.string()).optional().describe('For create: several new labels at once.'),
  color: colour.optional().describe('For create and update: its colour. New ones take the next.'),
  rename: z.string().optional().describe('For update: its new name; its scenes follow.'),
  move_to: z
    .string()
    .optional()
    .describe('For delete: a label its scenes take instead; without it they are left unlabelled.'),
  scenes: z.array(z.string()).optional().describe('For assign: scene ids or titles.'),
})

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

const labels = tool({
  name: 'labels',
  description:
    'The project\'s labels: each scene has at most one, shown as its colour on cards and in the outline (often a plotline, a point of view, a timeline or a kind of scene). list: the labels with their colours and the scenes using each. create: add labels (name, or names), each with a colour. update: rename a label (its scenes follow) or change its colour. delete: remove one; its scenes lose it or take move_to; asks the writer. assign: give one label to several scenes at once, or take it off with name "". Prefer the project\'s labels to new ones; create a label when the writer asks, or when no label fits a plan the writer agreed to.',
  schema,
  async run(i, ctx) {
    const b = ctx.book
    const v = b.vault
    const defs = vaultLabels(v)
    const find = (name: string) => defs.find((d) => same(d.name, name))

    if (i.action === 'list') {
      if (!defs.length)
        return ok(
          'This project has no labels yet. The writer can add them on the Board; you can with create.',
          'Read the labels',
        )
      const scenes = v.scenes().filter((s) => !isHidden(b, s.id))
      const lines = defs.map((d) => {
        const using = scenes.filter((s) => s.meta.label === d.name).map((s) => s.title)
        return `${d.name} (${d.color}): ${using.length ? using.join(', ') : 'no scene yet'}`
      })
      const none = scenes.filter((s) => typeof s.meta.label !== 'string' || !s.meta.label).length
      if (none) lines.push(`Without a label: ${none} of ${scenes.length}.`)
      return ok(lines.join('\n'), 'Read the labels')
    }

    if (i.action === 'create') {
      const wanted = [...(i.names ?? []), ...(i.name ? [i.name] : [])]
        .map((x) => x.trim())
        .filter((x, k, all) => x && all.findIndex((y) => same(x, y)) === k)
      if (!wanted.length) return fail('Give the name of the label, or names.')
      const fresh = wanted.filter((x) => !find(x))
      if (!fresh.length) return ok(`Already there: ${wanted.join(', ')}.`, 'Nothing to add')
      const next = [
        ...defs,
        ...fresh.map((name, k) => ({
          name,
          color:
            i.color && fresh.length === 1
              ? i.color
              : LABEL_COLORS[(defs.length + k) % LABEL_COLORS.length]!,
        })),
      ]
      await saveLabels(v, next)
      const added = next.slice(defs.length)
      return ok(
        `Added ${added.map((d) => `${d.name} (${d.color})`).join(', ')}.`,
        `Added the label${added.length === 1 ? '' : 's'} ${added.map((d) => d.name).join(', ')}`,
      )
    }

    if (i.action === 'update') {
      const d = i.name ? find(i.name) : undefined
      if (!d) return fail(`No label "${i.name ?? ''}". The labels: ${names(defs)}.`)
      const to = i.rename?.trim()
      if (!to && !i.color) return fail('Give the new name (rename) or the colour.')
      if (to && !same(to, d.name) && find(to))
        return fail(
          `There is a label "${find(to)!.name}" already. Delete one with move_to instead.`,
        )
      const now = { name: to || d.name, color: i.color ?? d.color }
      const n = await saveLabels(
        v,
        defs.map((x) => (x === d ? now : x)),
        to && to !== d.name ? { [d.name]: to } : {},
      )
      const what = [
        to && to !== d.name ? `renamed it ${to}` : '',
        i.color && i.color !== d.color ? `made it ${i.color}` : '',
      ].filter(Boolean)
      if (!what.length) return ok(`${d.name} is already like that.`, 'Nothing to change')
      return ok(
        `${d.name}: ${what.join(' and ')}${n ? `; ${n} scene${n === 1 ? '' : 's'} followed` : ''}.`,
        `Changed the label ${d.name}`,
      )
    }

    if (i.action === 'delete') {
      const d = i.name ? find(i.name) : undefined
      if (!d) return fail(`No label "${i.name ?? ''}". The labels: ${names(defs)}.`)
      const into = i.move_to ? find(i.move_to) : undefined
      if (i.move_to && !into) return fail(`No label "${i.move_to}" to move its scenes to.`)
      if (into === d) return fail('Move its scenes to another label.')
      const used = valueUse(v, 'label').get(d.name) ?? 0
      if (!approved(ctx, 'labels', i))
        return needConfirm(
          ctx,
          'labels',
          i,
          used
            ? into
              ? `Delete the label ${d.name}? Its ${used} scene${used === 1 ? '' : 's'} take ${into.name}.`
              : `Delete the label ${d.name}? Its ${used} scene${used === 1 ? '' : 's'} lose it.`
            : `Delete the label ${d.name}?`,
        )
      await saveLabels(
        v,
        defs.filter((x) => x !== d),
        { [d.name]: into?.name ?? null },
      )
      return ok(`Deleted the label ${d.name}.`, `Deleted the label ${d.name}`)
    }

    // assign
    if (i.name === undefined) return fail('Give the label to assign, or "" to take it off.')
    if (!i.scenes?.length) return fail('Give the scenes.')
    const want = i.name.trim()
    // An existing label keeps its spelling; a new one joins the project's list when applied.
    const label = want ? (find(want)?.name ?? want) : null
    const done: string[] = []
    const skipped: string[] = []
    for (const ref of i.scenes) {
      const n = findScene(b, ref)
      if (!n || isHidden(b, n.id)) {
        skipped.push(`"${ref}" (no such scene)`)
        continue
      }
      if (isLocked(b, n.id)) {
        skipped.push(`${n.title} (locked)`)
        continue
      }
      const before = typeof n.meta.label === 'string' ? n.meta.label : null
      if (before === label) continue
      await addOp(ctx, {
        kind: 'meta',
        scene: n.id,
        title: n.title,
        before: { label: before },
        after: { label },
      })
      done.push(n.title)
    }
    const fresh = label && !find(label) ? ` ${label} joins the project's labels.` : ''
    const head = done.length
      ? label
        ? `Labelled ${done.join(', ')} ${label}.${fresh}`
        : `Took the label off ${done.join(', ')}.`
      : 'Every scene already had it.'
    return ok(
      `${head}${skipped.length ? ` Skipped: ${skipped.join(', ')}.` : ''}`,
      done.length
        ? label
          ? `Labelled ${done.length} scene${done.length === 1 ? '' : 's'} ${label}`
          : `Took the label off ${done.length} scene${done.length === 1 ? '' : 's'}`
        : 'Nothing to change',
    )
  },
})

const names = (defs: { name: string }[]) => defs.map((d) => d.name).join(', ') || 'none yet'

export const LABEL_TOOLS = [labels] as const
