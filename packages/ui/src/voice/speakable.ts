import { chatBlocks, type MdLine } from '../chatMarkdown'

/**
 * A reply as it is read aloud (docs/ai/chat-voice.md): one sentence at a time, each knowing where
 * it sits in the reply's text, so the words being read can be marked in the conversation. Code
 * blocks, tables and rules are not read: they are for the eye.
 */
export interface Utterance {
  /** The sentence as the voice says it, without Markdown marks. */
  say: string
  /** Where it starts and ends in the reply's text. */
  from: number
  to: number
  /** Where a character of `say` sits in the reply's text. */
  at(index: number): number
}

const SPOKEN = /[\p{L}\p{M}\p{N}]/u

export function speakable(text: string, lang: string): Utterance[] {
  const sentences = new Intl.Segmenter(lang, { granularity: 'sentence' })
  const out: Utterance[] = []
  // The lines of one paragraph or list item are one run of speech: a sentence may wrap.
  const run = (lines: MdLine[]) => {
    let say = ''
    const map: number[] = []
    for (const [n, line] of lines.entries()) {
      if (n && map.length) {
        say += ' '
        map.push(map[map.length - 1]! + 1)
      }
      for (const span of line)
        for (let i = span.from; i < span.to; i++) {
          say += text[i]
          map.push(i)
        }
    }
    for (const part of sentences.segment(say)) {
      const words = part.segment.trim()
      if (!SPOKEN.test(words)) continue
      const start = part.index + (part.segment.length - part.segment.trimStart().length)
      const here = map.slice(start, start + words.length)
      out.push({
        say: words,
        from: here[0]!,
        to: here[here.length - 1]! + 1,
        at: (i) => here[Math.min(Math.max(i, 0), here.length - 1)]!,
      })
    }
  }
  for (const b of chatBlocks(text)) {
    if (b.kind === 'hr' || b.kind === 'code' || b.kind === 'table') continue
    if ('items' in b) for (const it of b.items) run(it.lines)
    else run(b.lines)
  }
  return out
}

/** The word starting at `index` of a sentence, when the voice does not say how long it is. */
export function wordLength(say: string, index: number): number {
  return /^[^\s]+/.exec(say.slice(index))?.[0].length ?? 1
}
