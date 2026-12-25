import { SPOT_KINDS, trashAside, type SpotKind, type VaultFs } from '@shiro/core'
import type { ReaderPersona } from './manuscript'

/**
 * Reader personas for the manuscript report: who reads along with the editor, each in their own
 * voice, reporting what a human beta reader would (where they stop, what they loved, what they
 * did not believe). Shiro ships four; a writer makes their own, kept with the book as Markdown in
 * `.shiro/readers/<id>.md`, so a persona can be shared like a skill:
 *
 *     ---
 *     name: Harbour pilot
 *     signals: [plot, continuity, stopped]
 *     ---
 *     I have taken boats into this kind of harbour for thirty years…
 */

export const READERS_DIR = '.shiro/readers'

type Lang = 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'

interface BuiltIn {
  id: string
  signals: SpotKind[]
  text: Record<Lang, { name: string; brief: string }>
}

const BUILT_INS: BuiltIn[] = [
  {
    id: 'emotional',
    signals: ['loved', 'slow', 'stopped', 'character'],
    text: {
      en: {
        name: 'Emotional reader',
        brief:
          'I read for feeling. I notice where a scene moved me and where it left me cold, whether I care what happens to these people, and where the book asked me to feel something it had not earned.',
      },
      fr: {
        name: 'Lecteur sensible',
        brief:
          'Je lis pour ressentir. Je remarque où une scène m’a ému et où elle m’a laissé froid, si je tiens à ces personnages, et où le livre me demande une émotion qu’il n’a pas méritée.',
      },
      de: {
        name: 'Gefühlsleserin',
        brief:
          'Ich lese, um zu fühlen. Ich merke, wo mich eine Szene berührt und wo sie mich kalt lässt, ob mir diese Menschen etwas bedeuten und wo das Buch ein Gefühl verlangt, das es nicht verdient hat.',
      },
      es: {
        name: 'Lectora emocional',
        brief:
          'Leo para sentir. Noto dónde una escena me conmovió y dónde me dejó fría, si me importan estas personas y dónde el libro me pide una emoción que no se ha ganado.',
      },
      hi: {
        name: 'भावुक पाठिका',
        brief:
          'मैं महसूस करने के लिए पढ़ती हूँ। मैं देखती हूँ कि कौन-सा दृश्य मुझे छू गया और कौन-सा मुझे ठंडा छोड़ गया, क्या मुझे इन लोगों की परवाह है, और कहाँ किताब मुझसे ऐसी भावना माँगती है जो उसने कमाई नहीं है।',
      },
      ja: {
        name: '感情で読む読者',
        brief:
          '私は心で読みます。どのシーンに心を動かされ、どこで冷めたのか、この人たちの行く末が気になるかどうか、そして作品がまだ積み上げていない感情をどこで求めてくるのかに気づきます。',
      },
    },
  },
  {
    id: 'structure',
    signals: ['slow', 'confusing', 'plot', 'stopped'],
    text: {
      en: {
        name: 'Structure reader',
        brief:
          'I read for shape. I notice scenes that do not turn anything, turning points that come too late or too early, chapters that repeat what I already know, and threads that are dropped.',
      },
      fr: {
        name: 'Lecteur de structure',
        brief:
          'Je lis pour la forme. Je remarque les scènes qui ne font rien basculer, les tournants trop tôt ou trop tard, les chapitres qui répètent ce que je sais déjà et les fils abandonnés.',
      },
      de: {
        name: 'Strukturleser',
        brief:
          'Ich lese auf die Form hin. Ich merke Szenen, die nichts wenden, Wendepunkte, die zu spät oder zu früh kommen, Kapitel, die Bekanntes wiederholen, und fallen gelassene Fäden.',
      },
      es: {
        name: 'Lector de estructura',
        brief:
          'Leo buscando la forma. Noto las escenas que no giran nada, los puntos de giro que llegan tarde o pronto, los capítulos que repiten lo que ya sé y los hilos que se abandonan.',
      },
      hi: {
        name: 'संरचना पाठक',
        brief:
          'मैं बनावट के लिए पढ़ता हूँ। मैं ऐसे दृश्य देखता हूँ जो कुछ नहीं बदलते, ऐसे मोड़ जो बहुत देर से या बहुत जल्दी आते हैं, ऐसे अध्याय जो वही दोहराते हैं जो मैं पहले से जानता हूँ, और ऐसे धागे जो बीच में छूट जाते हैं।',
      },
      ja: {
        name: '構成を読む読者',
        brief:
          '私は形を見て読みます。何も転換しないシーン、遅すぎたり早すぎたりする転換点、すでに知っていることを繰り返す章、途中で放り出された筋に気づきます。',
      },
    },
  },
  {
    id: 'plausibility',
    signals: ['continuity', 'confusing', 'plot', 'stopped'],
    text: {
      en: {
        name: 'Plausibility reader',
        brief:
          'I read for belief. I notice coincidences that do too much work, choices out of character, facts that do not fit what came before, and the moment I stop believing the story.',
      },
      fr: {
        name: 'Lecteur de vraisemblance',
        brief:
          'Je lis pour y croire. Je remarque les coïncidences trop commodes, les choix qui ne ressemblent pas aux personnages, les faits qui contredisent ce qui précède et le moment où je cesse d’y croire.',
      },
      de: {
        name: 'Plausibilitätsleser',
        brief:
          'Ich lese, um zu glauben. Ich merke Zufälle, die zu viel tragen, Entscheidungen, die nicht zur Figur passen, Fakten, die dem Vorigen widersprechen, und den Moment, in dem ich der Geschichte nicht mehr glaube.',
      },
      es: {
        name: 'Lector de verosimilitud',
        brief:
          'Leo para creer. Noto las casualidades que hacen demasiado trabajo, las decisiones que no encajan con el personaje, los hechos que contradicen lo anterior y el momento en que dejo de creer la historia.',
      },
      hi: {
        name: 'विश्वसनीयता पाठक',
        brief:
          'मैं यक़ीन करने के लिए पढ़ता हूँ। मैं ऐसे संयोग देखता हूँ जिन पर ज़रूरत से ज़्यादा बोझ है, ऐसे फ़ैसले जो पात्र से मेल नहीं खाते, ऐसे तथ्य जो पहले कही बातों से नहीं जुड़ते, और वह पल जब मैं कहानी पर यक़ीन करना छोड़ देता हूँ।',
      },
      ja: {
        name: 'リアリティを読む読者',
        brief:
          '私は信じられるかどうかで読みます。都合がよすぎる偶然、人物らしくない選択、それまでの内容と食い違う事実、そして物語を信じられなくなった瞬間に気づきます。',
      },
    },
  },
  {
    id: 'genre',
    signals: ['loved', 'slow', 'plot', 'stopped'],
    text: {
      en: {
        name: 'Genre fan',
        brief:
          'I read a lot of books like this one and know what I came for. I notice where it gives me what the genre promises, where it cheats, and where I have seen it done better.',
      },
      fr: {
        name: 'Fan du genre',
        brief:
          'Je lis beaucoup de livres comme celui-ci et je sais ce que je viens chercher. Je remarque où il tient la promesse du genre, où il triche et où je l’ai vu mieux fait.',
      },
      de: {
        name: 'Genrefan',
        brief:
          'Ich lese viele Bücher wie dieses und weiß, wofür ich komme. Ich merke, wo es hält, was das Genre verspricht, wo es schummelt und wo ich es schon besser gesehen habe.',
      },
      es: {
        name: 'Fan del género',
        brief:
          'Leo muchos libros como este y sé a qué vengo. Noto dónde cumple lo que el género promete, dónde hace trampa y dónde lo he visto mejor hecho.',
      },
      hi: {
        name: 'विधा का प्रशंसक',
        brief:
          'मैं इस तरह की बहुत-सी किताबें पढ़ता हूँ और जानता हूँ कि मैं किसलिए आया हूँ। मैं देखता हूँ कि यह कहाँ विधा का वादा निभाती है, कहाँ धोखा देती है, और कहाँ मैंने इसे इससे बेहतर होते देखा है।',
      },
      ja: {
        name: 'ジャンルのファン',
        brief:
          'この手の本をたくさん読んでいるので、何を求めて読むのかはわかっています。ジャンルが約束するものをどこで届けてくれるか、どこでごまかしているか、どこならもっとうまくやった本を見たことがあるかに気づきます。',
      },
    },
  },
]

/** Shiro's own readers, in the book's language; the genre fan knows the book's genre. */
export function builtinReaders(lang: Lang, genre?: string | null): ReaderPersona[] {
  return BUILT_INS.map((r) => {
    const t = r.text[lang]
    const brief =
      r.id === 'genre' && genre
        ? lang === 'ja'
          ? `${t.brief}（${genre}）`
          : `${t.brief} (${genre})`
        : t.brief
    return {
      id: r.id,
      name: genre && r.id === 'genre' ? `${t.name} · ${genre}` : t.name,
      brief,
      signals: r.signals,
    }
  })
}

export const BUILTIN_READER_IDS = BUILT_INS.map((r) => r.id)

const ID = /^[a-z][a-z0-9-]{0,39}$/

/** A persona from its Markdown file, or null when it has no name or no brief. */
export function parseReader(id: string, md: string): ReaderPersona | null {
  if (!ID.test(id)) return null
  const m = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(md.replace(/\r\n/g, '\n'))
  const head = m ? m[1]! : ''
  const brief = (m ? m[2]! : md).trim()
  const name = /^name:\s*(.+)$/m
    .exec(head)?.[1]
    ?.trim()
    .replace(/^['"]|['"]$/g, '')
  const raw = /^signals:\s*\[(.*)\]$/m.exec(head)?.[1] ?? ''
  const signals = raw
    .split(',')
    .map((s) => s.trim().replace(/^['"]|['"]$/g, ''))
    .filter((s): s is SpotKind => (SPOT_KINDS as readonly string[]).includes(s))
  if (!name || !brief) return null
  return { id, name, brief, ...(signals.length ? { signals } : {}) }
}

/** A persona as its Markdown file. */
export function readerFile(r: ReaderPersona): string {
  const signals = r.signals?.length ? `\nsignals: [${r.signals.join(', ')}]` : ''
  return `---\nname: ${r.name.replace(/\n/g, ' ')}${signals}\n---\n\n${r.brief.trim()}\n`
}

/** A free id for a new persona, from its name. */
export function readerId(name: string, taken: Iterable<string>): string {
  const base =
    name
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .replace(/^[^a-z]+/, '')
      .slice(0, 32) || 'reader'
  const used = new Set([...taken, ...BUILTIN_READER_IDS])
  if (!used.has(base)) return base
  for (let i = 2; ; i++) if (!used.has(`${base}-${i}`)) return `${base}-${i}`
}

/** The book's own personas, from `.shiro/readers/`. */
export async function projectReaders(fs: VaultFs): Promise<ReaderPersona[]> {
  if (!(await fs.exists(READERS_DIR))) return []
  const out: ReaderPersona[] = []
  for (const e of await fs.list(READERS_DIR)) {
    if (!e.name.endsWith('.md')) continue
    try {
      const r = parseReader(e.name.slice(0, -3), await fs.read(`${READERS_DIR}/${e.name}`))
      if (r) out.push(r)
    } catch {
      // A file that cannot be read is left out, as a broken skill is.
    }
  }
  return out.sort((a, b) => a.name.localeCompare(b.name))
}

export async function saveProjectReader(fs: VaultFs, r: ReaderPersona): Promise<void> {
  if (!(await fs.exists(READERS_DIR))) await fs.mkdir(READERS_DIR)
  await fs.write(`${READERS_DIR}/${r.id}.md`, readerFile(r))
}

/** Deletes one of the book's readers: into the trash, like any file the writer made. */
export async function removeProjectReader(fs: VaultFs, id: string): Promise<void> {
  await trashAside(fs, `${READERS_DIR}/${id}.md`, 'deleted')
}
