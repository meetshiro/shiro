/**
 * What is left of quick actions in the chat (AI spec section 2): Write, Rewrite and Analyze run
 * in the editor through the action runner. A Guided model, which cannot use tools, answers a
 * request to change the text with one of Shiro's actions, shown as a card that opens it in the
 * editor; brainstorming stays in the chat as an ideas card.
 */

/** Shiro's own actions a Guided chat reply can point to. */
export const CHAT_ACTIONS = [
  'continue',
  'rewrite',
  'proofread',
  'review',
  'summarize',
  'beats',
  'brainstorm',
] as const
export type ChatAction = (typeof CHAT_ACTIONS)[number]

/**
 * What an idea from a brainstorm is, so the chat offers what fits it: a scene goes on the outline,
 * a beat into the open scene's beats, a character, place or thing into World, a note into Notes,
 * a passage into the editor to write.
 */
export const IDEA_KINDS = [
  'scene',
  'beat',
  'character',
  'place',
  'thing',
  'note',
  'passage',
] as const
export type IdeaKind = (typeof IDEA_KINDS)[number]

/** Small, bounded schemas: enums where possible, at most 8 items, no extra keys. */
export const SCHEMAS = {
  brainstorm: {
    type: 'object',
    properties: {
      ideas: {
        type: 'array',
        minItems: 1,
        maxItems: 8,
        items: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            text: { type: 'string' },
            kind: { type: 'string', enum: IDEA_KINDS },
          },
          required: ['title', 'text', 'kind'],
          additionalProperties: false,
        },
      },
    },
    required: ['ideas'],
    additionalProperties: false,
  },
  /** Guided chat: an answer, or a request turned into one of Shiro's actions. */
  chat: {
    type: 'object',
    properties: {
      answer: { type: 'string' },
      action: { type: 'string', enum: ['none', ...CHAT_ACTIONS] },
      instruction: { type: 'string' },
    },
    required: ['answer', 'action', 'instruction'],
    additionalProperties: false,
  },
} as const

export const BRAINSTORM_TASK = {
  en: 'Brainstorm for the writer: {x}. Give four to eight distinct ideas, each with a short title, one or two sentences, and its kind: scene (a scene or chapter for the outline), beat (a moment inside the scene being written), character, place, thing (an object or artefact), note (a premise, theme, angle or research lead) or passage (a line or bit of text to write).',
  fr: 'Propose des idées à l’auteur : {x}. Quatre à huit idées distinctes, chacune avec un titre court, une ou deux phrases, et son genre : scene (une scène ou un chapitre pour le plan), beat (un moment dans la scène en cours), character (personnage), place (lieu), thing (objet), note (une prémisse, un thème, un angle ou une piste de recherche) ou passage (une phrase ou un bout de texte à écrire).',
  de: 'Sammle Ideen für die Autorin oder den Autor: {x}. Vier bis acht verschiedene Ideen, jede mit einem kurzen Titel, ein oder zwei Sätzen und ihrer Art: scene (eine Szene oder ein Kapitel für die Gliederung), beat (ein Moment in der Szene, an der gerade geschrieben wird), character (Figur), place (Ort), thing (Gegenstand), note (eine Prämisse, ein Thema, ein Blickwinkel oder eine Spur für die Recherche) oder passage (ein Satz oder ein Stück Text zum Schreiben).',
  es: 'Propón ideas para quien escribe: {x}. De cuatro a ocho ideas distintas, cada una con un título corto, una o dos frases y su tipo: scene (una escena o un capítulo para el esquema), beat (un momento dentro de la escena en curso), character (personaje), place (lugar), thing (objeto), note (una premisa, un tema, un enfoque o una pista de investigación) o passage (una frase o un fragmento de texto para escribir).',
  hi: 'लेखक के लिए विचार सुझाएँ: {x}। चार से आठ अलग-अलग विचार दें, हर एक के साथ एक छोटा शीर्षक, एक या दो वाक्य और उसका प्रकार: scene (रूपरेखा के लिए एक दृश्य या अध्याय), beat (लिखे जा रहे दृश्य के भीतर एक पल), character (पात्र), place (स्थान), thing (कोई वस्तु या चीज़), note (कोई मूल विचार, थीम, नज़रिया या शोध का सुराग) या passage (लिखने के लिए एक पंक्ति या टेक्स्ट का अंश)।',
  ja: '書き手のためにアイデアを出してください：{x}。異なるアイデアを4〜8個、それぞれ短いタイトル、1〜2文の説明、種類を付けて挙げてください。種類はscene（アウトラインに入れるシーンまたは章）、beat（執筆中のシーンの中のひとつの場面）、character（登場人物）、place（場所）、thing（物や道具）、note（前提、テーマ、切り口、リサーチの手がかり）、passage（書くための一文や文章の断片）のいずれかです。',
}

/** What the writer's view asks of a brainstorm, unless they say otherwise. */
export const BRAINSTORM_VIEW: Record<
  'board' | 'write' | 'world',
  Record<'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja', string>
> = {
  board: {
    en: 'The writer is on the outline: unless they ask for something else, every idea is a scene for it, in story order, and the text is its synopsis.',
    fr: 'L’auteur est sur le plan : sauf s’il demande autre chose, chaque idée est une scène pour ce plan, dans l’ordre du récit, et le texte en est le résumé.',
    de: 'Die Gliederung ist offen: Wenn nichts anderes gewünscht ist, ist jede Idee eine Szene dafür, in der Reihenfolge der Geschichte, und der Text ist ihre Zusammenfassung.',
    es: 'Quien escribe está en el esquema: salvo que pida otra cosa, cada idea es una escena para él, en el orden de la historia, y el texto es su sinopsis.',
    hi: 'लेखक रूपरेखा पर हैं: जब तक वे कुछ और न माँगें, हर विचार उसके लिए एक दृश्य है, कहानी के क्रम में, और टेक्स्ट उसका सारांश है।',
    ja: '書き手はアウトラインを開いています。ほかの指示がない限り、各アイデアはそのためのシーンとして物語の順に並べ、説明文はそのあらすじにします。',
  },
  write: {
    en: 'The writer is in a scene: beats and passages for it fit best, unless they ask for something else.',
    fr: 'L’auteur est dans une scène : des temps forts et des passages pour elle conviennent le mieux, sauf s’il demande autre chose.',
    de: 'Eine Szene ist offen: Beats und Passagen für sie passen am besten, wenn nichts anderes gewünscht ist.',
    es: 'Quien escribe está en una escena: los puntos clave y los pasajes para ella encajan mejor, salvo que pida otra cosa.',
    hi: 'लेखक एक दृश्य में हैं: जब तक वे कुछ और न माँगें, उस दृश्य के लिए बीट और अंश सबसे अच्छे रहेंगे।',
    ja: '書き手はシーンを執筆中です。ほかの指示がない限り、そのシーンのためのビートや文章が最適です。',
  },
  world: {
    en: 'The writer is in World: characters, places and things fit best, unless they ask for something else.',
    fr: 'L’auteur est dans le monde : personnages, lieux et objets conviennent le mieux, sauf s’il demande autre chose.',
    de: 'Die Welt ist offen: Figuren, Orte und Gegenstände passen am besten, wenn nichts anderes gewünscht ist.',
    es: 'Quien escribe está en el Mundo: personajes, lugares y objetos encajan mejor, salvo que pida otra cosa.',
    hi: 'लेखक कथा-संसार में हैं: जब तक वे कुछ और न माँगें, पात्र, स्थान और वस्तुएँ सबसे अच्छे रहेंगे।',
    ja: '書き手は世界観を開いています。ほかの指示がない限り、登場人物、場所、アイテムが最適です。',
  },
}

export type ChatCommand = 'compact' | 'new' | 'undo' | 'redo'
export const CHAT_COMMANDS: ChatCommand[] = ['new', 'compact', 'undo', 'redo']

/** Parses a chat command: "/compact keep Rousse" → compact + "keep Rousse". */
export function parseSlash(text: string): { action: ChatCommand; rest: string } | null {
  const m = /^\/(\w+)\s*([\s\S]*)$/.exec(text.trim())
  if (!m) return null
  const name = m[1]!.toLowerCase()
  const hit = CHAT_COMMANDS.find((a) => a === name)
  return hit ? { action: hit, rest: m[2]!.trim() } : null
}
