import { stashAdd, stashRemove, type StashItem } from '@shiro/core'
import { z } from 'zod'
import { findScene, isHidden, isLocked, readFor } from './book'
import { changeAt, findOne } from './text'
import { addOp, askInManual, asks, clip, fail, ok, tool } from './toolkit'

/**
 * The stash (docs/stash): passages cut from the text and kept beside the manuscript for later, in
 * `.shiro/stash.json`. An agent lists them, keeps a passage there (cutting it from its scene if
 * asked), and takes one out. A passage cut from a scene the writer hid from Shiro is not shown.
 */
const schema = z.object({
  action: z.enum(['list', 'add', 'remove']),
  id: z.string().optional().describe('For remove: the stashed passage, by id.'),
  text: z.string().optional().describe('For add: the passage to keep, in Markdown.'),
  scene: z
    .string()
    .optional()
    .describe(
      'For add: the scene (id or title) the passage comes from; with quote, taken from it.',
    ),
  quote: z
    .string()
    .optional()
    .describe('For add: an exact quote of the scene to keep, instead of text.'),
  cut: z
    .boolean()
    .optional()
    .describe('For add with quote: also take the passage out of the scene (a change with Undo).'),
  query: z.string().optional().describe('For list: only passages with these words.'),
})

/** A stashed passage an agent may see: none from a scene the writer hid from Shiro. */
function visible(b: Parameters<typeof isHidden>[0], x: StashItem): boolean {
  return !x.from || !isHidden(b, x.from)
}

const stash = tool({
  name: 'stash',
  description:
    'The stash: passages the writer cut from the text and keeps beside the manuscript for later. list them (with query to narrow), add a passage (your own text, or an exact quote of a scene, with cut to also take it out of the scene), or remove one for good. Putting a passage back in the text is edit; it stays in the stash until removed. add asks in Manual; remove always asks.',
  schema,
  async run(i, ctx) {
    const b = ctx.book
    const v = b.vault
    const list = await v.readStash()
    if (i.action === 'list') {
      const q = i.query?.trim().toLowerCase()
      const shown = list.filter((x) => visible(b, x) && (!q || x.text.toLowerCase().includes(q)))
      return ok(
        shown
          .map(
            (x) =>
              `[${x.id}] ${x.at.slice(0, 10)}${x.title ? `, from ${x.title}` : ''}: ${x.text.length > 400 ? `${x.text.slice(0, 400)}…` : x.text}`,
          )
          .join('\n') || (q ? 'Nothing in the stash with those words.' : 'The stash is empty.'),
        `Listed ${shown.length} stashed passages`,
      )
    }
    if (i.action === 'remove') {
      const x = list.find((y) => y.id === i.id && visible(b, y))
      if (!x) return fail(`No stashed passage ${i.id ?? ''}. List them for ids.`)
      const wait = asks(ctx, 'stash', i, `Remove “${clip(x.text)}” from the stash for good?`)
      if (wait) return wait
      await v.saveStash(stashRemove(list, x.id))
      return ok(`Removed “${clip(x.text)}” from the stash.`, 'Removed a stashed passage')
    }
    // add
    const n = i.scene ? findScene(b, i.scene) : undefined
    if (i.scene && (!n || isHidden(b, n.id))) return fail(`No scene "${i.scene}".`)
    let text = i.text ?? ''
    let quoted: { from: number; to: number; body: string } | null = null
    if (i.quote?.trim()) {
      if (!n) return fail('Give the scene the quote is from.')
      await b.hooks?.flush?.(n.id)
      const body = await readFor(b, n.id)
      const hit = findOne(body, i.quote)
      if (!hit.ok) return fail(hit.error)
      text = body.slice(hit.match.from, hit.match.to)
      quoted = { ...hit.match, body }
    }
    if (!text.trim()) return fail('Give the text to keep, or a quote of a scene.')
    if (i.cut && !quoted) return fail('cut takes a quote of the scene.')
    if (i.cut && n && isLocked(b, n.id)) return fail(`${n.title} is locked.`)
    const wait = askInManual(
      ctx,
      'stash',
      i,
      `Keep “${clip(text)}” in the stash${i.cut && n ? `, cut from ${n.title}` : ''}?`,
    )
    if (wait) return wait
    const next = stashAdd(list, {
      text,
      ...(n ? { from: n.id, title: n.title } : {}),
    })
    await v.saveStash(next)
    const made = next[0]!
    if (i.cut && n && quoted) {
      // The passage leaves the scene with the space that separated it.
      const r = await addOp(ctx, {
        kind: 'text',
        scene: n.id,
        title: n.title,
        ...changeAt(quoted.body, quoted.from, quoted.to, ''),
        origin: 'assisted',
      })
      if (r !== 'applied' && r !== 'waiting')
        return ok(
          `Kept it in the stash [${made.id}], but could not cut it from ${n.title}: the text changed.`,
          'Stashed a passage',
        )
    }
    return ok(
      `Kept “${clip(text)}” in the stash [${made.id}]${i.cut && n ? ` and cut it from ${n.title}` : ''}.`,
      i.cut && n ? `Stashed a passage from ${n.title}` : 'Stashed a passage',
    )
  },
})

export const STASH_TOOLS = [stash]
