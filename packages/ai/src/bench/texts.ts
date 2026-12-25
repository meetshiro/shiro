import { parseFile } from '@shiro/core'
import { BENCH_GENRES, BENCH_LANGS, type BenchGenre, type BenchLang } from './genres'

/**
 * A voice text: ~2,000 words the model continues, then the author's own next words, which it
 * never sees. Stored as Markdown: front matter, the context, a `---8<---` line, the real words.
 */
export interface VoiceText {
  id: string
  genre: BenchGenre
  lang: BenchLang
  title: string
  author: string
  source: string
  /**
   * Written for the benchmark and never published: no judge can know the book, so the real-author
   * test is fair. A public text's judge may recognise it and always pick the author.
   */
  unpublished: boolean
  context: string
  real: string
}

export const VOICE_CUT = '---8<---'

export function parseVoiceText(file: string, fallbackId = ''): VoiceText {
  const { data, body } = parseFile(file.replace(/\r\n?/g, '\n'))
  const cut = body.split(`\n${VOICE_CUT}\n`)
  if (cut.length !== 2) throw new Error(`${fallbackId}: one ${VOICE_CUT} line between the texts`)
  const genre = data.genre as BenchGenre
  const lang = data.lang as BenchLang
  if (!BENCH_GENRES.includes(genre)) throw new Error(`${fallbackId}: genre "${String(genre)}"`)
  if (!BENCH_LANGS.includes(lang)) throw new Error(`${fallbackId}: lang "${String(lang)}"`)
  return {
    id: typeof data.id === 'string' ? data.id : fallbackId,
    genre,
    lang,
    title: typeof data.title === 'string' ? data.title : '',
    author: typeof data.author === 'string' ? data.author : '',
    source: typeof data.source === 'string' ? data.source : '',
    unpublished: data.unpublished === true,
    context: cut[0]!.trim(),
    real: cut[1]!.trim(),
  }
}
