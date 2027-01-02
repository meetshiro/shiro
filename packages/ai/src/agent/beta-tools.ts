import { langOf } from '@shiro/core'
import {
  agreementTemplate,
  authorOf,
  betaSummary,
  readerState,
  readPublish,
  REVIEW_AGREEMENT_MAX,
  REVIEW_QUESTION_MAX,
  REVIEW_READERS_MAX,
  REVIEW_IMAGE_MAX_BYTES,
  reviewableChapters,
  reviewPick,
  reviewChapters,
  reviewImages,
  sha256,
  spotTasks,
  passesOf,
  type BetaSpot,
  type ReviewComment,
  type ReviewLink,
  type ReviewLinkNew,
  type ReviewLinkPatch,
  type ReviewPenName,
  type ReviewReader,
  type ReviewReaderNew,
} from '@shiro/core'
import { z } from 'zod'
import { isHidden } from './book'
import { readAllComments } from './comments'
import { findOne } from './text'
import { addOp, approved, fail, needConfirm, ok, tool } from './toolkit'
import type { ToolCtx } from './tools'

/**
 * Beta reads for agents (docs/reader-delivery, beta rounds): what the writer does in Publish ›
 * Readers, from Shiro's chat and over MCP. Sharing chapters, inviting and releasing reach people
 * outside the project, so they ask the writer first. Summaries count what readers did; Shiro reads
 * them and the writer decides what becomes a task.
 */

/** The writer's Shiro Cloud links for the open book, as the app, the desktop and Cloud give it. */
export interface BetaReads {
  /** This book's links, newest first. */
  links(): Promise<ReviewLink[]>
  create(link: Omit<ReviewLinkNew, 'project'>): Promise<ReviewLink>
  putImage(id: string, hash: string, data: Uint8Array): Promise<void>
  readers(id: string): Promise<ReviewReader[]>
  comments(id: string): Promise<ReviewComment[]>
  invite(id: string, readers: ReviewReaderNew[]): Promise<ReviewReader[]>
  revokeReader(id: string, reader: string): Promise<void>
  release(id: string, upTo: number): Promise<ReviewLink>
  update(id: string, patch: ReviewLinkPatch): Promise<ReviewLink>
}

const STATE_WORD = {
  waiting: 'not opened yet',
  reading: 'reading',
  caughtUp: 'read everything released',
  finished: 'finished',
  stalled: 'stopped',
} as const

const day = (iso: string | null) => (iso ? iso.slice(0, 10) : 'never')
const clip = (s: string, n = 140) => (s.length > n ? `${s.slice(0, n).trimEnd()}…` : s)

function linkLine(l: ReviewLink): string {
  const total = l.chapters.length
  const got =
    l.kind === 'copy'
      ? `${l.downloads} downloads`
      : l.gets === 'parts'
        ? `${l.released} of ${total} chapters released`
        : `${total} chapters`
  return `[${l.id}] ${l.kind}${l.revokedAt ? ' (turned off)' : ''}: ${got}, ${l.readers} readers, ${l.comments} comments, ${l.access === 'comment' ? 'comments on' : 'reading only'}${l.agreement ? ', terms to accept' : ''}${l.open ? '' : ', shared link off'}${l.questions.length ? `, ${l.questions.length} questions` : ''} · ${l.url}`
}

function spotLine(s: BetaSpot, l: ReviewLink, b: ToolCtx['book']): string {
  const where =
    s.kind === 'stopped'
      ? (l.chapters.find((c) => c.id === s.chapter)?.title ?? s.chapter)
      : `${b.vault.node(s.scene ?? '')?.title ?? s.scene} ¶${(s.paragraph ?? 0) + 1}`
  const notes = s.notes.map((n) => `\n    ${n.name}: “${clip(n.text)}”`).join('')
  return `[${s.id}] ${s.kind} · ${where} · ${s.readers.length} (${s.readers.join(', ')})${s.quote ? ` · “${clip(s.quote, 90)}”` : ''}${notes}`
}

const schema = z.object({
  action: z.enum([
    'list',
    'readers',
    'summary',
    'tasks',
    'share',
    'invite',
    'release',
    'update',
    'turn_off_reader',
  ]),
  link: z
    .string()
    .optional()
    .describe('The link id (from list). Left out: the newest beta read or review link.'),
  spots: z
    .array(z.string())
    .optional()
    .describe('For tasks: spot ids from summary. Left out: every spot read by 2 readers or more.'),
  pass: z.string().optional().describe('For tasks: the revision pass (id or name).'),
  due: z.string().optional().describe('For tasks: due day, YYYY-MM-DD.'),
  kind: z.enum(['review', 'beta']).optional().describe('For share: a review or a beta read.'),
  chapters: z
    .array(z.string())
    .optional()
    .describe(
      'For share: chapter ids or titles, in any order; a scene id shares that scene alone. Left out: the whole book.',
    ),
  released: z
    .number()
    .int()
    .min(1)
    .optional()
    .describe('For share: release in parts, starting with this many chapters.'),
  upTo: z.number().int().min(1).optional().describe('For release: readers see chapters 1 to upTo.'),
  access: z.enum(['comment', 'view']).optional(),
  readers: z
    .array(z.object({ name: z.string(), email: z.string().optional() }))
    .optional()
    .describe('For invite: each reader gets a link of their own; with an email, an invitation.'),
  reader: z.string().optional().describe('For turn_off_reader: the reader id.'),
  agreement: z
    .union([z.string(), z.null()])
    .optional()
    .describe(
      'For share and update: terms readers accept before reading (an NDA). "template" uses Shiro’s plain-words agreement; null takes the terms off.',
    ),
  questions: z
    .array(z.object({ chapter: z.string(), text: z.string() }))
    .optional()
    .describe('For share and update: one question per chapter, shown under its last paragraph.'),
  open: z
    .boolean()
    .optional()
    .describe('For update: whether the shared link opens without a reader’s own link.'),
})
type Input = z.infer<typeof schema>

/** The link asked, or the newest beta read or review link still on. */
async function linkOf(api: BetaReads, ref?: string) {
  const all = await api.links()
  if (ref) return all.find((l) => l.id === ref) ?? null
  return all.find((l) => !l.revokedAt && l.kind !== 'copy') ?? all.find((l) => !l.revokedAt) ?? null
}

function terms(ctx: ToolCtx, v: string | null | undefined): string | null | undefined {
  if (v === undefined || v === null) return v
  if (v.trim().toLowerCase() !== 'template') return v.trim().slice(0, REVIEW_AGREEMENT_MAX)
  const p = ctx.book.vault.project
  const lang = langOf(p.language)
  return agreementTemplate(lang, p.title, authorOf(readPublish(p), lang).name)
}

async function share(i: Input, ctx: ToolCtx, api: BetaReads) {
  const b = ctx.book
  const v = b.vault
  const all = reviewableChapters(v)
  // Chapters by id or title; a scene's id shares that scene on its own.
  const wanted = i.chapters?.length
    ? reviewPick(v, [
        ...all
          .filter((c) =>
            i.chapters!.some((r) => r === c.id || r.trim().toLowerCase() === c.title.toLowerCase()),
          )
          .map((c) => c.id),
        ...i.chapters,
      ])
    : all
  if (!wanted.length) return fail('No such chapters. Read the outline for ids.')
  const scenesOf = (id: string) => {
    const n = v.node(id)
    return n?.kind === 'scene' ? [n.id] : (n?.children ?? []).map((c) => c.id)
  }
  // Text hidden from Shiro never leaves through Shiro.
  if (wanted.some((c) => isHidden(b, c.id) || scenesOf(c.id).some((s) => isHidden(b, s))))
    return fail(
      'Some of these chapters hold scenes hidden from Shiro. Share them from Publish › Readers.',
    )
  const kind = i.kind ?? 'beta'
  const question = `Share ${wanted.length} chapters of “${v.project.title}” as a ${kind === 'beta' ? 'beta read' : 'review link'} on Shiro Cloud? Anyone with the link can read them.`
  if (!approved(ctx, 'beta_reads', i)) return needConfirm(ctx, 'beta_reads', i, question)
  const lang = langOf(v.project.language)
  const a = authorOf(readPublish(v.project), lang)
  let photo: { hash: string; data: Uint8Array } | null = null
  if (a.photo)
    try {
      const data = await v.fs.readBytes(a.photo.path)
      if (data.length <= REVIEW_IMAGE_MAX_BYTES) photo = { hash: await sha256(data), data }
    } catch {
      photo = null
    }
  const penName: ReviewPenName | undefined =
    a.name && a.penName
      ? {
          id: a.penName,
          name: a.name,
          ...(a.bio ? { bio: a.bio } : {}),
          ...(a.newsletter ? { newsletter: a.newsletter } : {}),
          links: a.links,
          ...(photo ? { photo: photo.hash } : {}),
        }
      : undefined
  const { chapters, images } = await reviewImages(
    await reviewChapters(
      v,
      wanted.map((c) => c.id),
    ),
    v.fs,
  )
  const asked = (i.questions ?? [])
    .map((q) => ({
      chapter:
        wanted.find((c) => c.id === q.chapter || c.title.toLowerCase() === q.chapter.toLowerCase())
          ?.id ?? '',
      text: q.text.trim().slice(0, REVIEW_QUESTION_MAX),
    }))
    .filter((q) => q.chapter && q.text)
  const agreement = terms(ctx, i.agreement)
  const link = await api.create({
    kind,
    gets: i.released ? 'parts' : 'whole',
    ...(i.released ? { released: Math.min(i.released, chapters.length) } : {}),
    ...(asked.length ? { questions: asked } : {}),
    ...(agreement ? { agreement } : {}),
    title: v.project.title,
    ...(penName ? { penName } : {}),
    about: !!penName,
    language: lang,
    access: i.access ?? 'comment',
    expiresAt: null,
    chapters,
  })
  for (const [hash, data] of images) await api.putImage(link.id, hash, data)
  if (photo && penName) await api.putImage(link.id, photo.hash, photo.data)
  return ok(`Shared: ${linkLine(link)}`, `Shared ${wanted.length} chapters with readers`)
}

const betaReads = tool({
  name: 'beta_reads',
  description:
    "The book's beta reads and review links on Shiro Cloud (Publish › Readers). list them; readers: how far each reader got, when they last read, whether they stopped, and their signature on the terms; summary: across readers, where they stop and the passages several readers found unclear, slow, loved, or flagged (typo, character, plot, continuity), with their notes; tasks: make spots from summary revision tasks on the Worklist, once each. share chapters as a new beta read or review link (with optional terms to accept first and questions), invite readers, release chapters, update the terms, questions or shared link, or turn a reader's link off. Read summary before you advise the writer on a round; quote readers, never invent what they felt.",
  schema,
  async run(i, ctx) {
    const api = ctx.betaReads
    if (!api) return fail('Beta reads need Shiro Cloud.')
    const b = ctx.book
    if (i.action === 'list') {
      const all = await api.links()
      return ok(
        all.map(linkLine).join('\n') || 'No links yet. Share chapters with action share.',
        `Listed ${all.length} reader links`,
      )
    }
    if (i.action === 'share') return share(i, ctx, api)

    const l = await linkOf(api, i.link)
    if (!l) return fail(i.link ? `No link ${i.link}. List them for ids.` : 'No links yet.')
    const title = (n: number) => l.chapters[n]?.title ?? `chapter ${n + 1}`

    if (i.action === 'readers') {
      const rs = await api.readers(l.id)
      const lines = rs.map((r) => {
        if (r.revokedAt) return `[${r.id}] ${r.name}: link turned off`
        const s = readerState(r, l)
        const at = r.furthest >= 0 ? `, up to ${title(r.furthest)}` : ''
        const signed = l.agreement
          ? r.agreed
            ? `, signed “${r.agreed.name}” on ${day(r.agreed.at)}${r.agreed.current ? '' : ' (earlier terms)'}`
            : ', has not accepted the terms'
          : ''
        return `[${r.id}] ${r.name}${r.via === 'link' ? ' (joined through the shared link)' : ''}: ${STATE_WORD[s]}${at}, last read ${day(r.seenAt)}, ${r.comments} comments${signed}`
      })
      return ok(lines.join('\n') || 'No readers yet.', `Read ${rs.length} readers' progress`)
    }

    if (i.action === 'summary' || i.action === 'tasks') {
      const [rs, cs] = await Promise.all([api.readers(l.id), api.comments(l.id)])
      // Notes on scenes hidden from Shiro stay out, like the scenes.
      const shown = cs.filter((c) => !isHidden(b, c.scene))
      const sum = betaSummary(l, rs, shown)
      if (i.action === 'summary') {
        const drop = sum.chapters
          .map(
            (c, n) =>
              `  ${n + 1}. ${c.title}: reached by ${c.reached}${c.stopped ? `, ${c.stopped} stopped here` : ''}, ${c.notes} notes${
                Object.entries(c.signals).length
                  ? ` (${Object.entries(c.signals)
                      .map(([k, v]) => `${k} ${v}`)
                      .join(', ')})`
                  : ''
              }`,
          )
          .join('\n')
        const spots = sum.spots.slice(0, 40).map((s) => spotLine(s, l, b))
        return ok(
          [
            `${linkLine(l)}`,
            `Readers: ${sum.readers} with their own link, ${sum.opened} opened, ${sum.finished} finished, ${sum.caughtUp} caught up, ${sum.stalled} stopped (no reading for 10 days).`,
            `Chapters:\n${drop}`,
            spots.length
              ? `Spots, most readers first:\n${spots.join('\n')}`
              : 'No flagged passages yet.',
          ].join('\n\n'),
          `Summarized the round: ${sum.spots.length} spots`,
        )
      }
      const picked = i.spots?.length
        ? sum.spots.filter((s) => i.spots!.includes(s.id))
        : sum.spots.filter((s) => s.readers.length >= 2 && s.kind !== 'loved')
      if (!picked.length) return fail('No spots to make tasks of. Read summary for spot ids.')
      if (i.due && !/^\d{4}-\d{2}-\d{2}$/.test(i.due))
        return fail('Give the due day as YYYY-MM-DD.')
      const pass = i.pass
        ? (passesOf(b.vault.project).find(
            (p) => p.id === i.pass || p.name.toLowerCase() === i.pass!.toLowerCase(),
          ) ?? null)
        : null
      if (i.pass && !pass) return fail(`No pass "${i.pass}". List them with the passes tool.`)
      const rows = spotTasks(b.vault, picked, await readAllComments(b), {
        ...(pass ? { pass: pass.id } : {}),
        ...(i.due ? { due: i.due } : {}),
      })
      let made = 0
      for (const r of rows) {
        // A quote that no longer reads the same in the scene: the task goes on the whole scene.
        const hit = r.quote ? findOne(b.vault.bodyOf(r.doc), r.quote) : null
        const quote = hit?.ok ? b.vault.bodyOf(r.doc).slice(hit.match.from, hit.match.to) : ''
        const res = await addOp(ctx, {
          kind: 'comment',
          action: 'add',
          scene: r.doc,
          title: b.vault.node(r.doc)?.title ?? '',
          quote,
          text: r.text,
          task: r.task,
        })
        if (res !== 'refused' && res !== 'stale') made++
      }
      const skipped = picked.length - rows.length
      return ok(
        `${ctx.mode === 'manual' ? 'Proposed' : 'Made'} ${made} task${made === 1 ? '' : 's'}${skipped ? `; ${skipped} of the spots were already tasks or their scene is gone` : ''}.`,
        `Made ${made} tasks from readers`,
      )
    }

    if (l.revokedAt) return fail('This link was turned off.')

    if (i.action === 'invite') {
      const list = (i.readers ?? []).filter((r) => r.name.trim()).slice(0, REVIEW_READERS_MAX)
      if (!list.length)
        return fail('Give the readers: a name each, and an email to send them their link.')
      const mailed = list.filter((r) => r.email).length
      if (!approved(ctx, 'beta_reads', i))
        return needConfirm(
          ctx,
          'beta_reads',
          i,
          `Give ${list.length} readers a link of their own${mailed ? ` and email ${mailed} of them an invitation` : ''}?`,
        )
      const made = await api.invite(l.id, list)
      return ok(made.map((r) => `${r.name}: ${r.url}`).join('\n'), `Invited ${made.length} readers`)
    }

    if (i.action === 'release') {
      if (l.gets !== 'parts') return fail('This link sends every chapter at once.')
      if (!i.upTo) return fail('Say up to which chapter (upTo).')
      if (!approved(ctx, 'beta_reads', i))
        return needConfirm(
          ctx,
          'beta_reads',
          i,
          `Release chapters ${l.released + 1} to ${Math.min(i.upTo, l.chapters.length)}? Invited readers are emailed.`,
        )
      const next = await api.release(l.id, i.upTo)
      return ok(linkLine(next), `Released up to ${title(next.released - 1)}`)
    }

    if (i.action === 'turn_off_reader') {
      if (!i.reader) return fail('Which reader? Their id is in readers.')
      if (!approved(ctx, 'beta_reads', i))
        return needConfirm(
          ctx,
          'beta_reads',
          i,
          'Turn off this reader’s link? They can no longer read.',
        )
      await api.revokeReader(l.id, i.reader)
      return ok('Turned the reader’s link off.', 'Turned a reader off')
    }

    // update
    const patch: ReviewLinkPatch = {
      ...(i.open !== undefined ? { open: i.open } : {}),
      ...(i.agreement !== undefined ? { agreement: terms(ctx, i.agreement) ?? null } : {}),
      ...(i.questions
        ? {
            questions: i.questions
              .map((q) => ({
                chapter:
                  l.chapters.find(
                    (c) => c.id === q.chapter || c.title.toLowerCase() === q.chapter.toLowerCase(),
                  )?.id ?? '',
                text: q.text.trim().slice(0, REVIEW_QUESTION_MAX),
              }))
              .filter((q) => q.chapter && q.text),
          }
        : {}),
    }
    if (!Object.keys(patch).length)
      return fail('Nothing to change: give open, agreement or questions.')
    const next = await api.update(l.id, patch)
    return ok(linkLine(next), 'Updated a reader link')
  },
})

export const BETA_TOOLS = [betaReads] as const
