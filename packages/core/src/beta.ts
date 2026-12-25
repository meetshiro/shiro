import { langOf } from './language'
import type { Comment, CommentTask, ReviewComment, ReviewReaction, ReviewTopic } from './review'
import type { ReviewLink, ReviewReader } from './sync/api'
import type { Vault } from './vault/vault'

/**
 * A beta round across its readers (docs/reader-delivery, beta rounds): where each reader is, where
 * readers stop, and the passages several readers flagged, counted the same way in the app, in
 * Shiro's chat and over MCP. Nothing here guesses: it counts what readers did and said. A spot can
 * become a revision task, once.
 */

/** Days without reading after which a reader who has not caught up counts as stopped. */
export const STALLED_DAYS = 10
const DAY = 86_400_000

/**
 * Where a reader is: not opened yet, reading, caught up with what is released, finished the
 * book, or stopped (no reading for `STALLED_DAYS` before the end of what they could read).
 */
export type ReaderState = 'waiting' | 'reading' | 'caughtUp' | 'finished' | 'stalled'

type LinkShape = Pick<ReviewLink, 'chapters' | 'released'>

export function readerState(
  r: Pick<ReviewReader, 'furthest' | 'seenAt'>,
  link: LinkShape,
  now = new Date(),
): ReaderState {
  if (r.furthest < 0) return 'waiting'
  const total = link.chapters.length
  if (r.furthest >= total - 1) return 'finished'
  if (r.furthest >= link.released - 1) return 'caughtUp'
  if (r.seenAt && now.getTime() - new Date(r.seenAt).getTime() > STALLED_DAYS * DAY)
    return 'stalled'
  return 'reading'
}

/** What a spot is: where readers stopped, or a kind of feedback several readers gave a passage. */
export type SpotKind =
  'stopped' | 'confusing' | 'slow' | 'typo' | 'character' | 'plot' | 'continuity' | 'loved'
/** In the order a revision usually wants them, praise last. */
export const SPOT_KINDS: readonly SpotKind[] = [
  'stopped',
  'confusing',
  'slow',
  'plot',
  'character',
  'continuity',
  'typo',
  'loved',
]
const FROM_REACTION: Record<ReviewReaction, SpotKind> = {
  love: 'loved',
  funny: 'loved',
  moving: 'loved',
  confusing: 'confusing',
  slow: 'slow',
}
const FROM_TOPIC: Record<ReviewTopic, SpotKind> = {
  typo: 'typo',
  unclear: 'confusing',
  pacing: 'slow',
  character: 'character',
  plot: 'plot',
  continuity: 'continuity',
}

/** The kinds a reader's comment counts for: its reaction's and its topic's. */
export function spotKindsOf(c: Pick<ReviewComment, 'reaction' | 'topic'>): SpotKind[] {
  const out = new Set<SpotKind>()
  if (c.reaction) out.add(FROM_REACTION[c.reaction])
  if (c.topic) out.add(FROM_TOPIC[c.topic])
  return [...out]
}

export interface BetaSpot {
  /** Stable across pulls: `stopped:{chapter}` or `{kind}:{scene}:{paragraph}`. */
  id: string
  kind: SpotKind
  /** The chapter's id ('' when the link predates chapters knowing their scenes). */
  chapter: string
  scene?: string
  paragraph?: number
  /** The words readers marked; empty for a whole chapter. */
  quote: string
  /** Who, by name, each counted once. */
  readers: string[]
  /** What they wrote, when they wrote something. */
  notes: { name: string; text: string }[]
}

export interface BetaChapter {
  id: string
  title: string
  /** Readers who opened this chapter or a later one. */
  reached: number
  /** Readers stopped here. */
  stopped: number
  /** Readers' comments on it, answers included. */
  notes: number
  /** Distinct readers per kind of feedback. */
  signals: Partial<Record<SpotKind, number>>
}

export interface BetaSummary {
  /** Readers with a link of their own, not turned off. */
  readers: number
  opened: number
  finished: number
  caughtUp: number
  stalled: number
  chapters: BetaChapter[]
  /** Most readers first, then in book order. */
  spots: BetaSpot[]
}

/** The round across its readers: progress per chapter, where readers stop, the flagged passages. */
export function betaSummary(
  link: LinkShape,
  readers: ReviewReader[],
  comments: ReviewComment[],
  now = new Date(),
): BetaSummary {
  const live = readers.filter((r) => !r.revokedAt)
  const states = live.map((r) => ({ r, s: readerState(r, link, now) }))
  const chapterOf = new Map<string, number>()
  link.chapters.forEach((c, i) => {
    for (const s of c.scenes ?? []) chapterOf.set(s, i)
  })
  const nameOf = new Map(readers.map((r) => [r.id, r.name]))
  const who = (c: ReviewComment) => c.reader ?? `name:${c.name.trim().toLowerCase()}`

  const chapters: BetaChapter[] = link.chapters.map((c, i) => ({
    id: c.id,
    title: c.title,
    reached: live.filter((r) => r.furthest >= i).length,
    stopped: states.filter((x) => x.s === 'stalled' && x.r.furthest === i).length,
    notes: 0,
    signals: {},
  }))

  const spots = new Map<string, BetaSpot & { order: number; keys: Set<string> }>()
  const signalKeys = new Map<string, Set<string>>()
  for (const c of comments) {
    const ci = chapterOf.get(c.scene)
    if (ci !== undefined) chapters[ci]!.notes++
    if (c.answer) continue
    for (const kind of spotKindsOf(c)) {
      const id = `${kind}:${c.scene}:${c.paragraph}`
      let s = spots.get(id)
      if (!s) {
        s = {
          id,
          kind,
          chapter: ci !== undefined ? link.chapters[ci]!.id : '',
          scene: c.scene,
          paragraph: c.paragraph,
          quote: c.quote,
          readers: [],
          notes: [],
          order: (ci ?? 9999) * 1e6 + c.paragraph,
          keys: new Set(),
        }
        spots.set(id, s)
      }
      const k = who(c)
      if (!s.keys.has(k)) {
        s.keys.add(k)
        s.readers.push(c.reader ? (nameOf.get(c.reader) ?? c.name) : c.name)
      }
      if (c.text.trim()) s.notes.push({ name: c.name, text: c.text.trim() })
      if (ci !== undefined) {
        const sk = `${ci}:${kind}`
        const set = signalKeys.get(sk) ?? new Set<string>()
        set.add(k)
        signalKeys.set(sk, set)
        chapters[ci]!.signals[kind] = set.size
      }
    }
  }

  const stopped: (BetaSpot & { order: number })[] = chapters.flatMap((c, i) =>
    c.stopped
      ? [
          {
            id: `stopped:${c.id}`,
            kind: 'stopped' as const,
            chapter: c.id,
            quote: '',
            readers: states
              .filter((x) => x.s === 'stalled' && x.r.furthest === i)
              .map((x) => x.r.name),
            notes: [],
            order: i * 1e6 + 999_999,
          },
        ]
      : [],
  )

  const ranked = [...stopped, ...spots.values()]
    .sort(
      (a, b) =>
        b.readers.length - a.readers.length || b.notes.length - a.notes.length || a.order - b.order,
    )
    .map((s): BetaSpot => {
      const { id, kind, chapter, scene, paragraph, quote, readers: who, notes } = s
      return {
        id,
        kind,
        chapter,
        ...(scene !== undefined ? { scene } : {}),
        ...(paragraph !== undefined ? { paragraph } : {}),
        quote,
        readers: who,
        notes,
      }
    })

  return {
    readers: live.length,
    opened: live.filter((r) => r.furthest >= 0).length,
    finished: states.filter((x) => x.s === 'finished').length,
    caughtUp: states.filter((x) => x.s === 'caughtUp').length,
    stalled: states.filter((x) => x.s === 'stalled').length,
    chapters,
    spots: ranked,
  }
}

// ---------------------------------------------------------------- tasks

type Lang = 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'
const LINE: Record<Lang, Record<SpotKind, [string, string]>> = {
  en: {
    stopped: ['1 reader stopped in this chapter', '{n} readers stopped in this chapter'],
    confusing: ['1 reader found this unclear', '{n} readers found this unclear'],
    slow: ['1 reader found this slow', '{n} readers found this slow'],
    typo: ['1 reader saw a typo here', '{n} readers saw a typo here'],
    character: ['1 reader noted a character here', '{n} readers noted a character here'],
    plot: ['1 reader noted the plot here', '{n} readers noted the plot here'],
    continuity: [
      '1 reader noted a continuity problem here',
      '{n} readers noted a continuity problem here',
    ],
    loved: ['1 reader loved this', '{n} readers loved this'],
  },
  fr: {
    stopped: [
      '1 lecteur s’est arrêté dans ce chapitre',
      '{n} lecteurs se sont arrêtés dans ce chapitre',
    ],
    confusing: [
      '1 lecteur a trouvé ce passage confus',
      '{n} lecteurs ont trouvé ce passage confus',
    ],
    slow: ['1 lecteur a trouvé ce passage lent', '{n} lecteurs ont trouvé ce passage lent'],
    typo: ['1 lecteur a vu une coquille ici', '{n} lecteurs ont vu une coquille ici'],
    character: [
      '1 lecteur a une remarque sur un personnage ici',
      '{n} lecteurs ont une remarque sur un personnage ici',
    ],
    plot: [
      '1 lecteur a une remarque sur l’intrigue ici',
      '{n} lecteurs ont une remarque sur l’intrigue ici',
    ],
    continuity: ['1 lecteur a vu une incohérence ici', '{n} lecteurs ont vu une incohérence ici'],
    loved: ['1 lecteur a adoré ce passage', '{n} lecteurs ont adoré ce passage'],
  },
  de: {
    stopped: [
      '1 Leser hat in diesem Kapitel aufgehört',
      '{n} Leser haben in diesem Kapitel aufgehört',
    ],
    confusing: ['1 Leser fand diese Stelle unklar', '{n} Leser fanden diese Stelle unklar'],
    slow: ['1 Leser fand diese Stelle langatmig', '{n} Leser fanden diese Stelle langatmig'],
    typo: [
      '1 Leser hat hier einen Tippfehler gesehen',
      '{n} Leser haben hier einen Tippfehler gesehen',
    ],
    character: [
      '1 Leser hat hier eine Anmerkung zu einer Figur',
      '{n} Leser haben hier eine Anmerkung zu einer Figur',
    ],
    plot: [
      '1 Leser hat hier eine Anmerkung zur Handlung',
      '{n} Leser haben hier eine Anmerkung zur Handlung',
    ],
    continuity: [
      '1 Leser hat hier einen Widerspruch bemerkt',
      '{n} Leser haben hier einen Widerspruch bemerkt',
    ],
    loved: ['1 Leser hat diese Stelle geliebt', '{n} Leser haben diese Stelle geliebt'],
  },
  es: {
    stopped: [
      '1 lector dejó de leer en este capítulo',
      '{n} lectores dejaron de leer en este capítulo',
    ],
    confusing: [
      'A 1 lector este pasaje le pareció confuso',
      'A {n} lectores este pasaje les pareció confuso',
    ],
    slow: [
      'A 1 lector este pasaje le pareció lento',
      'A {n} lectores este pasaje les pareció lento',
    ],
    typo: ['1 lector vio una errata aquí', '{n} lectores vieron una errata aquí'],
    character: [
      '1 lector dejó una nota sobre un personaje aquí',
      '{n} lectores dejaron una nota sobre un personaje aquí',
    ],
    plot: [
      '1 lector dejó una nota sobre la trama aquí',
      '{n} lectores dejaron una nota sobre la trama aquí',
    ],
    continuity: ['1 lector vio una incoherencia aquí', '{n} lectores vieron una incoherencia aquí'],
    loved: ['A 1 lector le encantó este pasaje', 'A {n} lectores les encantó este pasaje'],
  },
  hi: {
    stopped: [
      '1 पाठक ने इस अध्याय में पढ़ना छोड़ दिया',
      '{n} पाठकों ने इस अध्याय में पढ़ना छोड़ दिया',
    ],
    confusing: ['1 पाठक को यह अंश अस्पष्ट लगा', '{n} पाठकों को यह अंश अस्पष्ट लगा'],
    slow: ['1 पाठक को यह अंश धीमा लगा', '{n} पाठकों को यह अंश धीमा लगा'],
    typo: ['1 पाठक को यहाँ टाइपो दिखा', '{n} पाठकों को यहाँ टाइपो दिखा'],
    character: [
      '1 पाठक ने यहाँ किसी पात्र पर टिप्पणी की',
      '{n} पाठकों ने यहाँ किसी पात्र पर टिप्पणी की',
    ],
    plot: ['1 पाठक ने यहाँ कथानक पर टिप्पणी की', '{n} पाठकों ने यहाँ कथानक पर टिप्पणी की'],
    continuity: [
      '1 पाठक को यहाँ निरंतरता की गड़बड़ी दिखी',
      '{n} पाठकों को यहाँ निरंतरता की गड़बड़ी दिखी',
    ],
    loved: ['1 पाठक को यह अंश बहुत पसंद आया', '{n} पाठकों को यह अंश बहुत पसंद आया'],
  },
  ja: {
    stopped: ['1人の読者がこの章で読むのをやめました', '{n}人の読者がこの章で読むのをやめました'],
    confusing: [
      '1人の読者がここをわかりにくいと感じました',
      '{n}人の読者がここをわかりにくいと感じました',
    ],
    slow: ['1人の読者がここを冗長だと感じました', '{n}人の読者がここを冗長だと感じました'],
    typo: ['1人の読者がここで誤字を見つけました', '{n}人の読者がここで誤字を見つけました'],
    character: [
      '1人の読者がここで登場人物についてメモを残しました',
      '{n}人の読者がここで登場人物についてメモを残しました',
    ],
    plot: [
      '1人の読者がここでプロットについてメモを残しました',
      '{n}人の読者がここでプロットについてメモを残しました',
    ],
    continuity: [
      '1人の読者がここで整合性の問題に気づきました',
      '{n}人の読者がここで整合性の問題に気づきました',
    ],
    loved: ['1人の読者がここを気に入りました', '{n}人の読者がここを気に入りました'],
  },
}

/** A spot as one line of a task, in the book's language: who, and what they wrote. */
export function spotTaskText(s: BetaSpot, lang: Lang): string {
  const [one, many] = LINE[lang][s.kind]
  const n = s.readers.length
  const line = (n === 1 ? one : many).replace('{n}', String(n))
  if (lang === 'ja') {
    const head = `${line}（${s.readers.join('、')}）。`
    return [head, ...s.notes.slice(0, 5).map((x) => `${x.name}：「${x.text}」`)].join('\n')
  }
  const colon = lang === 'fr' ? ' :' : ':'
  const head = `${line} (${s.readers.join(', ')})${lang === 'hi' ? '।' : '.'}`
  const notes = s.notes.slice(0, 5).map((x) => `${x.name}${colon} “${x.text}”`)
  return [head, ...notes].join('\n')
}

/** The scene a chapter-wide task sits on: the chapter itself when a scene, else its first scene. */
function firstScene(v: Vault, id: string): string | null {
  const n = v.node(id)
  if (!n) return null
  if (n.kind === 'scene') return n.id
  const walk = (ns: typeof n.children): string | null => {
    for (const c of ns) {
      if (c.kind === 'scene') return c.id
      const inner = walk(c.children)
      if (inner) return inner
    }
    return null
  }
  return walk(n.children)
}

export interface SpotTask {
  doc: string
  quote: string
  text: string
  task: CommentTask
}

/**
 * Tasks for the spots asked, in the book's language, leaving out spots already made tasks and
 * passages whose scene is gone. Each task remembers its spot.
 */
export function spotTasks(
  v: Vault,
  spots: BetaSpot[],
  existing: Comment[],
  opts: { pass?: string; due?: string } = {},
): SpotTask[] {
  const done = new Set(existing.map((c) => c.task?.spot).filter(Boolean))
  const lang: Lang = langOf(v.project.language)
  const out: SpotTask[] = []
  for (const s of spots) {
    if (done.has(s.id)) continue
    const doc = s.scene ? (v.node(s.scene) ? s.scene : null) : firstScene(v, s.chapter)
    if (!doc) continue
    out.push({
      doc,
      quote: s.quote,
      text: spotTaskText(s, lang),
      task: {
        from: 'readers',
        spot: s.id,
        ...(opts.pass ? { pass: opts.pass } : {}),
        ...(opts.due ? { due: opts.due } : {}),
      },
    })
  }
  return out
}

// ---------------------------------------------------------------- the agreement

/**
 * A starting point for a beta reader agreement, in plain words, for the writer to change. It is
 * not legal advice; the app says so beside it.
 */
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

export function agreementTemplate(lang: Lang, title: string, author: string): string {
  if (lang === 'fr') {
    const a = author || 'l’auteur'
    return [
      `Avant de lire ${title}`,
      '',
      `Ce manuscrit n’est pas publié. ${cap(a)} vous le confie pour connaître votre avis.`,
      '',
      'En le lisant, vous acceptez\u00a0:',
      `• de n’en partager, copier, transférer ni publier aucune partie, et de ne pas en raconter l’histoire en public, tant que ${a} ne vous y autorise pas\u00a0;`,
      '• de garder pour vous les fichiers et liens reçus\u00a0;',
      `• que le livre et tout ce qu’il contient restent à ${a}\u00a0: vos remarques l’aident à prendre forme, elles ne font pas de vous un coauteur\u00a0;`,
      `• d’effacer toute copie si ${a} vous le demande.`,
      '',
      'Merci de votre lecture.',
    ].join('\n')
  }
  if (lang === 'de') {
    const a = author || 'die Autorin oder der Autor'
    return [
      `Bevor du ${title} liest`,
      '',
      `Dieses Manuskript ist unveröffentlicht. ${cap(a)} vertraut es dir an, um deine Meinung zu hören.`,
      '',
      'Mit dem Lesen erklärst du dich einverstanden:',
      `• keinen Teil davon zu teilen, zu kopieren, weiterzuleiten oder zu veröffentlichen und die Geschichte nicht öffentlich zu erzählen, bis ${a} es dir erlaubt;`,
      '• Dateien und Links, die du erhältst, für dich zu behalten;',
      `• dass das Buch und alles darin bei ${a} bleibt: Deine Anmerkungen helfen ihm, Gestalt anzunehmen, sie machen dich nicht zur Mitautorin oder zum Mitautor;`,
      `• jede Kopie zu löschen, wenn ${a} dich darum bittet.`,
      '',
      'Danke fürs Lesen.',
    ].join('\n')
  }
  if (lang === 'es') {
    const a = author || 'quien lo escribe'
    return [
      `Antes de leer ${title}`,
      '',
      `Este manuscrito no está publicado. ${cap(a)} te lo confía para conocer tu opinión.`,
      '',
      'Al leerlo, aceptas:',
      `• no compartir, copiar, reenviar ni publicar ninguna parte, ni contar su historia en público, hasta que ${a} te lo permita;`,
      '• guardar para ti los archivos y enlaces que recibas;',
      `• que el libro y todo lo que contiene sigue siendo de ${a}: tus notas lo ayudan a tomar forma, no te convierten en coautor;`,
      `• borrar cualquier copia si ${a} te lo pide.`,
      '',
      'Gracias por leer.',
    ].join('\n')
  }
  if (lang === 'hi') {
    const a = author || 'लेखक'
    return [
      `${title} पढ़ने से पहले`,
      '',
      `यह पांडुलिपि अप्रकाशित है। ${a} आपकी राय जानने के लिए इसे आपके साथ साझा कर रहे हैं।`,
      '',
      'इसे पढ़कर आप इन बातों पर सहमत होते हैं:',
      `• जब तक ${a} अनुमति न दें, आप इसका कोई भी हिस्सा साझा, कॉपी, फ़ॉरवर्ड या प्रकाशित नहीं करेंगे, और इसकी कहानी सार्वजनिक रूप से नहीं सुनाएँगे;`,
      '• आपको मिली हर फ़ाइल और लिंक आप अपने तक ही रखेंगे;',
      `• किताब और उसमें मौजूद सब कुछ ${a} का ही रहेगा: आपकी टिप्पणियाँ इसे आकार देने में मदद करती हैं, पर इनसे आप सह-लेखक नहीं बनते;`,
      `• ${a} के कहने पर आप अपने पास मौजूद हर कॉपी मिटा देंगे।`,
      '',
      'पढ़ने के लिए धन्यवाद।',
    ].join('\n')
  }
  if (lang === 'ja') {
    const a = author || '著者'
    return [
      `『${title}』をお読みいただく前に`,
      '',
      `この原稿は未発表です。${a}は、ご意見をうかがうためにこの原稿をお渡ししています。`,
      '',
      'お読みいただくことで、次の点に同意したものとします。',
      `• ${a}の許可があるまで、原稿のどの部分も共有・複製・転送・公開せず、物語を人前で語らないこと。`,
      '• 受け取ったファイルやリンクを他の人に渡さないこと。',
      `• 本とその内容はすべて${a}のものであること。いただいたコメントは作品づくりの助けになりますが、それによって共著者になるわけではありません。`,
      `• ${a}から求められた場合は、手元のコピーをすべて削除すること。`,
      '',
      'お読みいただきありがとうございます。',
    ].join('\n')
  }
  const a = author || 'the author'
  return [
    `Before you read ${title}`,
    '',
    `This manuscript is unpublished. ${cap(a)} is sharing it with you to hear what you think.`,
    '',
    'By reading it, you agree:',
    `• not to share, copy, forward or post any part of it, or tell its story in public, until ${a} says you may;`,
    '• to keep any file or link you receive to yourself;',
    `• that the book and everything in it stays ${a}’s: your notes help shape it, they do not make you a co-author;`,
    `• to delete any copy you hold if ${a} asks.`,
    '',
    'Thank you for reading.',
  ].join('\n')
}
