/**
 * The series bible (docs/export-styles): the World or Research as a formatted book for an editor, a
 * translator, a narrator or a co-author. The leads get a dossier each (portrait, facts, their part in
 * each book); everyone and everything else gets a compact card. "Facts as of book N" leaves out what
 * readers only learn later: entries first seen in a later book, and the values facts take after it.
 */
import { factAt, isPerBook } from '../world/facts'
import { KIND_FIELDS, type EntryKind } from '../world/kinds'
import { readLexicon, sortLexicon } from '../world/language'
import type { CastMember } from '../world/series'
import { LANGUAGE_TAGS } from '../translations'
import type { Entry, World } from '../world/world'
import type { Block, Book, Run, Section } from './ast'
import { bookString, uuidFrom } from './book'
import type { BibleAudience, BibleOptions } from './editions'
import type { CompileSettings } from './presets'
import type { Design } from './styles'

type Lang = 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'

/** One book of the series, for who appears where. */
export interface BibleBook {
  id: string
  title: string
  number: number
  cast: CastMember[]
}

export interface BibleInput {
  world: World
  options: BibleOptions
  /** The series' name, or the book's title for a standalone. */
  name: string
  author: string
  lang: Lang
  /** The series' books in reading order; one book for a standalone. */
  books: BibleBook[]
  settings: CompileSettings
  design?: Design
  now?: Date
}

/** Words the bible prints. */
const STR: Record<Lang, Record<string, string>> = {
  en: {
    bible: 'Series bible',
    bookBible: 'Story bible',
    'for.editor': 'For editors',
    'for.translator': 'For translators',
    'for.narrator': 'For narrators',
    'for.coauthor': 'For co-authors',
    asOf: 'As of book {n}: nothing readers learn later',
    leads: 'Leads',
    inBooks: 'In the books',
    relations: 'Relationships',
    notes: 'Notes',
    timeline: 'Timeline',
    styleSheet: 'Style sheet',
    glossary: 'Glossary',
    voices: 'Voices and names',
    term: 'Term',
    kind: 'Kind',
    note: 'Note',
    name: 'Name',
    say: 'Say it',
    voice: 'Voice',
    dictionary: '{name}: dictionary',
    word: 'Word',
    pos: 'Part of speech',
    meaning: 'Meaning',
    loanword: '{name} word',
    'role.lead': 'lead',
    'role.supporting': 'supporting',
    'role.mentioned': 'mentioned',
    'role.new': 'first appears',
    'style.invented': 'invented word',
    'style.spelling': 'spelling',
    'style.capitals': 'capitals',
    'style.fixed': 'fixed phrase',
    'kind.character': 'Characters',
    'kind.place': 'Places',
    'kind.group': 'Groups',
    'kind.item': 'Items',
    'kind.lore': 'Lore',
    'kind.event': 'Events',
    'kind.secret': 'Secrets',
    'kind.person': 'People',
    'kind.organisation': 'Organisations',
    'kind.idea': 'Ideas',
    'kind.source': 'Sources',
    'kind.claim': 'Claims',
    'kind.custom': 'Other entries',
    'one.character': 'character',
    'one.place': 'place',
    'one.group': 'group',
    'one.item': 'item',
    'one.lore': 'lore',
    'one.event': 'event',
    'one.person': 'person',
    'one.organisation': 'organisation',
    'one.idea': 'idea',
    'one.secret': 'secret',
    'field.role': 'Role',
    'field.age': 'Age',
    'field.appearance': 'Appearance',
    'field.voice': 'Voice',
    'field.wants': 'Wants',
    'field.fears': 'Fears',
    'field.secrets': 'Secrets',
    'field.arc': 'Arc',
    'field.place_kind': 'Kind of place',
    'field.description': 'Description',
    'field.senses': 'Senses',
    'field.parent': 'Part of',
    'field.owner': 'Owner',
    'field.significance': 'Significance',
    'field.purpose': 'Purpose',
    'field.members': 'Members',
    'field.allies': 'Allies',
    'field.enemies': 'Enemies',
    'field.rule': 'Rule',
    'field.limits': 'Limits',
    'field.costs': 'Costs',
    'field.examples': 'Examples',
    'field.date': 'Date',
    'field.participants': 'Who',
    'field.consequences': 'Consequences',
    'field.statement': 'Statement',
    'field.truth': 'Truth',
    'field.about': 'About',
    'field.who': 'Who',
    'field.why': 'Why',
    'field.what': 'What',
    'field.part': 'Part',
    'field.definition': 'Definition',
    'field.pronunciation': 'Say it',
  },
  fr: {
    bible: 'Bible de la série',
    bookBible: 'Bible du livre',
    'for.editor': 'Pour l’édition',
    'for.translator': 'Pour la traduction',
    'for.narrator': 'Pour la narration audio',
    'for.coauthor': 'Pour les co-auteurs',
    asOf: 'État au tome {n} : rien de ce que les lecteurs apprennent ensuite',
    leads: 'Personnages principaux',
    inBooks: 'Dans les tomes',
    relations: 'Relations',
    notes: 'Notes',
    timeline: 'Chronologie',
    styleSheet: 'Feuille de style',
    glossary: 'Glossaire',
    voices: 'Voix et noms',
    term: 'Terme',
    kind: 'Type',
    note: 'Note',
    name: 'Nom',
    say: 'Prononciation',
    dictionary: '{name} : dictionnaire',
    word: 'Mot',
    pos: 'Nature',
    meaning: 'Sens',
    loanword: 'mot {name}',
    voice: 'Voix',
    'role.lead': 'principal',
    'role.supporting': 'secondaire',
    'role.mentioned': 'mentionné',
    'role.new': 'première apparition',
    'style.invented': 'mot inventé',
    'style.spelling': 'orthographe',
    'style.capitals': 'majuscules',
    'style.fixed': 'expression figée',
    'kind.character': 'Personnages',
    'kind.place': 'Lieux',
    'kind.group': 'Groupes',
    'kind.item': 'Objets',
    'kind.lore': 'Savoirs',
    'kind.event': 'Événements',
    'kind.secret': 'Secrets',
    'kind.person': 'Personnes',
    'kind.organisation': 'Organisations',
    'kind.idea': 'Idées',
    'kind.source': 'Sources',
    'kind.claim': 'Affirmations',
    'kind.custom': 'Autres fiches',
    'one.character': 'personnage',
    'one.place': 'lieu',
    'one.group': 'groupe',
    'one.item': 'objet',
    'one.lore': 'savoir',
    'one.event': 'événement',
    'one.person': 'personne',
    'one.organisation': 'organisation',
    'one.idea': 'idée',
    'one.secret': 'secret',
    'field.role': 'Rôle',
    'field.age': 'Âge',
    'field.appearance': 'Apparence',
    'field.voice': 'Voix',
    'field.wants': 'Désirs',
    'field.fears': 'Peurs',
    'field.secrets': 'Secrets',
    'field.arc': 'Arc',
    'field.place_kind': 'Type de lieu',
    'field.description': 'Description',
    'field.senses': 'Sensations',
    'field.parent': 'Fait partie de',
    'field.owner': 'Propriétaire',
    'field.significance': 'Importance',
    'field.purpose': 'But',
    'field.members': 'Membres',
    'field.allies': 'Alliés',
    'field.enemies': 'Ennemis',
    'field.rule': 'Règle',
    'field.limits': 'Limites',
    'field.costs': 'Coûts',
    'field.examples': 'Exemples',
    'field.date': 'Date',
    'field.participants': 'Qui',
    'field.consequences': 'Conséquences',
    'field.statement': 'Énoncé',
    'field.truth': 'Vérité',
    'field.about': 'À propos de',
    'field.who': 'Qui',
    'field.why': 'Pourquoi',
    'field.what': 'Quoi',
    'field.part': 'Rôle',
    'field.definition': 'Définition',
    'field.pronunciation': 'Prononciation',
  },
  de: {
    bible: 'Serienbibel',
    bookBible: 'Story-Bibel',
    'for.editor': 'Für das Lektorat',
    'for.translator': 'Für die Übersetzung',
    'for.narrator': 'Für die Hörbuchsprecher',
    'for.coauthor': 'Für Mitautoren',
    asOf: 'Stand Band {n}: nichts, was die Leser erst später erfahren',
    leads: 'Hauptfiguren',
    inBooks: 'In den Bänden',
    relations: 'Beziehungen',
    notes: 'Notizen',
    timeline: 'Zeitleiste',
    styleSheet: 'Stylesheet',
    glossary: 'Glossar',
    voices: 'Stimmen und Namen',
    term: 'Begriff',
    kind: 'Art',
    note: 'Notiz',
    name: 'Name',
    say: 'Aussprache',
    voice: 'Stimme',
    dictionary: '{name}: Wörterbuch',
    word: 'Wort',
    pos: 'Wortart',
    meaning: 'Bedeutung',
    loanword: 'Wort auf {name}',
    'role.lead': 'Hauptfigur',
    'role.supporting': 'Nebenfigur',
    'role.mentioned': 'erwähnt',
    'role.new': 'erster Auftritt',
    'style.invented': 'erfundenes Wort',
    'style.spelling': 'Schreibweise',
    'style.capitals': 'Großschreibung',
    'style.fixed': 'feste Wendung',
    'kind.character': 'Figuren',
    'kind.place': 'Orte',
    'kind.group': 'Gruppen',
    'kind.item': 'Gegenstände',
    'kind.lore': 'Wissen',
    'kind.event': 'Ereignisse',
    'kind.secret': 'Geheimnisse',
    'kind.person': 'Personen',
    'kind.organisation': 'Organisationen',
    'kind.idea': 'Ideen',
    'kind.source': 'Quellen',
    'kind.claim': 'Behauptungen',
    'kind.custom': 'Weitere Einträge',
    'one.character': 'Figur',
    'one.place': 'Ort',
    'one.group': 'Gruppe',
    'one.item': 'Gegenstand',
    'one.lore': 'Wissen',
    'one.event': 'Ereignis',
    'one.person': 'Person',
    'one.organisation': 'Organisation',
    'one.idea': 'Idee',
    'one.secret': 'Geheimnis',
    'field.role': 'Rolle',
    'field.age': 'Alter',
    'field.appearance': 'Aussehen',
    'field.voice': 'Stimme',
    'field.wants': 'Will',
    'field.fears': 'Ängste',
    'field.secrets': 'Geheimnisse',
    'field.arc': 'Entwicklung',
    'field.place_kind': 'Art des Ortes',
    'field.description': 'Beschreibung',
    'field.senses': 'Sinneseindrücke',
    'field.parent': 'Teil von',
    'field.owner': 'Besitzer',
    'field.significance': 'Bedeutung',
    'field.purpose': 'Zweck',
    'field.members': 'Mitglieder',
    'field.allies': 'Verbündete',
    'field.enemies': 'Feinde',
    'field.rule': 'Regel',
    'field.limits': 'Grenzen',
    'field.costs': 'Preis',
    'field.examples': 'Beispiele',
    'field.date': 'Datum',
    'field.participants': 'Wer',
    'field.consequences': 'Folgen',
    'field.statement': 'Aussage',
    'field.truth': 'Wahrheit',
    'field.about': 'Über',
    'field.who': 'Wer',
    'field.why': 'Warum',
    'field.what': 'Was',
    'field.part': 'Rolle',
    'field.definition': 'Definition',
    'field.pronunciation': 'Aussprache',
  },
  es: {
    bible: 'Biblia de la serie',
    bookBible: 'Biblia del libro',
    'for.editor': 'Para edición',
    'for.translator': 'Para traducción',
    'for.narrator': 'Para narración en audio',
    'for.coauthor': 'Para coautores',
    asOf: 'Hasta el volumen {n}: nada de lo que los lectores descubren después',
    leads: 'Protagonistas',
    inBooks: 'En los volúmenes',
    relations: 'Relaciones',
    notes: 'Notas',
    timeline: 'Cronología',
    styleSheet: 'Hoja de estilo',
    glossary: 'Glosario',
    voices: 'Voces y nombres',
    term: 'Término',
    kind: 'Tipo',
    note: 'Nota',
    name: 'Nombre',
    say: 'Pronunciación',
    voice: 'Voz',
    dictionary: '{name}: diccionario',
    word: 'Palabra',
    pos: 'Categoría gramatical',
    meaning: 'Significado',
    loanword: 'palabra en {name}',
    'role.lead': 'protagonista',
    'role.supporting': 'secundario',
    'role.mentioned': 'mencionado',
    'role.new': 'primera aparición',
    'style.invented': 'palabra inventada',
    'style.spelling': 'grafía',
    'style.capitals': 'mayúsculas',
    'style.fixed': 'expresión fija',
    'kind.character': 'Personajes',
    'kind.place': 'Lugares',
    'kind.group': 'Grupos',
    'kind.item': 'Objetos',
    'kind.lore': 'Saberes',
    'kind.event': 'Acontecimientos',
    'kind.secret': 'Secretos',
    'kind.person': 'Personas',
    'kind.organisation': 'Organizaciones',
    'kind.idea': 'Ideas',
    'kind.source': 'Fuentes',
    'kind.claim': 'Afirmaciones',
    'kind.custom': 'Otras fichas',
    'one.character': 'personaje',
    'one.place': 'lugar',
    'one.group': 'grupo',
    'one.item': 'objeto',
    'one.lore': 'saber',
    'one.event': 'acontecimiento',
    'one.person': 'persona',
    'one.organisation': 'organización',
    'one.idea': 'idea',
    'one.secret': 'secreto',
    'field.role': 'Papel',
    'field.age': 'Edad',
    'field.appearance': 'Aspecto',
    'field.voice': 'Voz',
    'field.wants': 'Deseos',
    'field.fears': 'Miedos',
    'field.secrets': 'Secretos',
    'field.arc': 'Arco',
    'field.place_kind': 'Tipo de lugar',
    'field.description': 'Descripción',
    'field.senses': 'Sensaciones',
    'field.parent': 'Forma parte de',
    'field.owner': 'Propietario',
    'field.significance': 'Importancia',
    'field.purpose': 'Propósito',
    'field.members': 'Miembros',
    'field.allies': 'Aliados',
    'field.enemies': 'Enemigos',
    'field.rule': 'Regla',
    'field.limits': 'Límites',
    'field.costs': 'Costes',
    'field.examples': 'Ejemplos',
    'field.date': 'Fecha',
    'field.participants': 'Quién',
    'field.consequences': 'Consecuencias',
    'field.statement': 'Enunciado',
    'field.truth': 'Verdad',
    'field.about': 'Sobre',
    'field.who': 'Quién',
    'field.why': 'Por qué',
    'field.what': 'Qué',
    'field.part': 'Papel',
    'field.definition': 'Definición',
    'field.pronunciation': 'Pronunciación',
  },
  hi: {
    bible: 'सीरीज़ बाइबल',
    bookBible: 'कहानी बाइबल',
    'for.editor': 'संपादकों के लिए',
    'for.translator': 'अनुवादकों के लिए',
    'for.narrator': 'ऑडियोबुक वाचकों के लिए',
    'for.coauthor': 'सह-लेखकों के लिए',
    asOf: 'किताब {n} तक: पाठक बाद में जो जानते हैं, वह इसमें नहीं है',
    leads: 'मुख्य पात्र',
    inBooks: 'किताबों में',
    relations: 'रिश्ते',
    notes: 'नोट',
    timeline: 'टाइमलाइन',
    styleSheet: 'स्टाइल शीट',
    glossary: 'शब्दावली',
    voices: 'आवाज़ें और नाम',
    term: 'शब्द',
    kind: 'प्रकार',
    note: 'नोट',
    name: 'नाम',
    say: 'उच्चारण',
    voice: 'आवाज़',
    dictionary: '{name}: शब्दकोश',
    word: 'शब्द',
    pos: 'शब्द-भेद',
    meaning: 'अर्थ',
    loanword: '{name} का शब्द',
    'role.lead': 'मुख्य',
    'role.supporting': 'सहायक',
    'role.mentioned': 'केवल उल्लेख',
    'role.new': 'पहली उपस्थिति',
    'style.invented': 'गढ़ा हुआ शब्द',
    'style.spelling': 'वर्तनी',
    'style.capitals': 'कैपिटल अक्षर',
    'style.fixed': 'तय वाक्यांश',
    'kind.character': 'पात्र',
    'kind.place': 'स्थान',
    'kind.group': 'समूह',
    'kind.item': 'वस्तुएँ',
    'kind.lore': 'लोर',
    'kind.event': 'घटनाएँ',
    'kind.secret': 'राज़',
    'kind.person': 'लोग',
    'kind.organisation': 'संगठन',
    'kind.idea': 'विचार',
    'kind.source': 'स्रोत',
    'kind.claim': 'दावे',
    'kind.custom': 'अन्य एंट्रियाँ',
    'one.character': 'पात्र',
    'one.place': 'स्थान',
    'one.group': 'समूह',
    'one.item': 'वस्तु',
    'one.lore': 'लोर',
    'one.event': 'घटना',
    'one.person': 'व्यक्ति',
    'one.organisation': 'संगठन',
    'one.idea': 'विचार',
    'one.secret': 'राज़',
    'field.role': 'भूमिका',
    'field.age': 'उम्र',
    'field.appearance': 'रूप-रंग',
    'field.voice': 'आवाज़',
    'field.wants': 'चाहत',
    'field.fears': 'डर',
    'field.secrets': 'राज़',
    'field.arc': 'विकास-क्रम',
    'field.place_kind': 'स्थान का प्रकार',
    'field.description': 'विवरण',
    'field.senses': 'इंद्रिय-अनुभव',
    'field.parent': 'किसका हिस्सा',
    'field.owner': 'मालिक',
    'field.significance': 'महत्व',
    'field.purpose': 'उद्देश्य',
    'field.members': 'सदस्य',
    'field.allies': 'सहयोगी',
    'field.enemies': 'दुश्मन',
    'field.rule': 'नियम',
    'field.limits': 'सीमाएँ',
    'field.costs': 'कीमत',
    'field.examples': 'उदाहरण',
    'field.date': 'तारीख़',
    'field.participants': 'कौन',
    'field.consequences': 'नतीजे',
    'field.statement': 'कथन',
    'field.truth': 'सच',
    'field.about': 'किसके बारे में',
    'field.who': 'कौन',
    'field.why': 'क्यों',
    'field.what': 'क्या',
    'field.part': 'भूमिका',
    'field.definition': 'परिभाषा',
    'field.pronunciation': 'उच्चारण',
  },
  ja: {
    bible: 'シリーズ設定資料',
    bookBible: '作品設定資料',
    'for.editor': '編集者向け',
    'for.translator': '翻訳者向け',
    'for.narrator': '朗読者向け',
    'for.coauthor': '共著者向け',
    asOf: '第{n}巻時点：読者が後で知ることは含みません',
    leads: '主要人物',
    inBooks: '各巻での役割',
    relations: '人間関係',
    notes: 'メモ',
    timeline: 'タイムライン',
    styleSheet: '表記ルール',
    glossary: '用語集',
    voices: '声と名前',
    term: '用語',
    kind: '種類',
    note: 'メモ',
    name: '名前',
    say: '読み方',
    voice: '声',
    dictionary: '{name}：辞書',
    word: '単語',
    pos: '品詞',
    meaning: '意味',
    loanword: '{name}の言葉',
    'role.lead': '主要人物',
    'role.supporting': '脇役',
    'role.mentioned': '言及のみ',
    'role.new': '初登場',
    'style.invented': '造語',
    'style.spelling': '表記',
    'style.capitals': '大文字',
    'style.fixed': '定型句',
    'kind.character': '登場人物',
    'kind.place': '場所',
    'kind.group': 'グループ',
    'kind.item': 'アイテム',
    'kind.lore': '伝承',
    'kind.event': '出来事',
    'kind.secret': '秘密',
    'kind.person': '人物',
    'kind.organisation': '組織',
    'kind.idea': 'アイデア',
    'kind.source': '出典',
    'kind.claim': '主張',
    'kind.custom': 'その他の項目',
    'one.character': '登場人物',
    'one.place': '場所',
    'one.group': 'グループ',
    'one.item': 'アイテム',
    'one.lore': '伝承',
    'one.event': '出来事',
    'one.person': '人物',
    'one.organisation': '組織',
    'one.idea': 'アイデア',
    'one.secret': '秘密',
    'field.role': '役割',
    'field.age': '年齢',
    'field.appearance': '外見',
    'field.voice': '話し方',
    'field.wants': '望み',
    'field.fears': '恐れ',
    'field.secrets': '秘密',
    'field.arc': '変化の軌跡',
    'field.place_kind': '場所の種類',
    'field.description': '説明',
    'field.senses': '五感',
    'field.parent': '所属',
    'field.owner': '所有者',
    'field.significance': '意味',
    'field.purpose': '目的',
    'field.members': 'メンバー',
    'field.allies': '味方',
    'field.enemies': '敵',
    'field.rule': 'ルール',
    'field.limits': '限界',
    'field.costs': '代償',
    'field.examples': '例',
    'field.date': '日付',
    'field.participants': '関係者',
    'field.consequences': '結果',
    'field.statement': '内容',
    'field.truth': '真相',
    'field.about': '対象',
    'field.who': '誰',
    'field.why': 'なぜ',
    'field.what': '何',
    'field.part': '役割',
    'field.definition': '定義',
    'field.pronunciation': '読み方',
  },
}

const str = (lang: Lang, k: string, vars: Record<string, string | number> = {}) => {
  let s = STR[lang][k] ?? STR.en[k] ?? k
  for (const [a, b] of Object.entries(vars)) s = s.replaceAll(`{${a}}`, String(b))
  return s
}

/** `[[Name|shown]]` and `[[Name]]` as plain names. */
const unlink = (s: string) => s.replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_m, a, b) => b ?? a)

/** A field's value as text, as of the book (a per-book map keeps the value that holds then). */
function valueText(v: unknown, asOf: number | null): string {
  const at = factAt(v, asOf).value
  if (at === null || at === undefined) return ''
  if (Array.isArray(at))
    return at
      .map((x) => valueText(x, asOf))
      .filter(Boolean)
      .join(', ')
  if (typeof at === 'object') return isPerBook(at) ? '' : ''
  return unlink(String(at)).trim()
}

const p = (runs: Run[], first = true): Block => ({ t: 'p', runs, first })
/** A run-in head: "Age. ", in Hindi "उम्र: " (a danda would end a sentence), in Japanese 「年齢：」. */
const head = (lang: Lang, name: string) =>
  lang === 'ja' ? `${name}：` : lang === 'hi' ? `${name}: ` : `${name}. `
/** Between the items of a list: Japanese takes 、 and no space. */
const comma = (lang: Lang) => (lang === 'ja' ? '、' : ', ')
const label = (lang: Lang, name: string, text: string): Block =>
  p([{ text: head(lang, name), strong: true }, { text }])

/** The books an entry is in, by name or alias, from each book's cast. */
function appearances(e: Entry, books: BibleBook[]) {
  const names = [e.name, ...e.aliases].map((n) => n.toLowerCase())
  return books.flatMap((b) => {
    const c = b.cast.find((m) => names.includes(m.entry.toLowerCase()))
    return c ? [{ book: b, role: c.role }] : []
  })
}

/** Builds the bible as a book, for any format the compile writes. */
export function buildBible(i: BibleInput): Book {
  const { world, options: o, lang } = i
  const asOf = o.asOf
  const now = i.now ?? new Date()
  const series = i.books.length > 1
  const sections: Section[] = []
  let sid = 0
  const add = (sec: Omit<Section, 'id' | 'notes'>) => {
    const x = { notes: [], ...sec, id: `s${++sid}` } as Section
    sections.push(x)
    return x
  }
  const visible = (b: BibleBook) => asOf === null || b.number <= asOf
  const known = i.books.filter(visible)
  /** Left out: entries first seen in a book after `asOf`. Entries no cast names stay. */
  const shown = (e: Entry) => {
    if (asOf === null) return true
    const where = appearances(e, i.books)
    return !where.length || where.some((w) => visible(w.book))
  }
  const kinds = o.kinds.filter((k) => k !== 'secret' || o.secrets)
  const entries = world
    .list()
    .filter((e) => kinds.includes(e.kind) && e.include !== 'never' && shown(e))

  // Front: title page, contents.
  const audience = (a: BibleAudience) => str(lang, `for.${a}`)
  const subtitle = str(lang, series ? 'bible' : 'bookBible')
  add({
    kind: 'title',
    role: 'front',
    blocks: [
      { t: 'space', lines: 6 },
      { t: 'center', runs: [{ text: i.name }], size: 'title' },
      { t: 'center', runs: [{ text: subtitle }], size: 'subtitle' },
      { t: 'space', lines: 3 },
      ...(i.author ? [{ t: 'center', runs: [{ text: i.author }], size: 'large' } as Block] : []),
      { t: 'space', lines: 2 },
      { t: 'center', runs: [{ text: audience(o.audience) }], size: 'small' },
      ...(asOf !== null && series
        ? [
            {
              t: 'center',
              runs: [{ text: str(lang, 'asOf', { n: asOf }) }],
              size: 'small',
            } as Block,
          ]
        : []),
    ],
  })
  const toc = i.settings.front.toc
    ? add({ kind: 'toc', role: 'front', title: bookString(lang, 'contents'), blocks: [] })
    : null

  const fieldsOf = (e: Entry): Block[] => {
    const out: Block[] = []
    const keys = [...(KIND_FIELDS[e.kind] ?? []).map((f) => f.key)]
    if (o.sections.includes('voices') && !keys.includes('pronunciation'))
      keys.unshift('pronunciation')
    for (const k of keys) {
      if (k === 'secrets' && !o.secrets) continue
      const text = valueText(e.data[k], asOf)
      if (text) out.push(label(lang, str(lang, `field.${k}`), text))
    }
    return out
  }
  const relationsOf = (e: Entry): Block[] => {
    if (!o.sections.includes('relations')) return []
    const bookNo = (pos: string | undefined) => {
      const id = pos?.startsWith('book:') ? pos.slice(5) : null
      return id ? i.books.find((b) => b.id === id)?.number : undefined
    }
    const rels = e.relations.filter((r) => {
      const from = bookNo(r.from)
      const until = bookNo(r.until)
      if (asOf !== null && from !== undefined && from > asOf) return false
      if (asOf !== null && until !== undefined && until <= asOf) return false
      return world.find(unlink(r.to)) ? shown(world.find(unlink(r.to))!) : true
    })
    if (!rels.length) return []
    return [
      p([
        { text: head(lang, str(lang, 'relations')), strong: true },
        { text: rels.map((r) => `${unlink(r.to)} (${r.kind})`).join(comma(lang)) },
      ]),
    ]
  }
  const inBooks = (e: Entry): Block[] => {
    const where = appearances(e, known)
    if (!series || !where.length) return []
    return [
      p([
        { text: head(lang, str(lang, 'inBooks')), strong: true },
        {
          text: where
            .map((w) => `${w.book.title} (${str(lang, `role.${w.role}`)})`)
            .join(comma(lang)),
        },
      ]),
    ]
  }
  const image = (e: Entry): Block[] => {
    const src = o.sections.includes('images')
      ? e.media.find((m) => /\.(png|jpe?g|gif)$/i.test(m))
      : undefined
    return src ? [{ t: 'image', src: `world:${src}`, alt: e.name, caption: [], width: 40 }] : []
  }
  const notes = (e: Entry): Block[] =>
    (o.audience === 'editor' || o.audience === 'coauthor') && e.body.trim()
      ? [
          p([
            { text: head(lang, str(lang, 'notes')), strong: true },
            { text: unlink(e.body.trim()).replace(/\s*\n+\s*/g, ' ') },
          ]),
        ]
      : []

  // Dossiers: a page for each lead.
  const isLead = (e: Entry) =>
    e.kind === 'character' &&
    (series
      ? appearances(e, known).some((w) => w.role === 'lead')
      : appearances(e, i.books).some((w) => w.role === 'lead') ||
        /lead|protagon|principal/i.test(valueText(e.data.role, asOf)))
  const leads = entries.filter(isLead)
  for (const e of leads) {
    const role = valueText(e.data.role, asOf)
    add({
      kind: 'entry',
      role: 'body',
      title: e.name,
      toc: e.name,
      blocks: [
        ...image(e),
        ...(role ? [{ t: 'center', runs: [{ text: role, em: true }] } as Block] : []),
        ...(e.aliases.length
          ? [{ t: 'center', runs: [{ text: e.aliases.join(' · ') }], size: 'small' } as Block]
          : []),
        { t: 'space', lines: 1 },
        ...fieldsOf(e),
        ...inBooks(e),
        ...relationsOf(e),
        ...notes(e),
      ],
    })
  }

  // Cards: everyone and everything else, by kind.
  const rest = entries.filter((e) => !leads.includes(e) && e.kind !== 'calendar')
  for (const kind of kinds) {
    const list = rest.filter((e) => e.kind === kind)
    if (!list.length) continue
    const blocks: Block[] = []
    for (const e of list) {
      const first = fieldsOf(e).slice(0, o.audience === 'coauthor' ? 99 : 3)
      blocks.push(
        { t: 'h', level: 1, runs: [{ text: e.name }] },
        ...(e.aliases.length ? [p([{ text: e.aliases.join(' · '), em: true }])] : []),
        ...first,
        ...inBooks(e),
        ...relationsOf(e),
      )
    }
    const title = str(lang, `kind.${kind}`)
    add({ kind: 'entry', role: 'body', title, toc: title, blocks })
  }

  // Timeline: events by date.
  if (o.sections.includes('timeline')) {
    const events = world
      .list('event')
      .filter(shown)
      .map((e) => ({ e, date: valueText(e.data.date, asOf) }))
      .sort((a, b) => a.date.localeCompare(b.date, undefined, { numeric: true }))
    if (events.length) {
      const title = str(lang, 'timeline')
      add({
        kind: 'entry',
        role: 'back',
        title,
        toc: title,
        blocks: events.map(({ e, date }) =>
          p([
            ...(date ? [{ text: `${date} `, strong: true }] : []),
            { text: e.name },
            ...(valueText(e.data.consequences, asOf)
              ? [{ text: `: ${valueText(e.data.consequences, asOf)}` }]
              : []),
          ]),
        ),
      })
    }
  }

  // Words: the style sheet, a glossary for translators, names to say for narrators.
  const rules = world.style ?? []
  // Invented languages: their words used in the prose join the style sheet and the glossary, and
  // each language has its dictionary.
  const languages = world.list('language').filter((e) => e.include !== 'never' && shown(e))
  const loans = languages.flatMap((e) =>
    readLexicon(e.data)
      .filter((w) => w.loan)
      .map((w) => ({
        term: w.word,
        kind: str(lang, 'loanword', { name: e.name }),
        note: w.meaning ?? '',
      })),
  )
  if (o.sections.includes('styleSheet') && (rules.length || loans.length)) {
    const title = str(lang, 'styleSheet')
    add({
      kind: 'entry',
      role: 'back',
      title,
      toc: title,
      blocks: [
        {
          t: 'table',
          align: [null, null, null],
          head: [
            [{ text: str(lang, 'term') }],
            [{ text: str(lang, 'kind') }],
            [{ text: str(lang, 'note') }],
          ],
          rows: [
            ...rules.map((r) => [
              [{ text: r.word }],
              [{ text: str(lang, `style.${r.kind}`) }],
              [{ text: r.note ?? '' }],
            ]),
            ...loans.map((x) => [[{ text: x.term }], [{ text: x.kind }], [{ text: x.note }]]),
          ],
        },
      ],
    })
  }
  if (o.sections.includes('glossary')) {
    const terms = [
      ...rules
        .filter((r) => r.kind === 'invented')
        .map((r) => ({ term: r.word, kind: str(lang, 'style.invented'), note: r.note ?? '' })),
      ...loans,
      ...entries
        .filter((e) => e.kind !== 'character')
        .map((e) => ({
          term: e.name,
          kind: str(lang, `one.${e.kind}`),
          note: [
            e.aliases.join(', '),
            fieldsOf(e).length
              ? valueText(e.data.description ?? e.data.definition ?? e.data.rule, asOf)
              : '',
          ]
            .filter(Boolean)
            .join(' · '),
        })),
    ].sort((a, b) => a.term.localeCompare(b.term))
    if (terms.length) {
      const title = str(lang, 'glossary')
      add({
        kind: 'entry',
        role: 'back',
        title,
        toc: title,
        blocks: [
          {
            t: 'table',
            align: [null, null, null],
            head: [
              [{ text: str(lang, 'term') }],
              [{ text: str(lang, 'kind') }],
              [{ text: str(lang, 'note') }],
            ],
            rows: terms.map((x) => [[{ text: x.term }], [{ text: x.kind }], [{ text: x.note }]]),
          },
        ],
      })
    }
  }
  if (o.sections.includes('glossary') || o.sections.includes('voices'))
    for (const e of languages) {
      const words = sortLexicon(readLexicon(e.data))
      if (!words.length) continue
      const title = str(lang, 'dictionary', { name: e.name })
      add({
        kind: 'entry',
        role: 'back',
        title,
        toc: title,
        blocks: [
          {
            t: 'table',
            align: [null, null, null, null],
            head: [
              [{ text: str(lang, 'word') }],
              [{ text: str(lang, 'pos') }],
              [{ text: str(lang, 'meaning') }],
              [{ text: str(lang, 'say') }],
            ],
            rows: words.map((w) => [
              [{ text: w.word, strong: true }],
              [{ text: w.pos ?? '', em: true }],
              [{ text: w.meaning ?? '' }],
              [{ text: w.say ?? '' }],
            ]),
          },
        ],
      })
    }
  if (o.sections.includes('voices')) {
    const people = entries.filter((e) => e.kind === 'character' || e.kind === 'place')
    if (people.length) {
      const title = str(lang, 'voices')
      add({
        kind: 'entry',
        role: 'back',
        title,
        toc: title,
        blocks: [
          {
            t: 'table',
            align: [null, null, null],
            head: [
              [{ text: str(lang, 'name') }],
              [{ text: str(lang, 'say') }],
              [{ text: str(lang, 'voice') }],
            ],
            rows: people.map((e) => [
              [{ text: e.name }],
              [{ text: valueText(e.data.pronunciation, asOf) }],
              [{ text: valueText(e.data.voice, asOf) }],
            ]),
          },
        ],
      })
    }
  }

  const tocAt = toc ?? null
  if (tocAt)
    tocAt.blocks = sections
      .filter((x) => x.toc && x !== tocAt)
      .map((x) => ({ t: 'p', runs: [{ text: x.toc! }], first: true }) as Block)

  const year = String(now.getFullYear())
  return {
    meta: {
      title: `${i.name}: ${subtitle}`,
      author: i.author,
      authorSort: i.author,
      copyright: i.author,
      language: lang,
      tag: LANGUAGE_TAGS[lang],
      identifier: `urn:uuid:${uuidFrom(`bible:${i.name}:${o.audience}:${asOf ?? 'all'}`)}`,
      year,
      modified: now.toISOString().replace(/\.\d+Z$/, 'Z'),
    },
    sections,
    notes: 'chapter',
    ...(i.design ? { design: i.design } : {}),
  }
}

/** The kinds a bible can take, for a World or a Research. */
export const BIBLE_KINDS: Record<'World' | 'Research', EntryKind[]> = {
  World: ['character', 'place', 'group', 'item', 'lore', 'event', 'secret'],
  Research: ['character', 'group', 'place', 'idea', 'event', 'source', 'claim'],
}
