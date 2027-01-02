import type { Block, Run } from './compile/ast'
import { imageInfo } from './compile/images'
import { parseBody } from './compile/markdown'
import { sha256 } from './sync/doc'
import type { VaultFs } from './vault/fs'
import type { BinderNode, Vault } from './vault/vault'

/**
 * Share for review (spec 6.23) and comments anchored to text (spec section 7, Review). A review
 * link holds a copy of the chosen chapters as plain paragraphs; a reviewer's comment names its
 * scene, its paragraph and the passage, so it lands on the exact words in the writer's text.
 * Comments live in `.shiro/comments.json`, beside the writer's own.
 */

export interface ReviewRun {
  text: string
  em?: boolean
  strong?: boolean
}

export type ReviewBlock =
  | { t: 'p'; runs: ReviewRun[] }
  | { t: 'break' }
  /**
   * An image between paragraphs. `src` is its path in the project until `reviewImages` reads it;
   * on Cloud, the SHA-256 of the file the link holds. Images are not paragraphs: comments are not
   * anchored to them, and paragraph numbers skip them.
   */
  | { t: 'image'; src: string; alt: string; caption?: ReviewRun[]; width?: number }

export interface ReviewScene {
  id: string
  title: string
  blocks: ReviewBlock[]
}

export interface ReviewChapter {
  id: string
  title: string
  scenes: ReviewScene[]
}

/** Reactions a reviewer can leave on a paragraph, as words: Shiro shows no emoji. */
export const REVIEW_REACTIONS = ['love', 'funny', 'moving', 'confusing', 'slow'] as const
export type ReviewReaction = (typeof REVIEW_REACTIONS)[number]
/**
 * What a written note is about, picked by the reader when they like: feedback the writer can sort
 * and count across readers, beside the reactions that say how a passage felt.
 */
export const REVIEW_TOPICS = [
  'typo',
  'unclear',
  'pacing',
  'character',
  'plot',
  'continuity',
] as const
export type ReviewTopic = (typeof REVIEW_TOPICS)[number]

/** A paragraph's text, as the reviewer saw it and as a comment quotes it. */
export const runsText = (runs: ReviewRun[]) => runs.map((r) => r.text).join('')

function toRuns(runs: Run[]): ReviewRun[] {
  const out: ReviewRun[] = []
  for (const r of runs) {
    if (r.br) {
      out.push({ text: ' ' })
      continue
    }
    if (!r.text) continue
    const run: ReviewRun = { text: r.text }
    if (r.em) run.em = true
    if (r.strong) run.strong = true
    out.push(run)
  }
  return out
}

/**
 * Flattens a scene's blocks to paragraphs: quotes, callouts, verse, letters, messages, table rows
 * and list items read as paragraphs too.
 */
function flatten(blocks: Block[], out: ReviewBlock[]) {
  for (const b of blocks) {
    if (b.t === 'p' || b.t === 'center') out.push({ t: 'p', runs: toRuns(b.runs) })
    else if (b.t === 'h')
      out.push({ t: 'p', runs: toRuns(b.runs).map((r) => ({ ...r, strong: true })) })
    else if (b.t === 'break') out.push({ t: 'break' })
    else if (b.t === 'quote') {
      flatten(b.blocks, out)
      if (b.by) out.push({ t: 'p', runs: [{ text: '— ' }, ...toRuns(b.by)] })
    } else if (b.t === 'callout') {
      if (b.title) out.push({ t: 'p', runs: toRuns(b.title).map((r) => ({ ...r, strong: true })) })
      flatten(b.blocks, out)
    } else if (b.t === 'verse' || b.t === 'letter') flatten(b.blocks, out)
    else if (b.t === 'texts')
      for (const m of b.messages)
        out.push({
          t: 'p',
          runs: [
            ...(m.from && m.head ? [{ text: `${m.from}: `, strong: true }] : []),
            ...toRuns(m.runs),
          ],
        })
    else if (b.t === 'screen') {
      for (const f of b.fields) if (f.runs.length) out.push({ t: 'p', runs: toRuns(f.runs) })
    } else if (b.t === 'table')
      for (const row of [b.head, ...b.rows].filter((r) => r.length))
        out.push({
          t: 'p',
          runs: row.flatMap((c, i) => [...(i ? [{ text: ' | ' }] : []), ...toRuns(c)]),
        })
    else if (b.t === 'list') for (const item of b.items) flatten(item, out)
    else if (b.t === 'image')
      out.push({
        t: 'image',
        src: b.src,
        alt: b.alt,
        ...(b.caption.length ? { caption: toRuns(b.caption) } : {}),
        ...(b.width && !b.page && !b.spread ? { width: b.width } : {}),
      })
  }
  return out
}

/** A scene's text as review paragraphs. Private notes and CriticMarkup comments stay out. */
export function reviewBlocks(body: string): ReviewBlock[] {
  return flatten(parseBody(body, { noteCount: 0, notes: [] }), []).filter(
    (b) => b.t !== 'p' || runsText(b.runs).trim(),
  )
}

/** What a writer can share: each folder that holds scenes, and scenes at the top level alone. */
export function reviewableChapters(v: Vault): BinderNode[] {
  const out: BinderNode[] = []
  const walk = (ns: BinderNode[], depth: number) => {
    for (const n of ns) {
      if (n.kind === 'scene' && depth === 0) out.push(n)
      if (n.kind !== 'folder') continue
      if (n.children.some((c) => c.kind === 'scene')) out.push(n)
      if (depth < 1) walk(n.children, depth + 1)
    }
  }
  walk(v.manuscript.children, 0)
  return out
}

/**
 * What a link with these ids holds, in book order: the chapters named, then each scene named on its
 * own (Share this scene), which reads as a chapter of one scene under the scene's title.
 */
export function reviewPick(v: Vault, ids: string[]): BinderNode[] {
  const chapters = reviewableChapters(v)
  const picked = chapters.filter((n) => ids.includes(n.id))
  const have = new Set(chapters.map((n) => n.id))
  const scenes = ids
    .filter((id) => !have.has(id))
    .map((id) => v.node(id))
    .filter((n): n is BinderNode => n?.kind === 'scene')
  return [...picked, ...scenes]
}

/** The chosen chapters (or scenes alone) as they read now, for a review link. */
export async function reviewChapters(v: Vault, ids: string[]): Promise<ReviewChapter[]> {
  const out: ReviewChapter[] = []
  for (const c of reviewPick(v, ids)) {
    const scenes = c.kind === 'scene' ? [c] : c.children.filter((n) => n.kind === 'scene')
    const chapter: ReviewChapter = { id: c.id, title: c.title, scenes: [] }
    for (const s of scenes) {
      const doc = await v.readScene(s.id)
      chapter.scenes.push({ id: s.id, title: s.title, blocks: reviewBlocks(doc.body) })
    }
    out.push(chapter)
  }
  return out
}

/** The most a review link's image may weigh, once made ready for the web. */
export const REVIEW_IMAGE_MAX_BYTES = 10_000_000

/**
 * The images of a review's chapters, read from the project: each image block's path becomes the
 * file's SHA-256, and the files come back by hash, for upload once the link exists. `shrink`
 * makes a file lighter for reading on screen. Images on the web, missing or too heavy are left out.
 */
export async function reviewImages(
  chapters: ReviewChapter[],
  fs: VaultFs,
  shrink: (data: Uint8Array) => Promise<Uint8Array> = async (d) => d,
): Promise<{ chapters: ReviewChapter[]; images: Map<string, Uint8Array> }> {
  const images = new Map<string, Uint8Array>()
  const byPath = new Map<string, string | null>()
  const hashOf = async (path: string): Promise<string | null> => {
    if (byPath.has(path)) return byPath.get(path)!
    let hash: string | null = null
    if (!/^[a-z]+:/i.test(path))
      try {
        const data = await shrink(await fs.readBytes(path))
        if (imageInfo(data) && data.length <= REVIEW_IMAGE_MAX_BYTES) {
          hash = await sha256(data)
          images.set(hash, data)
        }
      } catch {
        hash = null
      }
    byPath.set(path, hash)
    return hash
  }
  const out: ReviewChapter[] = []
  for (const c of chapters) {
    const scenes = []
    for (const s of c.scenes) {
      const blocks: ReviewBlock[] = []
      for (const b of s.blocks) {
        if (b.t !== 'image') blocks.push(b)
        else {
          const hash = await hashOf(b.src)
          if (hash) blocks.push({ ...b, src: hash })
        }
      }
      scenes.push({ ...s, blocks })
    }
    out.push({ ...c, scenes })
  }
  return { chapters: out, images }
}

// ---------------------------------------------------------------- comments

export const COMMENTS_FILE = '.shiro/comments.json'
/**
 * Shiro's comments that only the writer who asked can see (AI spec section 5.3). In a cloud
 * project this path is kept in the writer's private document, never in the shared one.
 */
export const PRIVATE_COMMENTS_FILE = '.shiro/private/comments.json'

export interface CommentReply {
  author: string
  text: string
  at: string
  /** Shiro's answer in a thread, with one line of what it did. */
  shiro?: { receipts: string[]; model: string }
  /**
   * Sent to Shiro while it was answering in the thread, and not read by it yet: it shows under
   * Shiro's answer, and Shiro reads it at its next step or answers it next. Still set once nothing
   * runs (the app closed meanwhile), it says Shiro did not get to it.
   */
  waiting?: true
}

export interface Comment {
  id: string
  /** The scene (or note) it belongs to. */
  doc: string
  /** The passage it is anchored to, quoted exactly; empty for the whole scene. */
  quote: string
  /**
   * Where the quote started in the scene's text when the comment was made: the editor finds the
   * quote again nearest there, so a repeated phrase keeps its comment on the right occurrence.
   */
  pos?: number
  text: string
  author: string
  /** `shiro`: written by an Analyze action, for the writer named in `shiro.askedBy`. */
  source: 'writer' | 'review' | 'shiro'
  shiro?: {
    /** The action that wrote it (`com.meetshiro.core/review`). */
    action: string
    model: string
    askedBy: string
    /** A kind the action gave it: pacing, clarity, continuity, a guard. */
    kind?: string
    /** The manuscript report run it came from (reports.ts). */
    run?: string
    /** The reader persona whose note it is, in a manuscript report. */
    reader?: string
  }
  /** Shiro's comment, shared with the team; until then it lives in the private file. */
  shared?: boolean
  /** From a review link: the link, the comment's id there, and the reaction if one was left. */
  review?: {
    link: string
    remote: string
    reaction?: ReviewReaction
    /** What the note is about, when the reader said. */
    topic?: ReviewTopic
    /** The invited reader who wrote it. */
    reader?: string
    /** An answer to the question at the end of this chapter. */
    answer?: string
  }
  at: string
  resolved?: boolean
  replies?: CommentReply[]
  /**
   * The comment is also a task on the writer's Worklist: done when the comment is resolved. A
   * task can belong to a revision pass and have a due day (`YYYY-MM-DD`).
   */
  task?: CommentTask
}

export interface CommentTask {
  pass?: string
  due?: string
  /** Where it came from when not a comment first: an editorial letter, a beta round, a report. */
  from?: 'letter' | 'readers' | 'report'
  /** The manuscript report finding it was made from (`ReportFinding.id`), so it is made once. */
  finding?: string
  /** Other scenes it is about, besides the one it sits on. */
  scenes?: string[]
  /** A beta round's spot it was made from (`BetaSpot.id`), so a spot is made a task once. */
  spot?: string
}

/** Comments that are tasks, open first then by due day (none last), then by date. */
export function worklist(list: Comment[]): Comment[] {
  return list
    .filter((c) => c.task)
    .sort(
      (a, b) =>
        Number(!!a.resolved) - Number(!!b.resolved) ||
        (a.task!.due ?? '9999').localeCompare(b.task!.due ?? '9999') ||
        a.at.localeCompare(b.at),
    )
}

/** Whether a task is due on or before `day` (`YYYY-MM-DD`) and still open. */
export const isDue = (c: Comment, day: string) => !!c.task?.due && !c.resolved && c.task.due <= day

export function readComments(text: string | null): Comment[] {
  try {
    const j = JSON.parse(text ?? '') as unknown
    return Array.isArray(j)
      ? (j as Comment[]).filter((c) => c && typeof c.id === 'string' && typeof c.doc === 'string')
      : []
  } catch {
    return []
  }
}

export const writeComments = (list: Comment[]) => `${JSON.stringify(list, null, 2)}\n`

/** A reviewer's comment, as the server keeps it. */
export interface ReviewComment {
  id: string
  link: string
  scene: string
  /** The paragraph's index in the scene, counting paragraphs only. */
  paragraph: number
  /** The words the reviewer selected, or the whole paragraph. */
  quote: string
  text: string
  reaction?: ReviewReaction
  topic?: ReviewTopic
  name: string
  at: string
  /** The invited reader who wrote it, by id. */
  reader?: string
  /** An answer to the question under this chapter, by the chapter's id. */
  answer?: string
}

/** Adds reviewers' comments not seen yet. Returns the new list and how many were added. */
export function mergeReviewComments(
  list: Comment[],
  incoming: ReviewComment[],
): { list: Comment[]; added: number } {
  const seen = new Set(list.map((c) => c.review?.remote).filter(Boolean))
  const fresh = incoming
    .filter((r) => !seen.has(r.id))
    .map((r): Comment => ({
      id: `r-${r.id}`,
      doc: r.scene,
      quote: r.quote,
      text: r.text,
      author: r.name,
      source: 'review',
      review: {
        link: r.link,
        remote: r.id,
        ...(r.reaction ? { reaction: r.reaction } : {}),
        ...(r.topic ? { topic: r.topic } : {}),
        ...(r.reader ? { reader: r.reader } : {}),
        ...(r.answer ? { answer: r.answer } : {}),
      },
      at: r.at,
    }))
  return { list: [...list, ...fresh], added: fresh.length }
}
