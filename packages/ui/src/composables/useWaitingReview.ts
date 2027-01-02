import {
  criticSuggestions,
  plainMarkdown,
  rejectCriticMarkup,
  resolveCriticMarkup,
  type Comment,
  type CriticSuggestion,
} from '@shiro/core'
import type { Op } from '@shiro/ai'
import { computed, onBeforeUnmount, ref } from 'vue'
import { useAgentsStore } from '../stores/agents'
import { useAiStore } from '../stores/ai'
import { useCommentWritersStore } from '../stores/commentWriters'
import { useCommentsStore } from '../stores/comments'
import { useForYouStore } from '../stores/forYou'
import { useShiroStore } from '../stores/shiro'
import { useWorkspaceStore } from '../stores/workspace'
import { opDoc, plain, trackedShown, unpad, useOpText } from './changeOps'
import { useCommentAuthor } from './useCommentAuthor'
import { useProjectRole } from './useProjectRole'

/** A piece of a passage as a tracked change shows it. */
export interface Piece {
  kind: 'same' | 'del' | 'add'
  text: string
}

interface Base {
  key: string
  /** The scene or page it is in, and its name; empty for the whole book. */
  doc: string
  title: string
  by: string
  at?: string
}
export type WaitingCard =
  | (Base & { kind: 'comment'; comment: Comment; quote: string; said: string[] })
  | (Base & {
      kind: 'proposal'
      id: string
      op: number
      pieces: Piece[]
      label: string
      why: string
    })
  | (Base & { kind: 'suggestion'; raw: string; nth: number; pieces: Piece[]; why: string })

/** What a swipe does: to the right it goes in (or is settled), to the left it does not. */
export type Verdict = 'keep' | 'reject' | 'resolve' | 'dismiss' | 'later'

/** How much of the passage is shown on each side of a suggestion. */
const AROUND = 140

/** The suggestions in a text that ask for a yes or a no, each told from its twins by `nth`. */
export function askingIn(body: string): (CriticSuggestion & { nth: number })[] {
  const seen = new Map<string, number>()
  return criticSuggestions(body).map((s) => {
    const nth = seen.get(s.raw) ?? 0
    seen.set(s.raw, nth + 1)
    return { ...s, nth }
  })
}

/** A suggestion in its paragraph, the others around it as the text stands without them. */
export function suggestionPieces(body: string, s: CriticSuggestion): Piece[] {
  const clean = (x: string) => plain(rejectCriticMarkup(x))
  const before =
    clean(body.slice(0, s.from))
      .split(/\n\s*\n/)
      .at(-1) ?? ''
  const after = clean(body.slice(s.to)).split(/\n\s*\n/)[0] ?? ''
  const start = before.length > AROUND ? `…${before.slice(-AROUND).replace(/^\S*\s/, '')}` : before
  const end = after.length > AROUND ? `${after.slice(0, AROUND).replace(/\s\S*$/, '')}…` : after
  const mid: Piece[] =
    s.kind === 'add'
      ? [{ kind: 'add', text: plain(s.text) }]
      : s.kind === 'del'
        ? [{ kind: 'del', text: plain(s.text) }]
        : s.kind === 'sub'
          ? [
              { kind: 'del', text: plain(s.text) },
              { kind: 'add', text: plain(s.with ?? '') },
            ]
          : s.kind === 'highlight'
            ? [{ kind: 'same', text: plain(s.text) }]
            : []
  return [
    { kind: 'same' as const, text: start },
    ...mid,
    { kind: 'same' as const, text: end },
  ].filter((p) => p.text)
}

/**
 * What waits for the writer in the open book, one card at a time (the phone's review): agents' and
 * co-authors' changes, suggestions in the text, and comments whose last word is not the writer's.
 * Each choice is the desk's own (the same stores), made once the next one is or the review closes:
 * until then it can be undone.
 */
export function useWaitingReview() {
  const workspace = useWorkspaceStore()
  const agents = useAgentsStore()
  const comments = useCommentsStore()
  const writers = useCommentWritersStore()
  const forYou = useForYouStore()
  const shiro = useShiroStore()
  const ai = useAiStore()
  const { me } = useCommentAuthor()
  const role = useProjectRole()
  const { opLabel, opDetail } = useOpText()

  const nameOf = (doc: string) =>
    workspace.vault?.node(doc)?.title ?? workspace.world?.get(doc)?.name ?? ''

  const proposals = computed<WaitingCard[]>(() => {
    if (!role.full.value) return []
    const shown = (op: Op): Piece[] =>
      op.kind === 'text'
        ? trackedShown(op)
        : op.kind === 'insert'
          ? [{ kind: 'add', text: unpad(plain(op.text)) }]
          : []
    return agents.proposals
      .filter((p) => !writers.hidesName(p.client))
      .flatMap((p) =>
        p.change.ops.flatMap((op, i) => {
          if (p.change.opState[i] !== 'waiting') return []
          const pieces = shown(op)
          const doc = opDoc(op) ?? ''
          return [
            {
              kind: 'proposal' as const,
              key: `p:${p.change.id}:${i}`,
              id: p.change.id,
              op: i,
              doc,
              title: nameOf(doc),
              by: p.client,
              at: p.at,
              pieces,
              label: pieces.length ? '' : [opLabel(op), opDetail(op)].filter(Boolean).join('\n'),
              why: p.notes?.[i] ?? '',
            },
          ]
        }),
      )
  })

  const suggestions = computed<WaitingCard[]>(() => {
    void workspace.version
    void workspace.textChange
    const v = workspace.vault
    if (!v) return []
    return v.scenes().flatMap((n) => {
      const body = v.bodyOf(n.id)
      if (!body.includes('{') || role.can(n.path) !== 'edit') return []
      return askingIn(body)
        .filter((s) => s.kind !== 'highlight' || s.comment)
        .map((s) => ({
          kind: 'suggestion' as const,
          key: `s:${n.id}:${s.nth}:${s.raw}`,
          doc: n.id,
          title: n.title,
          by: '',
          raw: s.raw,
          nth: s.nth,
          pieces: suggestionPieces(body, s),
          why: s.comment ?? '',
        }))
    })
  })

  const said = computed<WaitingCard[]>(() => {
    void workspace.version
    if (role.can() === 'view') return []
    const isMe = (name: string) => name === me.value || forYou.me.includes(name)
    const mine = (c: Comment) => {
      const last = c.replies?.at(-1)
      return last ? !last.shiro && isMe(last.author) : c.source === 'writer' && isMe(c.author)
    }
    return writers.seen
      .filter((c) => !c.resolved && !mine(c))
      .map((c) => ({
        kind: 'comment' as const,
        key: `c:${c.id}:${c.replies?.length ?? 0}`,
        comment: c,
        doc: c.doc,
        title: nameOf(c.doc),
        by: c.replies?.at(-1)?.author ?? c.author,
        at: c.replies?.at(-1)?.at ?? c.at,
        quote: plain(c.quote),
        said: [c.text, ...(c.replies ?? []).slice(-2).map((r) => r.text)].map(plainMarkdown),
      }))
  })

  /** Chosen or put off in this review, by key. */
  const gone = ref(new Set<string>())
  const cards = computed(() =>
    [...proposals.value, ...suggestions.value, ...said.value].filter((c) => !gone.value.has(c.key)),
  )
  const current = computed(() => cards.value[0] ?? null)

  const verdictOf = (c: WaitingCard, right: boolean): Verdict =>
    c.kind !== 'comment'
      ? right
        ? 'keep'
        : 'reject'
      : right
        ? 'resolve'
        : // Only Shiro's own notes are the writer's to throw away: a person's stays until settled.
          c.comment.source === 'shiro'
          ? 'dismiss'
          : 'later'

  // ------------------------------------------------------------------- making the choices

  const held = ref<{ card: WaitingCard; verdict: Verdict } | null>(null)
  /** A choice that could not be made: its card came back. */
  const failed = ref(false)
  let working: Promise<void> = Promise.resolve()

  async function make({ card, verdict }: { card: WaitingCard; verdict: Verdict }) {
    if (card.kind === 'comment') {
      if (verdict === 'resolve') await comments.resolve(card.comment.id)
      else if (verdict === 'dismiss') await comments.remove(card.comment.id)
      return
    }
    if (card.kind === 'proposal') {
      if (verdict === 'keep') await agents.apply(card.id, card.op)
      else await agents.reject(card.id, card.op)
      const p = agents.proposals.find((x) => x.change.id === card.id)
      if (p?.change.opState[card.op] === 'waiting') throw new Error('still waiting')
      return
    }
    const v = workspace.vault
    if (!v?.node(card.doc)) return
    const body = v.bodyOf(card.doc)
    const at = askingIn(body).findIndex((s) => s.raw === card.raw && s.nth === card.nth)
    if (at < 0) return
    await v.saveScene(
      card.doc,
      resolveCriticMarkup(body, verdict === 'keep', (_s, i) => i === at),
    )
    // A twin after it is one place nearer the start now, and must not take its key.
    drop(card.key)
    workspace.touch()
    workspace.textChange++
  }
  function drop(key: string) {
    const next = new Set(gone.value)
    next.delete(key)
    gone.value = next
  }

  /** Makes the choice that could still be undone. */
  function settle(): Promise<void> {
    const h = held.value
    held.value = null
    if (h && h.verdict !== 'later')
      working = working
        .then(() => make(h))
        .catch(() => {
          drop(h.card.key)
          failed.value = true
        })
    return working
  }

  async function choose(right: boolean) {
    const card = current.value
    if (!card) return
    failed.value = false
    const h = held.value?.card
    // The same words suggested twice in one text: the first is settled before the second is told
    // from it.
    const twins = card.kind === 'suggestion' && h?.kind === 'suggestion' && h.raw === card.raw
    const done = settle()
    if (twins) await done
    const now = twins ? current.value : card
    if (!now) return
    held.value = { card: now, verdict: verdictOf(now, right) }
    gone.value = new Set(gone.value).add(now.key)
  }
  function undo() {
    const h = held.value
    if (!h) return
    held.value = null
    drop(h.card.key)
  }
  async function reply(text: string) {
    const card = current.value
    if (card?.kind !== 'comment' || !text.trim()) return
    const { id, source, replies } = card.comment
    gone.value = new Set(gone.value).add(card.key)
    await comments.reply(id, text.trim(), me.value)
    // Said to Shiro, or for it: it answers in the thread, as from the comment's own card.
    if (ai.toolsOff) return
    if (source !== 'shiro' && !replies?.at(-1)?.shiro && !comments.mentionsShiro(text)) return
    const fresh = comments.list.find((c) => c.id === id)
    if (fresh) await shiro.runThread(fresh, text)
  }

  const leave = () => document.visibilityState === 'hidden' && void settle()
  document.addEventListener('visibilitychange', leave)
  onBeforeUnmount(() => {
    document.removeEventListener('visibilitychange', leave)
    void settle()
  })

  return { cards, current, held, failed, verdictOf, choose, undo, reply, settle }
}
