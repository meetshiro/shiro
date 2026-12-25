// Comparing two versions of a scene's text (a snapshot, a cloud version, the text as it is now).
// The diff works in two passes: lines (paragraphs) first, then words inside each changed run of
// lines, so a long scene stays fast and a small edit shows as the few words it touched. Each
// change is a hunk the writer can take or leave; `mergeHunks` builds the text from those choices.

/** One change: `del` is the text only the older version has, `add` the text only the newer has. */
export interface DiffHunk {
  /** 0-based, in reading order. */
  index: number
  del: string
  add: string
}

export type DiffPart = { kind: 'same'; text: string } | { kind: 'change'; hunk: DiffHunk }

/**
 * A run of lines: unchanged in both versions, or changed (its parts mix unchanged words and
 * hunks). Concatenating every block's same and `del` text gives the older version; same and `add`
 * text gives the newer.
 */
export type DiffBlock = { kind: 'same'; text: string } | { kind: 'changed'; parts: DiffPart[] }

export interface TextDiff {
  blocks: DiffBlock[]
  hunks: DiffHunk[]
}

type Op = { kind: 'same' | 'del' | 'add'; items: string[] }

/** Above this many edits a run of words is shown as one replacement rather than word by word. */
const MAX_WORD_EDITS = 1500

/**
 * Myers' diff of two token lists, as runs of same, deleted and added tokens. Returns null when
 * the lists differ by more than `limit` edits.
 */
function myers(a: string[], b: string[], limit = Infinity): Op[] | null {
  // Common ends first: most edits touch a small middle.
  let start = 0
  while (start < a.length && start < b.length && a[start] === b[start]) start++
  let endA = a.length
  let endB = b.length
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA--
    endB--
  }
  const ops: Op[] = []
  const push = (kind: Op['kind'], item: string) => {
    const last = ops[ops.length - 1]
    if (last?.kind === kind) last.items.push(item)
    else ops.push({ kind, items: [item] })
  }
  for (let i = 0; i < start; i++) push('same', a[i]!)

  const A = a.slice(start, endA)
  const B = b.slice(start, endB)
  const n = A.length
  const m = B.length
  const max = Math.min(n + m, limit)
  // trace[d] holds the furthest x reached on each diagonal k (-d..d) after d edits.
  const trace: Int32Array[] = []
  let v = new Int32Array(3)
  let found = n === 0 && m === 0 ? 0 : -1
  for (let d = 0; found < 0 && d <= max; d++) {
    const next = new Int32Array(2 * d + 3)
    for (let k = -d; k <= d; k += 2) {
      const at = (kk: number) => v[kk + d]! // v covers -(d-1)..(d-1), stored from index 1
      let x =
        k === -d || (k !== d && at(k - 1) < at(k + 1))
          ? at(k + 1) // down: an insertion
          : at(k - 1) + 1 // right: a deletion
      let y = x - k
      while (x < n && y < m && A[x] === B[y]) {
        x++
        y++
      }
      next[k + d + 1] = x
      if (x >= n && y >= m) {
        found = d
        break
      }
    }
    trace.push(next)
    v = next
  }
  if (found < 0) return null

  // Walk back from the end to recover the edit path.
  const path: Array<{ kind: Op['kind']; item: string }> = []
  let x = n
  let y = m
  for (let d = found; d > 0; d--) {
    const prev = trace[d - 1]!
    const at = (kk: number) => prev[kk + d]! // prev covers -(d-1)..(d-1), stored from index 1
    const k = x - y
    const down = k === -d || (k !== d && at(k - 1) < at(k + 1))
    const pk = down ? k + 1 : k - 1
    const px = at(pk)
    const py = px - pk
    while (x > px + (down ? 0 : 1) && y > py + (down ? 1 : 0)) {
      path.push({ kind: 'same', item: A[--x]! })
      y--
    }
    if (down) path.push({ kind: 'add', item: B[--y]! })
    else path.push({ kind: 'del', item: A[--x]! })
  }
  while (x > 0 && y > 0) {
    path.push({ kind: 'same', item: A[--x]! })
    y--
  }
  for (let i = path.length - 1; i >= 0; i--) push(path[i]!.kind, path[i]!.item)
  for (let i = endA; i < a.length; i++) push('same', a[i]!)
  return ops
}

/** Lines with their line break, so joining them gives the text back exactly. */
const lines = (text: string) => text.match(/[^\n]*\n|[^\n]+$/g) ?? []

/** Words, runs of spaces, line breaks and single punctuation marks. */
const words = (text: string) => text.match(/\n|[^\S\n]+|[\p{L}\p{N}\p{M}'’_-]+|[^\s]/gu) ?? []

const isWord = (s: string) => /[\p{L}\p{M}\p{N}]/u.test(s)

type Piece = { kind: 'same'; text: string } | { kind: 'change'; del: string; add: string }

/** How good a place the point between two characters is for a change to start or end. */
function edge(before: string, after: string): number {
  if (!before || !after) return 6
  if (/[\uD800-\uDBFF]/.test(before)) return -1 // never inside a surrogate pair
  if (before === '\n' || after === '\n') return 5
  if (/[.!?…»”]/.test(before) && /\s/.test(after)) return 4
  if (/\s/.test(before) || /\s/.test(after)) return 3
  if (!isWord(before) || !isWord(after)) return 1
  return 0
}

/**
 * Slides each plain insertion or deletion along the text around it to where it reads best: a
 * diff may find "mother's[. She burned it]." where the writer added "mother's.[ She burned it.]"
 */
function slide(pieces: Piece[]) {
  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i]!
    if (p.kind !== 'change' || (p.del && p.add)) continue
    const side = p.del ? 'del' : 'add'
    const prev = pieces[i - 1]
    const next = pieces[i + 1]
    let left = prev?.kind === 'same' ? prev.text : ''
    let right = next?.kind === 'same' ? next.text : ''
    let mid = p[side]
    // Furthest left first, then every place to the right, keeping the original on a tie.
    let shift = 0
    while (left && left.at(-1) === mid.at(-1)) {
      right = left.at(-1)! + right
      mid = left.at(-1)! + mid.slice(0, -1)
      left = left.slice(0, -1)
      shift--
    }
    const score = () => edge(left.at(-1) ?? '', mid[0]!) + edge(mid.at(-1)!, right[0] ?? '')
    let best = { left, mid, right, score: -Infinity, shift }
    for (;;) {
      const s = score()
      if (s > best.score || (s === best.score && shift === 0))
        best = { left, mid, right, score: s, shift }
      if (!right || mid[0] !== right[0]) break
      left += mid[0]
      mid = mid.slice(1) + right[0]
      right = right.slice(1)
      shift++
    }
    if (!best.shift) continue
    p[side] = best.mid
    if (prev?.kind === 'same') prev.text = best.left
    else if (best.left) pieces.splice(i++, 0, { kind: 'same', text: best.left })
    if (next?.kind === 'same') next.text = best.right
    else if (best.right) pieces.splice(i + 1, 0, { kind: 'same', text: best.right })
  }
  for (let i = pieces.length - 1; i >= 0; i--) {
    const p = pieces[i]!
    if (p.kind === 'same' && !p.text) pieces.splice(i, 1)
  }
}

/** The words of one changed run of lines, as unchanged text and changes. */
function wordPieces(before: string, after: string): Piece[] {
  const whole: Piece[] = [{ kind: 'change', del: before, add: after }]
  if (!before || !after) return whole
  const ops = myers(words(before), words(after), MAX_WORD_EDITS)
  if (!ops) return whole
  const pieces: Piece[] = []
  for (const op of ops) {
    const text = op.items.join('')
    const last = pieces[pieces.length - 1]
    if (op.kind === 'same') pieces.push({ kind: 'same', text })
    else if (last?.kind === 'change') last[op.kind] += text
    else
      pieces.push({
        kind: 'change',
        del: op.kind === 'del' ? text : '',
        add: op.kind === 'add' ? text : '',
      })
  }
  slide(pieces)
  // A change on each side of a word or two (or of spaces and punctuation alone) reads as one.
  const merged: Piece[] = []
  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i]!
    const prev = merged[merged.length - 1]
    const next = pieces[i + 1]
    if (
      p.kind === 'same' &&
      prev?.kind === 'change' &&
      next?.kind === 'change' &&
      words(p.text).filter(isWord).length <= 2 &&
      !p.text.includes('\n')
    ) {
      prev.del += p.text + next.del
      prev.add += p.text + next.add
      i++
    } else if (p.kind === 'change' && prev?.kind === 'change') {
      prev.del += p.del
      prev.add += p.add
    } else merged.push(p.kind === 'change' ? { ...p } : p)
  }
  // Little left in common: a rewritten passage, shown as one change rather than confetti.
  const kept = merged.reduce((n, p) => n + (p.kind === 'same' ? p.text.trim().length : 0), 0)
  const changes = merged.filter((p) => p.kind === 'change').length
  if (changes > 1 && kept < 0.3 * Math.min(before.trim().length, after.trim().length)) return whole
  return merged
}

/** Compares an older text with a newer one. */
export function diffText(before: string, after: string): TextDiff {
  const blocks: DiffBlock[] = []
  const hunks: DiffHunk[] = []
  const ops = myers(lines(before), lines(after))!
  for (let i = 0; i < ops.length; i++) {
    const op = ops[i]!
    if (op.kind === 'same') {
      blocks.push({ kind: 'same', text: op.items.join('') })
      continue
    }
    // A changed run: its deleted and added lines, in either order.
    let del = ''
    let add = ''
    while (i < ops.length && ops[i]!.kind !== 'same') {
      const o = ops[i]!
      if (o.kind === 'del') del += o.items.join('')
      else add += o.items.join('')
      i++
    }
    i--
    const parts: DiffPart[] = wordPieces(del, add).map((p) => {
      if (p.kind === 'same') return p
      const hunk = { index: hunks.length, del: p.del, add: p.add }
      hunks.push(hunk)
      return { kind: 'change', hunk }
    })
    blocks.push({ kind: 'changed', parts })
  }
  return { blocks, hunks }
}

/**
 * The text built from a diff, taking the older version's text for the hunks `older` picks and the
 * newer version's for the rest.
 */
export function mergeHunks(diff: TextDiff, older: (hunk: DiffHunk) => boolean): string {
  let out = ''
  for (const b of diff.blocks) {
    if (b.kind === 'same') out += b.text
    else
      for (const p of b.parts)
        out += p.kind === 'same' ? p.text : older(p.hunk) ? p.hunk.del : p.hunk.add
  }
  return out
}

/** One side's change to a common base, over the base's tokens `[start, end)`. */
interface Edit {
  start: number
  end: number
  add: string[]
}

/** The edits that turn `base` tokens into `next` tokens. */
function editsOf(base: string[], next: string[]): Edit[] | null {
  const ops = myers(base, next, 20000)
  if (!ops) return null
  const out: Edit[] = []
  let at = 0
  let open: Edit | null = null
  for (const op of ops) {
    if (op.kind === 'same') {
      if (open) out.push(open)
      open = null
      at += op.items.length
      continue
    }
    open ??= { start: at, end: at, add: [] }
    if (op.kind === 'del') {
      at += op.items.length
      open.end = at
    } else open.add.push(...op.items)
  }
  if (open) out.push(open)
  return out.map((e, i) => leftmost(base, e, i ? out[i - 1]!.end : 0))
}

/**
 * The same insertion or deletion, written at the earliest place it can be said to happen. Next to
 * repeated tokens (one of two "the", a paragraph between two blank lines, a dot of an ellipsis)
 * a change has several equal descriptions, and which one the diff gives depends on the other
 * changes around it. Two sides that made the same change must describe it alike, or `merge3`
 * takes it for two changes and applies both. `floor`: where the edit before this one ends.
 */
function leftmost(base: string[], e: Edit, floor: number): Edit {
  let { start, end } = e
  let add = e.add
  if (start === end) {
    // An insertion: before the token it ends with, as long as that token stands before it.
    while (start > floor && add.length && base[start - 1] === add[add.length - 1]) {
      add = [base[start - 1]!, ...add.slice(0, -1)]
      start--
      end--
    }
  } else if (!add.length) {
    // A deletion: of the tokens one place earlier, as long as the result is the same.
    while (start > floor && base[start - 1] === base[end - 1]) {
      start--
      end--
    }
  }
  return start === e.start ? e : { start, end, add }
}

/**
 * How far right of where it is written the same edit could be said to happen: an insertion or a
 * deletion next to tokens that repeat (see `leftmost`). 0 for an edit that replaces tokens.
 */
function slack(tokens: string[], e: Edit): number {
  let n = 0
  if (!e.add.length)
    while (e.end + n < tokens.length && tokens[e.start + n] === tokens[e.end + n]) n++
  else if (e.start === e.end)
    while (e.start + n < tokens.length && tokens[e.start + n] === e.add[n % e.add.length]) n++
  return n
}

/**
 * Whether `later` is `earlier` with more changes that leave alone everything `earlier` changed
 * from the base (`edits`, over the base's tokens). A further change leaves an edit alone when it
 * lies wholly outside it, counting every place either could be said to happen. `beside`: words
 * added anywhere also leave alone an edit that only added words, since they take none of them
 * away. Asked for the writer's side only, so that a doubt never drops a change of the writer's.
 */
function builtOn(
  base: string[],
  edits: Edit[],
  earlier: string[],
  later: string[],
  beside: boolean,
): boolean {
  const more = editsOf(earlier, later)
  if (!more) return false
  const spans = more.map((m) => ({
    lo: m.start,
    hi: m.end + slack(earlier, m),
    adds: m.start === m.end,
  }))
  let shift = 0
  for (const e of edits) {
    // Where the edit's own tokens are in `earlier`.
    const lo = e.start + shift
    const hi = lo + e.add.length + slack(base, e)
    shift += e.add.length - (e.end - e.start)
    const adds = e.start === e.end
    for (const m of spans) if (!(m.hi < lo || m.lo > hi || (beside && adds && m.adds))) return false
  }
  return true
}

export interface Merge3 {
  text: string
  /** Passages both sides changed differently; the writer's version (`mine`) was kept. */
  conflicts: number
}

/**
 * A three-way merge of two versions of one text that both started from `base`: what each side
 * changed is kept. Where both changed the same words differently, `mine` wins and the conflict is
 * counted, so the caller can keep the other version (a snapshot) and say so.
 */
export function merge3(base: string, mine: string, theirs: string): Merge3 {
  if (mine === theirs || theirs === base) return { text: mine, conflicts: 0 }
  if (mine === base) return { text: theirs, conflicts: 0 }
  const b = words(base)
  const a = editsOf(b, words(mine))
  const c = editsOf(b, words(theirs))
  // Too different to merge word by word: the writer's text stands, as one conflict.
  if (!a || !c) return { text: mine, conflicts: 1 }
  // One side already holds everything the other changed, and went on from there (a save tried
  // again after the file was written, the same fix made on two devices and then one more): it is
  // the merge. Merged edit by edit, a change next to repeated words could be applied twice.
  if (builtOn(b, c, words(theirs), words(mine), true)) return { text: mine, conflicts: 0 }
  if (builtOn(b, a, words(mine), words(theirs), false)) return { text: theirs, conflicts: 0 }
  let out = ''
  let pos = 0
  let conflicts = 0
  let i = 0
  let j = 0
  const take = (e: Edit) => {
    out += b.slice(pos, e.start).join('') + e.add.join('')
    pos = e.end
  }
  const same = (x: Edit, y: Edit) =>
    x.start === y.start && x.end === y.end && x.add.join('') === y.add.join('')
  // x comes wholly before y: apart, or touching where at most one of them is an insertion.
  const before = (x: Edit, y: Edit) =>
    x.end < y.start || (x.end === y.start && !(x.start === x.end && y.start === y.end))
  while (i < a.length || j < c.length) {
    const x = a[i]
    const y = c[j]
    if (x && (!y || before(x, y))) {
      take(x)
      i++
      continue
    }
    if (y && (!x || before(y, x))) {
      take(y)
      j++
      continue
    }
    // Overlapping changes: one, if both sides made it; else the writer's, counted.
    if (same(x!, y!)) {
      take(x!)
      i++
      j++
      continue
    }
    // Grow the conflict to every edit it touches on either side, then keep mine over its span.
    const start = Math.min(x!.start, y!.start)
    let end = Math.max(x!.end, y!.end)
    const mineEdits: Edit[] = [x!]
    i++
    j++
    for (;;) {
      if (a[i] && a[i]!.start < end) {
        end = Math.max(end, a[i]!.end)
        mineEdits.push(a[i++]!)
      } else if (c[j] && c[j]!.start < end) end = Math.max(end, c[j++]!.end)
      else break
    }
    out += b.slice(pos, start).join('')
    let k = start
    for (const e of mineEdits) {
      out += b.slice(k, e.start).join('') + e.add.join('')
      k = e.end
    }
    out += b.slice(k, end).join('')
    pos = end
    conflicts++
  }
  out += b.slice(pos).join('')
  return { text: out, conflicts }
}
