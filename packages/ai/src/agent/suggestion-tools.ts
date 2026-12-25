import {
  criticSuggestions,
  resolveCriticMarkup,
  resolvedSuggestion,
  type BinderNode,
  type CriticSuggestion,
} from '@shiro/core'
import { z } from 'zod'
import { findScene, isHidden, isLocked, type Book } from './book'
import { changeAt } from './text'
import { addOp, asks, clip, fail, ok, tool } from './toolkit'

/**
 * Suggested changes in the text (CriticMarkup: `{++added++}`, `{--removed--}`, `{~~old~>new~~}`,
 * `{==highlighted==}{>>with a comment<<}`), as a reviewer, Word's tracked changes or a co-author in
 * Suggest leave them. An agent lists them with ids, then accepts or rejects one, a scene's, or the
 * whole book's. Each is a change to the text, so it waits as a proposal in Manual and has Undo.
 */

/** A short id for one suggestion: its scene, its markup and which of the same markup it is. */
function idOf(scene: string, raw: string, nth: number): string {
  let h = 0x811c9dc5
  for (const c of `${scene}\u0000${raw}\u0000${nth}`) {
    h ^= c.codePointAt(0)!
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return `s${h.toString(36).padStart(7, '0').slice(-7)}`
}

interface Found extends CriticSuggestion {
  id: string
  scene: BinderNode
  /** Its place among the scene's suggestions. */
  index: number
}

/** The suggestions of one scene, each with its id. */
function sceneSuggestions(scene: BinderNode, body: string): Found[] {
  const seen = new Map<string, number>()
  return criticSuggestions(body).map((s, index) => {
    const nth = seen.get(s.raw) ?? 0
    seen.set(s.raw, nth + 1)
    return { ...s, id: idOf(scene.id, s.raw, nth), scene, index }
  })
}

/** The scenes an agent may read, in reading order: none the writer hid from Shiro. */
const shown = (b: Book) => b.vault.scenes().filter((s) => !isHidden(b, s.id))

function line(s: Found): string {
  switch (s.kind) {
    case 'add':
      return `adds “${clip(s.text)}”`
    case 'del':
      return `removes “${clip(s.text)}”`
    case 'sub':
      return `replaces “${clip(s.text)}” with “${clip(s.with ?? '')}”`
    case 'highlight':
      return `highlights “${clip(s.text)}”${s.comment ? `, with the comment “${clip(s.comment)}”` : ''}`
    case 'comment':
      return `comment “${clip(s.text)}”`
  }
}

const schema = z.object({
  action: z.enum(['list', 'accept', 'reject']),
  id: z.string().optional().describe('One suggestion, by the id list gives.'),
  scene: z
    .string()
    .optional()
    .describe(
      'A scene (id or title): for list, only its suggestions; for accept and reject, all of them.',
    ),
  all: z
    .boolean()
    .optional()
    .describe('For accept and reject: every suggestion in the book. Asks the writer.'),
})

const suggestions = tool({
  name: 'suggestions',
  description:
    "Suggested changes in the text, as tracked changes: additions, removals, replacements, and highlights or notes with a reviewer's comment (CriticMarkup, as Word's tracked changes and co-authors in Suggest leave them). list them with their ids, for a scene or the whole book. accept or reject one (id), all of a scene's (scene), or all of the book's (all, which asks the writer). Accepting keeps an addition and the new words of a replacement; rejecting keeps the text as it was; either way a highlight keeps its words and a comment goes. Each is a change to the text, a proposal in Manual.",
  schema,
  async run(i, ctx) {
    const b = ctx.book
    const v = b.vault
    const one = i.scene ? findScene(b, i.scene) : undefined
    if (i.scene && (!one || one.kind !== 'scene' || isHidden(b, one.id)))
      return fail(`No scene "${i.scene}". Read the outline for ids.`)
    const scenes = one ? [one] : shown(b)
    const found: Found[] = []
    const bodies = new Map<string, string>()
    for (const n of scenes) {
      // A change reads the text fresh, with what the writer just typed.
      if (i.action !== 'list') await b.hooks?.flush?.(n.id)
      const body = i.action === 'list' ? v.bodyOf(n.id) : (await v.readScene(n.id)).body
      bodies.set(n.id, body)
      found.push(...sceneSuggestions(n, body))
    }
    if (i.action === 'list') {
      const by = new Map<string, Found[]>()
      for (const s of found) by.set(s.scene.id, [...(by.get(s.scene.id) ?? []), s])
      const text = [...by.values()]
        .map(
          (list) =>
            `${list[0]!.scene.title} [${list[0]!.scene.id}]${isLocked(b, list[0]!.scene.id) ? ' (locked)' : ''}:\n${list.map((s) => `  [${s.id}] ${line(s)}`).join('\n')}`,
        )
        .join('\n')
      return ok(
        text ||
          (one ? `${one.title} has no suggested changes.` : 'No suggested changes in the book.'),
        `Listed ${found.length} suggestions`,
      )
    }
    const accept = i.action === 'accept'
    const verb = accept ? 'Accepted' : 'Rejected'
    if (i.id) {
      const s = found.find((x) => x.id === i.id)
      if (!s) return fail(`No suggestion ${i.id}. List them again: ids change as the text does.`)
      if (isLocked(b, s.scene.id)) return fail(`${s.scene.title} is locked.`)
      const body = bodies.get(s.scene.id)!
      const r = await addOp(ctx, {
        kind: 'text',
        scene: s.scene.id,
        title: s.scene.title,
        ...changeAt(body, s.from, s.to, resolvedSuggestion(s, accept)),
        origin: 'review',
      })
      return said(r, `${verb.toLowerCase()} the suggestion that ${line(s)} in ${s.scene.title}`)
    }
    if (!one && !i.all)
      return fail('Give the suggestion (id), the scene, or all for the whole book.')
    if (!found.length) return ok('There is nothing to accept or reject.', 'No suggestions')
    if (!one) {
      const scenesWith = new Set(found.map((s) => s.scene.id)).size
      const wait = asks(
        ctx,
        'suggestions',
        i,
        `${accept ? 'Accept' : 'Reject'} all ${found.length} suggested changes in ${scenesWith} ${scenesWith === 1 ? 'scene' : 'scenes'} of the book?`,
      )
      if (wait) return wait
    }
    let changed = 0
    let n = 0
    const locked: string[] = []
    for (const scene of one ? [one] : scenes) {
      const list = found.filter((s) => s.scene.id === scene.id)
      if (!list.length) continue
      if (isLocked(b, scene.id)) {
        locked.push(scene.title)
        continue
      }
      const body = bodies.get(scene.id)!
      const r = await addOp(ctx, {
        kind: 'text',
        scene: scene.id,
        title: scene.title,
        old: body,
        new: resolveCriticMarkup(body, accept),
        origin: 'review',
        full: true,
      })
      if (r === 'applied' || r === 'waiting') {
        changed++
        n += list.length
      }
    }
    const skipped = locked.length
      ? ` ${locked.join(', ')} ${locked.length === 1 ? 'is' : 'are'} locked and kept as they are.`
      : ''
    const proposed = ctx.mode === 'manual'
    return ok(
      `${proposed ? `Proposed: ${verb.toLowerCase()}` : verb} ${n} suggested changes in ${changed} ${changed === 1 ? 'scene' : 'scenes'}.${skipped}`,
      `${proposed ? 'Proposed: ' : ''}${verb} ${n} suggestions`,
    )
  },
})

function said(r: 'applied' | 'waiting' | 'stale' | 'refused', what: string) {
  if (r === 'waiting') return ok(`Proposed: ${what}.`, `Proposed: ${clip(what)}`)
  if (r === 'applied') {
    const done = what.charAt(0).toUpperCase() + what.slice(1)
    return ok(`${done}.`, clip(done))
  }
  return fail(`Could not do it: the text changed since. List the suggestions again.`)
}

export const SUGGESTION_TOOLS = [suggestions]
