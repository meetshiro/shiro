import type { LabelColor } from './meta'
import type { BinderNode, ProjectFile, Vault } from './vault/vault'

// Revision passes: named, ordered passes over the book (structure, scene, line, proof), each with
// its own checklist and colour. The definitions live in `.shiro/project.json`; where each scene
// stands in each pass lives in its front matter (`passes:`), so the state travels with the file.
// Text changed during a pass is coloured from `.shiro/revisions/` (see revisions.ts), never in the
// Markdown.

/** Where a pass is in the book: one pass at most is active, the one Revise writes in. */
export type PassState = 'todo' | 'active' | 'paused' | 'done'

/** Where a scene is in one pass. */
export type SceneStep = 'todo' | 'doing' | 'done' | 'skip'
export const SCENE_STEPS: readonly SceneStep[] = ['todo', 'doing', 'done', 'skip']

/** The templates Shiro ships, in the order editors recommend. */
export type PassTemplate =
  | 'structure'
  | 'scene'
  | 'character'
  | 'dialogue'
  | 'line'
  | 'proof'
  // Non-fiction, poetry and the genres' own passes (book.ts, `startingPasses`).
  | 'argument'
  | 'clarity'
  | 'fact-check'
  | 'truth'
  | 'sound'
  | 'tension'
  | 'world'
  | 'fair-play'
  | 'pace'
  | 'dread'
  | 'period'
export const PASS_TEMPLATES: readonly PassTemplate[] = [
  'structure',
  'scene',
  'character',
  'dialogue',
  'argument',
  'clarity',
  'fact-check',
  'truth',
  'tension',
  'world',
  'fair-play',
  'pace',
  'dread',
  'period',
  'sound',
  'line',
  'proof',
]

/** Which scenes a pass covers. */
export type PassScope =
  | { kind: 'all' }
  /** Chapters (folder ids) and everything under them. */
  | { kind: 'chapters'; ids: string[] }
  /** Scenes whose status is one of these. */
  | { kind: 'status'; values: string[] }
  /** Scenes picked one by one (on the Board). */
  | { kind: 'scenes'; ids: string[] }

/** The writer's answer to a check about the whole book. */
export type BookAnswer = 'yes' | 'not-yet' | 'unsure'
export const BOOK_ANSWERS: readonly BookAnswer[] = ['yes', 'not-yet', 'unsure']

/**
 * How a pass runs. `read-first`: step 1 reads the scenes in Read (no typing), answers the checks
 * about the book and marks what to fix; step 2 revises. `direct`: straight to Revise, scene by
 * scene, as passes always did.
 */
export type PassFlow = 'read-first' | 'direct'

/** Where a running pass is: reading through, or revising. */
export type PassStep = 'read' | 'revise'

export interface PassDef {
  /** Stable id, written in scenes' front matter and revision runs. Lowercase, no spaces. */
  id: string
  name: string
  color: LabelColor
  /** The one question the pass asks of the draft ("Does the story hold together?"). */
  question?: string
  /** What to check in every scene. Scenes tick items by index. */
  checklist: string[]
  /**
   * What to check once, about the whole book ("The midpoint turns the story"). Answered on the
   * pass (`answers`, by index), never scene by scene.
   */
  bookChecks?: string[]
  /** The answers to `bookChecks`, by index; null or missing when not answered yet. */
  answers?: (BookAnswer | null)[]
  /** Read first, then revise; or revise straight away. Missing means `direct`. */
  flow?: PassFlow
  /** Where a `read-first` pass is once started. */
  step?: PassStep
  /**
   * The scope before reading narrowed it to the scenes marked to fix, so "every scene in the
   * pass" can widen it again.
   */
  readScope?: PassScope
  /** Revise as suggestions: what the writer changes in the pass waits to be accepted. */
  suggest?: boolean
  state: PassState
  scope: PassScope
  /** The template it was made from, or the plugin that contributed it (`plugin:<id>/<pass>`). */
  from?: string
  /** Plugins turned on while the pass is active (their ids). */
  plugins?: string[]
  /** Those the pass turned on in this project when it started, to turn off when it stops. */
  pluginsTurnedOn?: string[]
  /** A craft skill Shiro loads while the pass is active. */
  skill?: string
  /** Shiro's actions that suit this pass (their ids), offered first in Revise. */
  actions?: string[]
  /**
   * Sentence-level pass: moving, splitting, merging, deleting or rewriting a whole scene asks the
   * writer first, even in Auto (the pass guard).
   */
  sentenceLevel?: boolean
  /** The name of the snapshot taken of every scene when the pass started. */
  snapshot?: string
  startedAt?: string
  doneAt?: string
}

/** Where one scene is in one pass. */
export interface ScenePass {
  step: SceneStep
  /** Checklist items ticked, by index. */
  checks: number[]
}

// ---------------------------------------------------------------- templates

interface TemplateText {
  name: string
  /** What the pass looks for, as a writer would ask it. */
  question: string
  checklist: string[]
}

const NBSP = '\u00a0'

const TEMPLATE_TEXT: Record<
  'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja',
  Record<PassTemplate, TemplateText>
> = {
  en: {
    structure: {
      name: 'Structure pass',
      question: 'Does the story hold together?',
      checklist: [
        'Every scene earns its place',
        'Stakes rise from act to act',
        'The midpoint turns the story',
        'Subplots pay off or are cut',
        'The ending answers the opening question',
      ],
    },
    scene: {
      name: 'Scene pass',
      question: 'Does each scene do its job?',
      checklist: [
        'The scene has a goal, a conflict and an outcome',
        'It opens late and leaves early',
        'The point of view holds',
        'Something changes by the end',
        'Time and place are clear in the first lines',
      ],
    },
    character: {
      name: 'Character pass',
      question: 'Do people act like themselves?',
      checklist: [
        'Each character wants something here',
        'Choices fit who they are',
        'The arc moves forward',
        'Names, ages and details match the World entries',
      ],
    },
    dialogue: {
      name: 'Dialogue pass',
      question: 'Do the voices sound right?',
      checklist: [
        'Each voice is distinct',
        'No speech explains what the reader knows',
        'Tags are simple: said, asked',
        'Read the dialogue aloud',
      ],
    },
    argument: {
      name: 'Argument pass',
      question: 'Does the case hold?',
      checklist: [
        'Each chapter makes one point',
        'Every claim has its evidence',
        'Objections are met, not ignored',
        'The chapters build on each other',
      ],
    },
    clarity: {
      name: 'Clarity pass',
      question: 'Will a reader follow it?',
      checklist: [
        'Terms are defined before they are used',
        'One idea per paragraph',
        'Examples come right after the idea',
        'No jargon a reader would trip on',
      ],
    },
    'fact-check': {
      name: 'Fact check',
      question: 'Is every fact right?',
      checklist: [
        'Every figure and date has a source',
        'Quotes match their source word for word',
        'Names, titles and spellings are right',
        'Claims marked To check are resolved',
      ],
    },
    truth: {
      name: 'Truth and consent pass',
      question: 'Is it true, and fair to the people in it?',
      checklist: [
        'Events happened as told, or the book says so',
        'Every real person is shown fairly',
        'Consent asked where it should be',
        'Names changed where needed, and consistently',
      ],
    },
    sound: {
      name: 'Sound pass',
      question: 'Does it sound right aloud?',
      checklist: [
        'Read every poem aloud',
        'Line breaks fall where they mean something',
        'Rhythm holds or breaks on purpose',
        'No word is there only for the rhyme',
      ],
    },
    tension: {
      name: 'Romance tension pass',
      question: 'Do we ache for them to get together?',
      checklist: [
        'Every scene moves the relationship',
        'The obstacle is real, not a misunderstanding',
        'Chemistry shows in action and talk',
        'The low point feels earned',
      ],
    },
    world: {
      name: 'World consistency pass',
      question: 'Does the world follow its own rules?',
      checklist: [
        'Magic or technology keeps its limits and costs',
        'Places, distances and travel times hold',
        'Names and terms are spelled the same way',
        'New rules are set up before they matter',
      ],
    },
    'fair-play': {
      name: 'Fair play pass',
      question: 'Could the reader have solved it?',
      checklist: [
        'Every clue the detective uses is on the page',
        'Clues come before the reveal',
        'Red herrings have an explanation',
        'The culprit appears early',
      ],
    },
    pace: {
      name: 'Pace pass',
      question: 'Does it keep the reader turning pages?',
      checklist: [
        'Every chapter ends on a hook or a question',
        'The clock is felt',
        'No scene stalls the chase',
        'Twists are set up',
      ],
    },
    dread: {
      name: 'Dread pass',
      question: 'Does the fear build?',
      checklist: [
        'The threat is felt before it is seen',
        'Quiet scenes carry unease',
        'Scares escalate',
        'The rules of the threat hold',
      ],
    },
    period: {
      name: 'Period check',
      question: 'Does the past feel true?',
      checklist: [
        'No word, object or idea is out of its time',
        'Dates and events match the sources',
        'Manners and speech fit the period',
        'Real people act as the record allows',
      ],
    },
    line: {
      name: 'Line pass',
      question: 'Do the sentences read well?',
      checklist: [
        'Cut filter words (felt, saw, thought)',
        'Vary sentence openings',
        'No adverb with said',
        'Replace weak verbs',
        'Check the rhythm of the last paragraph',
      ],
    },
    proof: {
      name: 'Proof pass',
      question: 'Is anything still wrong?',
      checklist: [
        'Spelling and grammar',
        'Punctuation in dialogue',
        'Consistent names and spellings',
        'No double spaces or stray marks',
        'No TK markers left',
      ],
    },
  },
  fr: {
    structure: {
      name: 'Passe de structure',
      question: `L’histoire tient-elle debout${NBSP}?`,
      checklist: [
        'Chaque scène mérite sa place',
        "Les enjeux montent d'un acte à l'autre",
        "Le milieu fait basculer l'histoire",
        'Les intrigues secondaires aboutissent ou sont coupées',
        'La fin répond à la question du début',
      ],
    },
    scene: {
      name: 'Passe de scène',
      question: `Chaque scène fait-elle son travail${NBSP}?`,
      checklist: [
        'La scène a un but, un conflit et une issue',
        'Elle commence tard et finit tôt',
        'Le point de vue tient',
        'Quelque chose change à la fin',
        'Le lieu et le moment sont clairs dès les premières lignes',
      ],
    },
    character: {
      name: 'Passe des personnages',
      question: `Les personnages agissent-ils comme eux-mêmes${NBSP}?`,
      checklist: [
        'Chaque personnage veut quelque chose ici',
        'Ses choix lui ressemblent',
        "L'arc avance",
        'Noms, âges et détails correspondent aux fiches du Monde',
      ],
    },
    dialogue: {
      name: 'Passe des dialogues',
      question: `Les voix sonnent-elles juste${NBSP}?`,
      checklist: [
        'Chaque voix est distincte',
        'Aucune réplique n’explique ce que le lecteur sait',
        `Des incises simples${NBSP}: dit-il, demanda-t-elle`,
        'Lire les dialogues à voix haute',
      ],
    },
    argument: {
      name: 'Passe d’argumentation',
      question: `Le raisonnement tient-il${NBSP}?`,
      checklist: [
        'Chaque chapitre défend une idée',
        'Chaque affirmation a sa preuve',
        'Les objections sont traitées',
        'Les chapitres s’appuient les uns sur les autres',
      ],
    },
    clarity: {
      name: 'Passe de clarté',
      question: `Le lecteur suivra-t-il${NBSP}?`,
      checklist: [
        'Les termes sont définis avant d’être employés',
        'Une idée par paragraphe',
        'Les exemples suivent l’idée',
        'Pas de jargon qui fasse trébucher',
      ],
    },
    'fact-check': {
      name: 'Vérification des faits',
      question: `Chaque fait est-il exact${NBSP}?`,
      checklist: [
        'Chaque chiffre et chaque date a sa source',
        'Les citations sont exactes au mot près',
        'Noms, titres et graphies sont justes',
        'Les affirmations À vérifier sont réglées',
      ],
    },
    truth: {
      name: 'Passe vérité et consentement',
      question: `Est-ce vrai, et juste envers les personnes${NBSP}?`,
      checklist: [
        'Les faits se sont passés ainsi, ou le livre le dit',
        'Chaque personne réelle est montrée avec justesse',
        'Le consentement est demandé quand il le faut',
        'Les noms changés le sont partout',
      ],
    },
    sound: {
      name: 'Passe du son',
      question: `Cela sonne-t-il juste à voix haute${NBSP}?`,
      checklist: [
        'Lire chaque poème à voix haute',
        'Les retours à la ligne ont un sens',
        'Le rythme tient ou se brise exprès',
        'Aucun mot n’est là pour la seule rime',
      ],
    },
    tension: {
      name: 'Passe de tension amoureuse',
      question: `Brûle-t-on de les voir ensemble${NBSP}?`,
      checklist: [
        'Chaque scène fait avancer la relation',
        'L’obstacle est réel, pas un malentendu',
        'L’attirance se voit dans les gestes et les mots',
        'Le moment le plus bas est mérité',
      ],
    },
    world: {
      name: 'Passe de cohérence du monde',
      question: `Le monde suit-il ses propres règles${NBSP}?`,
      checklist: [
        'La magie ou la technique garde ses limites et ses coûts',
        'Lieux, distances et temps de trajet tiennent',
        'Noms et termes s’écrivent toujours pareil',
        'Les règles sont posées avant de compter',
      ],
    },
    'fair-play': {
      name: 'Passe du franc-jeu',
      question: `Le lecteur aurait-il pu trouver${NBSP}?`,
      checklist: [
        'Chaque indice utilisé est sur la page',
        'Les indices viennent avant la révélation',
        'Les fausses pistes ont leur explication',
        'Le coupable apparaît tôt',
      ],
    },
    pace: {
      name: 'Passe de rythme',
      question: `Tourne-t-on les pages${NBSP}?`,
      checklist: [
        'Chaque chapitre finit sur une accroche',
        'Le compte à rebours se sent',
        'Aucune scène ne freine la course',
        'Les retournements sont préparés',
      ],
    },
    dread: {
      name: 'Passe de l’effroi',
      question: `La peur monte-t-elle${NBSP}?`,
      checklist: [
        'La menace se sent avant de se voir',
        'Les scènes calmes portent un malaise',
        'Les frayeurs vont crescendo',
        'Les règles de la menace tiennent',
      ],
    },
    period: {
      name: 'Vérification d’époque',
      question: `Le passé sonne-t-il vrai${NBSP}?`,
      checklist: [
        'Aucun mot, objet ou idée hors de son temps',
        'Dates et faits suivent les sources',
        'Mœurs et parlers sont de l’époque',
        'Les personnes réelles agissent comme le permettent les archives',
      ],
    },
    line: {
      name: 'Passe de style',
      question: `Les phrases se lisent-elles bien${NBSP}?`,
      checklist: [
        'Couper les verbes de perception (sentit, vit, pensa)',
        'Varier les débuts de phrase',
        'Pas d’adverbe après dit',
        'Remplacer les verbes faibles',
        'Vérifier le rythme du dernier paragraphe',
      ],
    },
    proof: {
      name: 'Passe de relecture',
      question: `Reste-t-il des erreurs${NBSP}?`,
      checklist: [
        'Orthographe et grammaire',
        'Ponctuation des dialogues',
        'Noms et graphies constants',
        'Pas de doubles espaces ni de signes égarés',
        'Plus aucun marqueur TK',
      ],
    },
  },
  de: {
    structure: {
      name: 'Strukturdurchgang',
      question: 'Hält die Geschichte zusammen?',
      checklist: [
        'Jede Szene verdient ihren Platz',
        'Was auf dem Spiel steht, wächst von Akt zu Akt',
        'Die Mitte gibt der Geschichte eine Wendung',
        'Nebenhandlungen zahlen sich aus oder fliegen raus',
        'Das Ende beantwortet die Frage vom Anfang',
      ],
    },
    scene: {
      name: 'Szenendurchgang',
      question: 'Erfüllt jede Szene ihre Aufgabe?',
      checklist: [
        'Die Szene hat ein Ziel, einen Konflikt und ein Ergebnis',
        'Sie setzt spät ein und endet früh',
        'Die Erzählperspektive hält',
        'Am Ende hat sich etwas verändert',
        'Ort und Zeit sind in den ersten Zeilen klar',
      ],
    },
    character: {
      name: 'Figurendurchgang',
      question: 'Handeln die Figuren wie sie selbst?',
      checklist: [
        'Jede Figur will hier etwas',
        'Ihre Entscheidungen passen zu ihr',
        'Die Entwicklung geht voran',
        'Namen, Alter und Details stimmen mit den Einträgen der Welt überein',
      ],
    },
    dialogue: {
      name: 'Dialogdurchgang',
      question: 'Klingen die Stimmen richtig?',
      checklist: [
        'Jede Stimme ist unverwechselbar',
        'Kein Satz erklärt, was die Leser schon wissen',
        'Einfache Begleitsätze: sagte sie, fragte er',
        'Die Dialoge laut lesen',
      ],
    },
    argument: {
      name: 'Argumentationsdurchgang',
      question: 'Trägt die Argumentation?',
      checklist: [
        'Jedes Kapitel vertritt einen Gedanken',
        'Jede Behauptung hat ihren Beleg',
        'Einwände werden aufgegriffen, nicht übergangen',
        'Die Kapitel bauen aufeinander auf',
      ],
    },
    clarity: {
      name: 'Klarheitsdurchgang',
      question: 'Können die Leser folgen?',
      checklist: [
        'Begriffe sind erklärt, bevor sie vorkommen',
        'Ein Gedanke pro Absatz',
        'Beispiele folgen direkt auf den Gedanken',
        'Kein Fachjargon, über den man stolpert',
      ],
    },
    'fact-check': {
      name: 'Faktencheck',
      question: 'Stimmt jede Angabe?',
      checklist: [
        'Jede Zahl und jedes Datum hat eine Quelle',
        'Zitate stimmen Wort für Wort mit der Quelle überein',
        'Namen, Titel und Schreibweisen sind korrekt',
        'Behauptungen mit „Zu prüfen“ sind geklärt',
      ],
    },
    truth: {
      name: 'Durchgang Wahrheit und Einverständnis',
      question: 'Ist es wahr und fair gegenüber den Menschen darin?',
      checklist: [
        'Alles ist so geschehen wie erzählt, oder das Buch sagt es',
        'Jede reale Person wird fair dargestellt',
        'Einverständnis eingeholt, wo es nötig ist',
        'Geänderte Namen sind überall gleich geändert',
      ],
    },
    sound: {
      name: 'Klangdurchgang',
      question: 'Klingt es laut gelesen richtig?',
      checklist: [
        'Jedes Gedicht laut lesen',
        'Zeilenumbrüche stehen dort, wo sie etwas bedeuten',
        'Der Rhythmus hält oder bricht mit Absicht',
        'Kein Wort steht nur wegen des Reims da',
      ],
    },
    tension: {
      name: 'Durchgang Liebesspannung',
      question: 'Sehnen wir uns danach, dass sie zusammenkommen?',
      checklist: [
        'Jede Szene bringt die Beziehung voran',
        'Das Hindernis ist echt, kein Missverständnis',
        'Die Anziehung zeigt sich in Taten und Worten',
        'Der Tiefpunkt ist verdient',
      ],
    },
    world: {
      name: 'Durchgang Weltkonsistenz',
      question: 'Folgt die Welt ihren eigenen Regeln?',
      checklist: [
        'Magie oder Technik behält ihre Grenzen und ihren Preis',
        'Orte, Entfernungen und Reisezeiten stimmen',
        'Namen und Begriffe werden immer gleich geschrieben',
        'Neue Regeln werden eingeführt, bevor sie zählen',
      ],
    },
    'fair-play': {
      name: 'Fair-Play-Durchgang',
      question: 'Hätten die Leser den Fall lösen können?',
      checklist: [
        'Jeder Hinweis, den die Ermittler nutzen, steht im Text',
        'Die Hinweise kommen vor der Auflösung',
        'Falsche Fährten haben eine Erklärung',
        'Der Täter tritt früh auf',
      ],
    },
    pace: {
      name: 'Tempodurchgang',
      question: 'Blättern die Leser weiter?',
      checklist: [
        'Jedes Kapitel endet mit einem Haken oder einer Frage',
        'Der Zeitdruck ist spürbar',
        'Keine Szene bremst die Jagd',
        'Wendungen sind vorbereitet',
      ],
    },
    dread: {
      name: 'Grauendurchgang',
      question: 'Wächst die Angst?',
      checklist: [
        'Die Bedrohung ist spürbar, bevor man sie sieht',
        'Auch ruhige Szenen tragen Unbehagen',
        'Die Schrecken steigern sich',
        'Die Regeln der Bedrohung gelten',
      ],
    },
    period: {
      name: 'Epochencheck',
      question: 'Wirkt die Vergangenheit echt?',
      checklist: [
        'Kein Wort, Gegenstand oder Gedanke passt nicht in seine Zeit',
        'Daten und Ereignisse stimmen mit den Quellen überein',
        'Umgangsformen und Sprache passen zur Epoche',
        'Reale Personen handeln, wie es die Überlieferung erlaubt',
      ],
    },
    line: {
      name: 'Stildurchgang',
      question: 'Lesen sich die Sätze gut?',
      checklist: [
        'Filterwörter streichen (spürte, sah, dachte)',
        'Satzanfänge abwechseln',
        'Kein Adverb nach „sagte“',
        'Schwache Verben ersetzen',
        'Den Rhythmus des letzten Absatzes prüfen',
      ],
    },
    proof: {
      name: 'Korrekturdurchgang',
      question: 'Ist noch etwas falsch?',
      checklist: [
        'Rechtschreibung und Grammatik',
        'Zeichensetzung in Dialogen',
        'Namen und Schreibweisen einheitlich',
        'Keine doppelten Leerzeichen oder verirrten Zeichen',
        'Keine TK-Markierungen mehr',
      ],
    },
  },
  es: {
    structure: {
      name: 'Pasada de estructura',
      question: '¿Se sostiene la historia?',
      checklist: [
        'Cada escena se gana su lugar',
        'Lo que está en juego crece de un acto a otro',
        'El punto medio da un giro a la historia',
        'Las tramas secundarias se resuelven o se cortan',
        'El final responde a la pregunta del principio',
      ],
    },
    scene: {
      name: 'Pasada de escenas',
      question: '¿Cumple cada escena su función?',
      checklist: [
        'La escena tiene un objetivo, un conflicto y un desenlace',
        'Empieza tarde y termina pronto',
        'El punto de vista se mantiene',
        'Algo cambia al final',
        'El lugar y el momento quedan claros desde las primeras líneas',
      ],
    },
    character: {
      name: 'Pasada de personajes',
      question: '¿Actúan los personajes como ellos mismos?',
      checklist: [
        'Cada personaje quiere algo aquí',
        'Sus decisiones encajan con quien es',
        'El arco avanza',
        'Nombres, edades y detalles coinciden con las fichas del Mundo',
      ],
    },
    dialogue: {
      name: 'Pasada de diálogos',
      question: '¿Suenan bien las voces?',
      checklist: [
        'Cada voz es distinta',
        'Ninguna réplica explica lo que el lector ya sabe',
        'Acotaciones sencillas: dijo, preguntó',
        'Leer los diálogos en voz alta',
      ],
    },
    argument: {
      name: 'Pasada de argumentación',
      question: '¿Se sostiene el razonamiento?',
      checklist: [
        'Cada capítulo defiende una idea',
        'Cada afirmación tiene su prueba',
        'Las objeciones se responden, no se ignoran',
        'Los capítulos se apoyan unos en otros',
      ],
    },
    clarity: {
      name: 'Pasada de claridad',
      question: '¿Podrá seguirlo el lector?',
      checklist: [
        'Los términos se definen antes de usarse',
        'Una idea por párrafo',
        'Los ejemplos van justo después de la idea',
        'Nada de jerga que haga tropezar',
      ],
    },
    'fact-check': {
      name: 'Verificación de datos',
      question: '¿Es correcto cada dato?',
      checklist: [
        'Cada cifra y cada fecha tiene su fuente',
        'Las citas coinciden palabra por palabra con la fuente',
        'Nombres, títulos y grafías son correctos',
        'Las afirmaciones marcadas Por verificar están resueltas',
      ],
    },
    truth: {
      name: 'Pasada de verdad y consentimiento',
      question: '¿Es verdad, y justo con las personas que aparecen?',
      checklist: [
        'Los hechos ocurrieron como se cuentan, o el libro lo dice',
        'Cada persona real aparece con justicia',
        'Se pidió consentimiento donde hacía falta',
        'Los nombres cambiados lo están en todas partes',
      ],
    },
    sound: {
      name: 'Pasada de sonido',
      question: '¿Suena bien en voz alta?',
      checklist: [
        'Leer cada poema en voz alta',
        'Los saltos de verso caen donde significan algo',
        'El ritmo se mantiene o se rompe a propósito',
        'Ninguna palabra está ahí solo por la rima',
      ],
    },
    tension: {
      name: 'Pasada de tensión romántica',
      question: '¿Ansiamos que acaben juntos?',
      checklist: [
        'Cada escena hace avanzar la relación',
        'El obstáculo es real, no un malentendido',
        'La química se ve en los gestos y en las palabras',
        'El punto más bajo está bien ganado',
      ],
    },
    world: {
      name: 'Pasada de coherencia del mundo',
      question: '¿Sigue el mundo sus propias reglas?',
      checklist: [
        'La magia o la tecnología mantiene sus límites y sus costes',
        'Lugares, distancias y tiempos de viaje se sostienen',
        'Nombres y términos se escriben siempre igual',
        'Las reglas nuevas se plantean antes de que importen',
      ],
    },
    'fair-play': {
      name: 'Pasada de juego limpio',
      question: '¿Podría el lector haberlo resuelto?',
      checklist: [
        'Cada pista que usa el detective está en la página',
        'Las pistas llegan antes de la revelación',
        'Las pistas falsas tienen su explicación',
        'El culpable aparece pronto',
      ],
    },
    pace: {
      name: 'Pasada de ritmo',
      question: '¿Sigue el lector pasando páginas?',
      checklist: [
        'Cada capítulo termina con un gancho o una pregunta',
        'Se siente la cuenta atrás',
        'Ninguna escena frena la persecución',
        'Los giros están preparados',
      ],
    },
    dread: {
      name: 'Pasada de terror',
      question: '¿Crece el miedo?',
      checklist: [
        'La amenaza se siente antes de verse',
        'Las escenas tranquilas llevan inquietud',
        'Los sustos van en aumento',
        'Las reglas de la amenaza se mantienen',
      ],
    },
    period: {
      name: 'Verificación de época',
      question: '¿Suena verdadero el pasado?',
      checklist: [
        'Ninguna palabra, objeto o idea fuera de su tiempo',
        'Fechas y hechos coinciden con las fuentes',
        'Costumbres y habla son de la época',
        'Las personas reales actúan como permiten los documentos',
      ],
    },
    line: {
      name: 'Pasada de estilo',
      question: '¿Se leen bien las frases?',
      checklist: [
        'Quitar verbos de percepción (sintió, vio, pensó)',
        'Variar los comienzos de frase',
        'Nada de adverbios tras dijo',
        'Cambiar los verbos débiles',
        'Revisar el ritmo del último párrafo',
      ],
    },
    proof: {
      name: 'Pasada de corrección',
      question: '¿Queda algún error?',
      checklist: [
        'Ortografía y gramática',
        'Puntuación de los diálogos',
        'Nombres y grafías coherentes',
        'Sin espacios dobles ni signos sueltos',
        'Ningún marcador TK pendiente',
      ],
    },
  },
  hi: {
    structure: {
      name: 'संरचना का दौर',
      question: 'क्या कहानी एक साथ टिकी रहती है?',
      checklist: [
        'हर दृश्य अपनी जगह का हक़दार है',
        'दाँव हर अंक के साथ बढ़ता है',
        'बीच का मोड़ कहानी को नई दिशा देता है',
        'उप-कथानक या तो पूरे होते हैं या हटा दिए जाते हैं',
        'अंत शुरुआत के सवाल का जवाब देता है',
      ],
    },
    scene: {
      name: 'दृश्यों का दौर',
      question: 'क्या हर दृश्य अपना काम करता है?',
      checklist: [
        'दृश्य में एक लक्ष्य, एक टकराव और एक नतीजा है',
        'यह देर से शुरू होता है और जल्दी ख़त्म होता है',
        'दृष्टिकोण बना रहता है',
        'अंत तक कुछ बदल जाता है',
        'पहली पंक्तियों में समय और स्थान साफ़ हैं',
      ],
    },
    character: {
      name: 'पात्रों का दौर',
      question: 'क्या पात्र अपने स्वभाव के अनुसार चलते हैं?',
      checklist: [
        'हर पात्र यहाँ कुछ चाहता है',
        'उनके फ़ैसले उनके स्वभाव से मेल खाते हैं',
        'पात्र का विकास आगे बढ़ता है',
        'नाम, आयु और ब्योरे कथा-संसार की एंट्रियों से मेल खाते हैं',
      ],
    },
    dialogue: {
      name: 'संवादों का दौर',
      question: 'क्या आवाज़ें सही लगती हैं?',
      checklist: [
        'हर आवाज़ अलग पहचानी जाती है',
        'कोई संवाद वह नहीं समझाता जो पाठक पहले से जानता है',
        'संवाद-संकेत सरल हैं: कहा, पूछा',
        'संवादों को ज़ोर से पढ़ें',
      ],
    },
    argument: {
      name: 'तर्क का दौर',
      question: 'क्या तर्क टिकता है?',
      checklist: [
        'हर अध्याय एक बात रखता है',
        'हर दावे का सबूत है',
        'आपत्तियों का जवाब दिया गया है, उन्हें अनदेखा नहीं किया गया',
        'अध्याय एक-दूसरे पर आगे बढ़ते हैं',
      ],
    },
    clarity: {
      name: 'स्पष्टता का दौर',
      question: 'क्या पाठक इसे समझ पाएगा?',
      checklist: [
        'शब्दों को इस्तेमाल से पहले समझाया गया है',
        'हर अनुच्छेद में एक विचार',
        'उदाहरण विचार के ठीक बाद आते हैं',
        'ऐसा कोई तकनीकी शब्दजाल नहीं जिस पर पाठक अटके',
      ],
    },
    'fact-check': {
      name: 'तथ्यों की जाँच',
      question: 'क्या हर तथ्य सही है?',
      checklist: [
        'हर आँकड़े और तारीख़ का स्रोत है',
        'उद्धरण अपने स्रोत से शब्दशः मेल खाते हैं',
        'नाम, पद और वर्तनी सही हैं',
        '“जाँचना है” वाले दावे सुलझा लिए गए हैं',
      ],
    },
    truth: {
      name: 'सच और सहमति का दौर',
      question: 'क्या यह सच है, और इसमें आए लोगों के साथ न्याय करता है?',
      checklist: [
        'घटनाएँ वैसे ही हुईं जैसे बताई गईं, या किताब यह बताती है',
        'हर असली व्यक्ति को निष्पक्ष रूप से दिखाया गया है',
        'जहाँ ज़रूरी था, वहाँ सहमति ली गई है',
        'जहाँ ज़रूरत थी, नाम बदले गए हैं, और हर जगह एक जैसे',
      ],
    },
    sound: {
      name: 'ध्वनि का दौर',
      question: 'क्या यह ज़ोर से पढ़ने पर सही लगता है?',
      checklist: [
        'हर कविता ज़ोर से पढ़ें',
        'पंक्तियाँ वहीं टूटती हैं जहाँ उसका कोई अर्थ है',
        'लय बनी रहती है, या जान-बूझकर टूटती है',
        'कोई शब्द सिर्फ़ तुक के लिए नहीं है',
      ],
    },
    tension: {
      name: 'प्रेम-तनाव का दौर',
      question: 'क्या हम उनके मिलने के लिए तरसते हैं?',
      checklist: [
        'हर दृश्य रिश्ते को आगे बढ़ाता है',
        'रुकावट असली है, कोई ग़लतफ़हमी नहीं',
        'आपसी खिंचाव काम और बातचीत में दिखता है',
        'सबसे निचला मोड़ स्वाभाविक लगता है',
      ],
    },
    world: {
      name: 'कथा-संसार की संगति का दौर',
      question: 'क्या कथा-संसार अपने ही नियमों पर चलता है?',
      checklist: [
        'जादू या तकनीक अपनी सीमाएँ और क़ीमत बनाए रखती है',
        'स्थान, दूरियाँ और सफ़र का समय मेल खाते हैं',
        'नाम और शब्द हर जगह एक ही वर्तनी में हैं',
        'नए नियम काम आने से पहले बता दिए जाते हैं',
      ],
    },
    'fair-play': {
      name: 'निष्पक्ष खेल का दौर',
      question: 'क्या पाठक इसे ख़ुद सुलझा सकता था?',
      checklist: [
        'जासूस जो भी सुराग इस्तेमाल करता है, वह पन्ने पर है',
        'सुराग राज़ खुलने से पहले आते हैं',
        'भटकाने वाले सुरागों की भी व्याख्या है',
        'अपराधी जल्दी सामने आता है',
      ],
    },
    pace: {
      name: 'रफ़्तार का दौर',
      question: 'क्या यह पाठक को पन्ने पलटते रहने पर मजबूर करता है?',
      checklist: [
        'हर अध्याय किसी हुक या सवाल पर ख़त्म होता है',
        'घड़ी की टिक-टिक महसूस होती है',
        'कोई दृश्य पीछा धीमा नहीं करता',
        'हर मोड़ की ज़मीन पहले से तैयार है',
      ],
    },
    dread: {
      name: 'ख़ौफ़ का दौर',
      question: 'क्या डर बढ़ता जाता है?',
      checklist: [
        'ख़तरा दिखने से पहले महसूस होता है',
        'शांत दृश्यों में भी बेचैनी है',
        'डर के पल चढ़ते जाते हैं',
        'ख़तरे के नियम टिके रहते हैं',
      ],
    },
    period: {
      name: 'काल की जाँच',
      question: 'क्या अतीत सच्चा लगता है?',
      checklist: [
        'कोई शब्द, वस्तु या विचार अपने समय से बाहर का नहीं',
        'तारीख़ें और घटनाएँ स्रोतों से मेल खाती हैं',
        'रीति-रिवाज और बोली उस काल के हैं',
        'असली लोग वैसा ही करते हैं जैसा इतिहास अनुमति देता है',
      ],
    },
    line: {
      name: 'शैली का दौर',
      question: 'क्या वाक्य अच्छे से पढ़े जाते हैं?',
      checklist: [
        'छलनी वाले शब्द हटाएँ (महसूस किया, देखा, सोचा)',
        'वाक्यों की शुरुआत बदलें',
        '“कहा” के साथ क्रियाविशेषण नहीं',
        'कमज़ोर क्रियाएँ बदलें',
        'आख़िरी अनुच्छेद की लय जाँचें',
      ],
    },
    proof: {
      name: 'प्रूफ़ का दौर',
      question: 'क्या अब भी कुछ ग़लत है?',
      checklist: [
        'वर्तनी और व्याकरण',
        'संवादों में विराम-चिह्न',
        'नाम और वर्तनी एक जैसी',
        'दोहरे स्पेस या भटके चिह्न नहीं',
        'कोई TK निशान बाकी नहीं',
      ],
    },
  },
  ja: {
    structure: {
      name: '構成の見直し',
      question: '物語はまとまっていますか？',
      checklist: [
        'どのシーンにも存在する理由がある',
        '幕を追うごとに懸かるものが大きくなる',
        '中盤の転換点で物語が動く',
        'サブプロットは回収されるか、削られている',
        '結末が冒頭の問いに答えている',
      ],
    },
    scene: {
      name: 'シーンの見直し',
      question: 'どのシーンも役目を果たしていますか？',
      checklist: [
        'シーンに目的、葛藤、結果がある',
        '遅く入って早く出ている',
        '視点がぶれない',
        '終わりまでに何かが変わる',
        '冒頭の数行で時と場所がわかる',
      ],
    },
    character: {
      name: '登場人物の見直し',
      question: '登場人物はその人らしく動いていますか？',
      checklist: [
        'どの登場人物もここで何かを求めている',
        '選択がその人物らしい',
        'キャラクターアークが前に進む',
        '名前、年齢、細部が世界観の項目と一致している',
      ],
    },
    dialogue: {
      name: '会話の見直し',
      question: '声は正しく聞こえますか？',
      checklist: [
        'どの声も聞き分けられる',
        '読者がすでに知っていることを説明するせりふがない',
        '話者の表示は簡潔に（言った、聞いた）',
        '会話を声に出して読む',
      ],
    },
    argument: {
      name: '論証の見直し',
      question: '論旨は成り立っていますか？',
      checklist: [
        'どの章も一つの論点を示している',
        'どの主張にも根拠がある',
        '反論を無視せず、取り上げている',
        '章が互いに積み重なっていく',
      ],
    },
    clarity: {
      name: 'わかりやすさの見直し',
      question: '読者はついて来られますか？',
      checklist: [
        '用語は使う前に定義されている',
        '一段落に一つの考え',
        '例は考えのすぐ後に来る',
        '読者がつまずく専門用語がない',
      ],
    },
    'fact-check': {
      name: '事実確認',
      question: 'どの事実も正しいですか？',
      checklist: [
        'すべての数字と日付に出典がある',
        '引用が出典と一字一句一致している',
        '名前、肩書き、表記が正しい',
        '「要確認」の主張が解決している',
      ],
    },
    truth: {
      name: '真実と同意の見直し',
      question: '真実で、登場する人々に対して公正ですか？',
      checklist: [
        '出来事は書かれたとおりに起きた。そうでなければ本にそう書いてある',
        '実在の人物が公正に描かれている',
        '必要なところで同意を得ている',
        '必要なところで名前を変え、一貫している',
      ],
    },
    sound: {
      name: '響きの見直し',
      question: '声に出して読んで自然ですか？',
      checklist: [
        'すべての詩を声に出して読む',
        '改行が意味のある場所にある',
        'リズムが保たれているか、意図して崩している',
        '韻のためだけの言葉がない',
      ],
    },
    tension: {
      name: '恋愛の緊張感の見直し',
      question: '二人が結ばれるのを待ち焦がれますか？',
      checklist: [
        'どのシーンも二人の関係を動かす',
        '障害は本物で、誤解ではない',
        '惹かれ合う様子が行動と会話に表れている',
        'どん底の場面に説得力がある',
      ],
    },
    world: {
      name: '世界観の整合性の見直し',
      question: '世界は自らのルールに従っていますか？',
      checklist: [
        '魔法や技術が限界と代償を守っている',
        '場所、距離、移動時間に矛盾がない',
        '名前や用語の表記が統一されている',
        '新しいルールは重要になる前に示されている',
      ],
    },
    'fair-play': {
      name: 'フェアプレイの見直し',
      question: '読者にも解くことができましたか？',
      checklist: [
        '探偵が使う手がかりはすべて本文に書かれている',
        '手がかりは真相の前に出てくる',
        'ミスリードにも説明がある',
        '犯人が早い段階で登場する',
      ],
    },
    pace: {
      name: 'テンポの見直し',
      question: '読者はページをめくり続けますか？',
      checklist: [
        'どの章も引きか問いで終わる',
        '時間の制約が感じられる',
        '追跡を止めてしまうシーンがない',
        'どんでん返しには伏線がある',
      ],
    },
    dread: {
      name: '恐怖の見直し',
      question: '恐怖は高まっていきますか？',
      checklist: [
        '脅威は見える前に感じられる',
        '静かなシーンにも不安が漂う',
        '怖さが段階的に強まる',
        '脅威のルールが守られている',
      ],
    },
    period: {
      name: '時代考証',
      question: '過去が本物らしく感じられますか？',
      checklist: [
        '時代に合わない言葉、物、考えがない',
        '日付と出来事が資料と一致している',
        '風俗や話し言葉がその時代に合っている',
        '実在の人物が記録の範囲内で行動している',
      ],
    },
    line: {
      name: '文章の見直し',
      question: '文は読みやすいですか？',
      checklist: [
        'フィルターワード（感じた、見た、思った）を削る',
        '文の書き出しと文末に変化をつける',
        '「言った」に副詞を付けない',
        '弱い動詞を置き換える',
        '最後の段落のリズムを確かめる',
      ],
    },
    proof: {
      name: '校正',
      question: 'まだ誤りは残っていますか？',
      checklist: [
        '誤字脱字と文法',
        '会話文の約物',
        '名前と表記の統一',
        '余計なスペースや紛れ込んだ記号がない',
        'TK（後で埋める箇所）が残っていない',
      ],
    },
  },
}

const TEMPLATE_DEFAULTS: Record<
  PassTemplate,
  Omit<PassDef, 'id' | 'name' | 'checklist' | 'state' | 'scope'>
> = {
  structure: { color: 'indigo', actions: ['com.meetshiro.core/pacing'] },
  scene: { color: 'moss', actions: ['com.meetshiro.core/continuity'] },
  character: { color: 'vermilion', actions: ['com.meetshiro.core/continuity'] },
  dialogue: { color: 'slate', actions: ['com.meetshiro.core/voice'] },
  line: {
    color: 'ochre',
    plugins: ['com.meetshiro.grammar'],
    actions: ['com.meetshiro.core/voice'],
    sentenceLevel: true,
  },
  proof: {
    color: 'plum',
    plugins: ['com.meetshiro.grammar'],
    actions: ['com.meetshiro.core/proofread'],
    sentenceLevel: true,
  },
  argument: { color: 'indigo' },
  clarity: { color: 'slate' },
  'fact-check': { color: 'moss' },
  truth: { color: 'vermilion' },
  sound: { color: 'ochre', sentenceLevel: true },
  tension: { color: 'vermilion' },
  world: { color: 'moss', actions: ['com.meetshiro.core/continuity'] },
  'fair-play': { color: 'indigo' },
  pace: { color: 'indigo', actions: ['com.meetshiro.core/pacing'] },
  dread: { color: 'slate' },
  period: { color: 'ochre' },
}

/**
 * The items of each template's checklist that are about the whole book, by index (the same in
 * every language): answered once on the pass, never ticked scene by scene. "The midpoint turns
 * the story" is true or not of the book; no single scene can tick it.
 */
export const TEMPLATE_BOOK_CHECKS: Record<PassTemplate, readonly number[]> = {
  structure: [1, 2, 3, 4],
  scene: [],
  character: [2],
  dialogue: [],
  argument: [3],
  clarity: [],
  'fact-check': [],
  truth: [3],
  sound: [],
  tension: [3],
  world: [],
  'fair-play': [0, 1, 2, 3],
  pace: [1, 3],
  dread: [0, 2, 3],
  period: [],
  line: [],
  proof: [],
}

/** A new pass from one of Shiro's templates, in the project's language. */
export function passFromTemplate(
  t: PassTemplate,
  language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja',
): PassDef {
  const text = TEMPLATE_TEXT[language][t]
  const book = new Set(TEMPLATE_BOOK_CHECKS[t])
  const defaults = structuredClone(TEMPLATE_DEFAULTS[t])
  return {
    id: t,
    name: text.name,
    question: text.question,
    checklist: text.checklist.filter((_, i) => !book.has(i)),
    ...(book.size ? { bookChecks: text.checklist.filter((_, i) => book.has(i)) } : {}),
    // Sentence-level passes go straight to the text; the others read the book first.
    flow: defaults.sentenceLevel ? 'direct' : 'read-first',
    state: 'todo',
    scope: { kind: 'all' },
    from: t,
    ...defaults,
  }
}

/** Templates that belong to a genre (`GenreDef.pass`), offered after the general ones. */
export const GENRE_TEMPLATES: readonly PassTemplate[] = [
  'tension',
  'world',
  'fair-play',
  'pace',
  'dread',
  'period',
  'truth',
]

/** A template's name, for the Start a pass list. */
/** What a template's pass looks for, as a plain question, in the project's language. */
export function templateQuestion(
  t: PassTemplate,
  language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja',
): string {
  return TEMPLATE_TEXT[language][t].question
}

export const templateName = (t: PassTemplate, language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja') =>
  TEMPLATE_TEXT[language][t].name

const isTemplate = (x: unknown): x is PassTemplate =>
  typeof x === 'string' && (PASS_TEMPLATES as readonly string[]).includes(x)

/** The question a pass asks: its own, else its template's (passes made before it was kept). */
export function passQuestion(
  d: Pick<PassDef, 'question' | 'from'>,
  language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja',
): string | null {
  if (d.question) return d.question
  return isTemplate(d.from) ? TEMPLATE_TEXT[language][d.from].question : null
}

// ---------------------------------------------------------------- definitions

const ID = /^[a-z][a-z0-9-]{0,39}$/

/** A pass id from a name, unique among `taken`. */
export function passId(name: string, taken: Iterable<string>): string {
  const base =
    name
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .replace(/^[^a-z]+/, '')
      .slice(0, 32) || 'pass'
  const used = new Set(taken)
  if (!used.has(base)) return base
  for (let i = 2; ; i++) if (!used.has(`${base}-${i}`)) return `${base}-${i}`
}

/** The project's passes, cleaned of anything a hand edit could have broken. */
export function passesOf(p: Pick<ProjectFile, 'passes'>): PassDef[] {
  if (!Array.isArray(p.passes)) return []
  const seen = new Set<string>()
  const out: PassDef[] = []
  for (const x of p.passes as unknown[]) {
    if (!x || typeof x !== 'object') continue
    const d = x as Partial<PassDef>
    if (typeof d.id !== 'string' || !ID.test(d.id) || seen.has(d.id)) continue
    seen.add(d.id)
    const book = Array.isArray(d.bookChecks)
      ? d.bookChecks.filter((c): c is string => typeof c === 'string')
      : []
    const {
      bookChecks: _b,
      answers: _a,
      flow: _f,
      step: _s,
      question: _q,
      readScope: _r,
      suggest: _g,
      ...rest
    } = d as PassDef
    void [_b, _a, _f, _s, _q, _r, _g]
    out.push({
      ...rest,
      name: typeof d.name === 'string' && d.name.trim() ? d.name : d.id,
      color: d.color ?? 'slate',
      ...(typeof d.question === 'string' && d.question.trim() ? { question: d.question } : {}),
      checklist: Array.isArray(d.checklist) ? d.checklist.filter((c) => typeof c === 'string') : [],
      ...(book.length ? { bookChecks: book } : {}),
      ...(book.length && Array.isArray(d.answers)
        ? {
            answers: book.map((_, i) => {
              const a = (d.answers as unknown[])[i]
              return typeof a === 'string' && (BOOK_ANSWERS as readonly string[]).includes(a)
                ? (a as BookAnswer)
                : null
            }),
          }
        : {}),
      ...(d.flow === 'read-first' || d.flow === 'direct' ? { flow: d.flow } : {}),
      ...(d.step === 'read' || d.step === 'revise' ? { step: d.step } : {}),
      ...(d.readScope && typeof d.readScope === 'object' ? { readScope: d.readScope } : {}),
      ...(d.suggest === true ? { suggest: true } : {}),
      state: d.state ?? 'todo',
      scope: d.scope && typeof d.scope === 'object' ? d.scope : { kind: 'all' },
    })
  }
  return out
}

/** The pass to do next: the first, in the writer's order, that is neither done nor running. */
export function nextPass(list: readonly PassDef[]): PassDef | null {
  return list.find((d) => d.state === 'todo' || d.state === 'paused') ?? null
}

/** Where a pass is: reading or revising (a `direct` pass only ever revises). */
export function passStep(d: Pick<PassDef, 'flow' | 'step'>): PassStep {
  return d.flow === 'read-first' ? (d.step ?? 'read') : 'revise'
}

/** The pass Revise writes in, if it still exists. */
export function activePass(p: Pick<ProjectFile, 'passes' | 'activePass'>): PassDef | null {
  if (!p.activePass) return null
  return passesOf(p).find((d) => d.id === p.activePass) ?? null
}

/** Saves the passes in order. Exactly one may be active; `activePass` follows it. */
export async function savePasses(v: Vault, next: PassDef[]): Promise<void> {
  const ids = new Set<string>()
  for (const d of next) {
    if (!ID.test(d.id)) throw new Error(`"${d.id}" is not a pass id`)
    if (ids.has(d.id)) throw new Error(`Two passes have the id "${d.id}"`)
    ids.add(d.id)
  }
  const active = next.filter((d) => d.state === 'active')
  if (active.length > 1) throw new Error('Only one pass can be active')
  await v.saveProject({ passes: next, activePass: active[0]?.id ?? null })
}

// ---------------------------------------------------------------- scenes

const isStep = (x: unknown): x is SceneStep =>
  typeof x === 'string' && (SCENE_STEPS as readonly string[]).includes(x)

/**
 * Where a scene is in every pass, from its front matter. Both shapes are read:
 * `passes: { structure: done, line: { step: doing, checks: [0, 2] } }`.
 */
export function scenePasses(n: Pick<BinderNode, 'meta'>): Record<string, ScenePass> {
  const raw = n.meta.passes
  const out: Record<string, ScenePass> = {}
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out
  for (const [id, v] of Object.entries(raw as Record<string, unknown>)) {
    if (isStep(v)) out[id] = { step: v, checks: [] }
    else if (v && typeof v === 'object') {
      const o = v as { step?: unknown; checks?: unknown }
      const checks = Array.isArray(o.checks)
        ? [...new Set(o.checks.filter((c): c is number => Number.isInteger(c) && c >= 0))].sort(
            (a, b) => a - b,
          )
        : []
      out[id] = { step: isStep(o.step) ? o.step : checks.length ? 'doing' : 'todo', checks }
    }
  }
  return out
}

/** One scene's place in one pass (not started when the front matter says nothing). */
export function scenePass(n: Pick<BinderNode, 'meta'>, pass: string): ScenePass {
  return scenePasses(n)[pass] ?? { step: 'todo', checks: [] }
}

/** The front matter value for a scene's passes: short where nothing is ticked. */
export function passesField(all: Record<string, ScenePass>): Record<string, unknown> | undefined {
  const out: Record<string, unknown> = {}
  for (const [id, p] of Object.entries(all)) {
    if (p.step === 'todo' && !p.checks.length) continue
    out[id] = p.checks.length ? { step: p.step, checks: p.checks } : p.step
  }
  return Object.keys(out).length ? out : undefined
}

/** Sets where a scene is in a pass, and which checks are ticked. Returns the new state. */
export async function setScenePass(
  v: Vault,
  scene: string,
  pass: string,
  patch: Partial<ScenePass>,
): Promise<ScenePass> {
  const n = v.node(scene)
  if (!n || n.kind !== 'scene') throw new Error(`No scene "${scene}"`)
  const all = scenePasses(n)
  const cur = all[pass] ?? { step: 'todo', checks: [] }
  const next: ScenePass = {
    step: patch.step ?? cur.step,
    checks: [...new Set(patch.checks ?? cur.checks)].sort((a, b) => a - b),
  }
  // Ticking the first item starts the scene; ticking them all does not finish it on its own.
  if (!patch.step && next.step === 'todo' && next.checks.length) next.step = 'doing'
  all[pass] = next
  await v.updateMeta(scene, { passes: passesField(all) })
  return next
}

/** Ticks or unticks one checklist item in a scene. */
export async function tickCheck(
  v: Vault,
  scene: string,
  pass: string,
  index: number,
  on: boolean,
): Promise<ScenePass> {
  const n = v.node(scene)
  if (!n) throw new Error(`No scene "${scene}"`)
  const cur = scenePass(n, pass)
  const checks = on ? [...cur.checks, index] : cur.checks.filter((c) => c !== index)
  return setScenePass(v, scene, pass, { checks })
}

/** Forgets a pass in every scene (the pass was deleted). Returns how many scenes changed. */
export async function forgetPassInScenes(v: Vault, pass: string): Promise<number> {
  let changed = 0
  for (const n of v.scenes()) {
    const all = scenePasses(n)
    if (!(pass in all)) continue
    delete all[pass]
    await v.updateMeta(n.id, { passes: passesField(all) })
    changed++
  }
  return changed
}

/** The scenes a pass covers, in book order. */
export function scenesInPass(v: Vault, d: Pick<PassDef, 'scope'>): BinderNode[] {
  const all = v.scenes()
  const s = d.scope
  if (s.kind === 'all') return all
  if (s.kind === 'scenes') {
    const ids = new Set(s.ids)
    return all.filter((n) => ids.has(n.id))
  }
  if (s.kind === 'status') {
    const vals = new Set(s.values)
    return all.filter((n) => typeof n.meta.status === 'string' && vals.has(n.meta.status))
  }
  const ids = new Set(s.ids)
  const under = new Set<string>()
  const walk = (n: BinderNode, inside: boolean) => {
    const here = inside || ids.has(n.id) || (!!n.folderId && ids.has(n.folderId))
    if (n.kind === 'scene' && here) under.add(n.id)
    for (const c of n.children) walk(c, here)
  }
  walk(v.manuscript, false)
  return all.filter((n) => under.has(n.id))
}

/** Which scenes each pass covers, worked out once per pass: for the Board's step filter. */
export function passCoverage(v: Vault): (pass: string, scene: string) => boolean {
  const sets = new Map<string, Set<string>>()
  return (pass, scene) => {
    let set = sets.get(pass)
    if (!set) {
      const d = passesOf(v.project).find((p) => p.id === pass)
      set = new Set(d ? scenesInPass(v, d).map((n) => n.id) : [])
      sets.set(pass, set)
    }
    return set.has(scene)
  }
}

export interface PassProgress {
  total: number
  todo: number
  doing: number
  done: number
  skip: number
  /** Done or skipped, out of the total, from 0 to 1. */
  ratio: number
}

/** How far a pass has got over the scenes it covers. */
export function passProgress(v: Vault, d: PassDef): PassProgress {
  const out: PassProgress = { total: 0, todo: 0, doing: 0, done: 0, skip: 0, ratio: 0 }
  for (const n of scenesInPass(v, d)) {
    out.total++
    out[scenePass(n, d.id).step]++
  }
  out.ratio = out.total ? (out.done + out.skip) / out.total : 0
  return out
}

/**
 * Starts (or resumes) a pass: it becomes the active one, the one before it is paused, and with
 * `snapshot` every scene it covers gets a named snapshot first, to compare against later.
 * Returns the snapshot name, if one was taken.
 */
export async function startPass(
  v: Vault,
  id: string,
  opts: { snapshot?: boolean; snapshotName?: string; now?: Date } = {},
): Promise<string | null> {
  const list = passesOf(v.project)
  const d = list.find((x) => x.id === id)
  if (!d) throw new Error(`No pass "${id}"`)
  const now = opts.now ?? new Date()
  let name: string | null = null
  if (opts.snapshot && !d.snapshot) {
    name = opts.snapshotName ?? `Before ${d.name}`
    for (const n of scenesInPass(v, d)) await v.takeSnapshot(n.id, name, now)
  }
  const next = list.map((x): PassDef => {
    if (x.id === id)
      return {
        ...x,
        state: 'active',
        startedAt: x.startedAt ?? now.toISOString(),
        ...(name ? { snapshot: name } : {}),
        // A pass that reads first starts by reading, and resumes where it was.
        ...(x.flow === 'read-first' ? { step: x.step ?? 'read' } : {}),
      }
    return x.state === 'active' ? { ...x, state: 'paused' } : x
  })
  await savePasses(v, next)
  return name
}

/** Pauses the active pass (Revise has nothing to write in until one starts again). */
export async function pausePass(v: Vault): Promise<void> {
  const next = passesOf(v.project).map((x): PassDef =>
    x.state === 'active' ? { ...x, state: 'paused' } : x,
  )
  await savePasses(v, next)
}

/** Marks a pass done; if it was active, no pass is active afterwards. */
export async function finishPass(v: Vault, id: string, now = new Date()): Promise<void> {
  const next = passesOf(v.project).map((x): PassDef =>
    x.id === id ? { ...x, state: 'done', doneAt: now.toISOString() } : x,
  )
  await savePasses(v, next)
}

/** Answers one of a pass's checks about the book (null takes the answer back). */
export async function answerBookCheck(
  v: Vault,
  id: string,
  index: number,
  answer: BookAnswer | null,
): Promise<void> {
  const list = passesOf(v.project)
  const d = list.find((x) => x.id === id)
  if (!d) throw new Error(`No pass "${id}"`)
  const book = d.bookChecks ?? []
  if (!Number.isInteger(index) || index < 0 || index >= book.length)
    throw new Error(`The ${d.name} has no book check ${index}`)
  const answers = book.map((_, i) => d.answers?.[i] ?? null)
  answers[index] = answer
  await savePasses(
    v,
    list.map((x) => (x.id === id ? { ...x, answers } : x)),
  )
}

/** A comment as far as passes care: its scene, whether it is open, and its task's pass. */
interface TaskLike {
  doc: string
  resolved?: boolean
  task?: { pass?: string; scenes?: string[] }
}

/** The scenes of a pass with an open task in it: what reading marked to fix, in book order. */
export function scenesMarked(v: Vault, d: PassDef, comments: readonly TaskLike[]): BinderNode[] {
  const marked = new Set(
    comments
      .filter((c) => !c.resolved && c.task?.pass === d.id)
      .flatMap((c) => [c.doc, ...(c.task?.scenes ?? [])]),
  )
  return scenesInPass(v, d).filter((n) => marked.has(n.id))
}

/**
 * Ends a pass's reading: it moves on to revising. With `only`, Revise covers those scenes alone
 * (the ones reading marked) and the scope it had is kept, so `widenPass` can give it back.
 */
export async function doneReading(v: Vault, id: string, only?: string[]): Promise<void> {
  const list = passesOf(v.project)
  const d = list.find((x) => x.id === id)
  if (!d) throw new Error(`No pass "${id}"`)
  const narrowed = !!only?.length
  await savePasses(
    v,
    list.map((x): PassDef =>
      x.id === id
        ? {
            ...x,
            step: 'revise',
            ...(narrowed
              ? { scope: { kind: 'scenes', ids: [...only] }, readScope: x.readScope ?? x.scope }
              : {}),
          }
        : x,
    ),
  )
}

/** Gives a pass back the scope it had before reading narrowed it. */
export async function widenPass(v: Vault, id: string): Promise<void> {
  const list = passesOf(v.project)
  const d = list.find((x) => x.id === id)
  if (!d?.readScope) return
  const { readScope, ...rest } = d
  await savePasses(
    v,
    list.map((x) => (x.id === id ? { ...rest, scope: readScope } : x)),
  )
}

/** Goes back to reading (a `read-first` pass that is revising). */
export async function backToReading(v: Vault, id: string): Promise<void> {
  const list = passesOf(v.project)
  await savePasses(
    v,
    list.map((x) => (x.id === id && x.flow === 'read-first' ? { ...x, step: 'read' } : x)),
  )
}

/** What a pass came to, for the Finish card: scenes, tasks and the book's answers. */
export interface PassWrapUp {
  scenes: PassProgress
  tasks: { open: number; resolved: number }
  answers: { check: string; answer: BookAnswer | null }[]
  /** The snapshot to compare against, when one was taken. */
  snapshot: string | null
}

export function passWrapUp(v: Vault, d: PassDef, comments: readonly TaskLike[]): PassWrapUp {
  const mine = comments.filter((c) => c.task?.pass === d.id)
  return {
    scenes: passProgress(v, d),
    tasks: {
      open: mine.filter((c) => !c.resolved).length,
      resolved: mine.filter((c) => c.resolved).length,
    },
    answers: (d.bookChecks ?? []).map((check, i) => ({ check, answer: d.answers?.[i] ?? null })),
    snapshot: d.snapshot ?? null,
  }
}

/**
 * What an agent or a plugin is told about the passes: definitions, the active one, and each
 * scene's place, in book order.
 */
export interface PassesSummary {
  active: string | null
  passes: (PassDef & { progress: PassProgress })[]
  scenes: { id: string; title: string; passes: Record<string, ScenePass> }[]
}

export function passesSummary(v: Vault, opts: { hidden?: (n: BinderNode) => boolean } = {}) {
  const passes = passesOf(v.project)
  const out: PassesSummary = {
    active: activePass(v.project)?.id ?? null,
    passes: passes.map((d) => ({ ...d, progress: passProgress(v, d) })),
    scenes: v
      .scenes()
      .filter((n) => !opts.hidden?.(n))
      .map((n) => ({ id: n.id, title: n.title, passes: scenePasses(n) })),
  }
  return out
}

// ---------------------------------------------------------------- Shiro's answers

/** What Shiro found for one of a pass's checks in one scene. It never ticks the check. */
export interface CheckVerdict {
  verdict: 'holds' | 'shaky' | 'not-yet'
  quote: string
  why: string
}

/** Shiro's answers for one scene in one pass, with the text they were made from. */
export interface SceneVerdicts {
  /** The scene's text hash when Shiro read it: a different hash means the writer edited since. */
  hash: string
  at: string
  model: string
  /** By check, as the checklist reads: a renamed check has no answer until asked again. */
  checks: Record<string, CheckVerdict>
}

const VERDICTS_DIR = '.shiro/private/pass-checks'
const verdictsPath = (pass: string) => `${VERDICTS_DIR}/${pass}.json`

/** Shiro's answers for a pass, by scene id. */
export async function readVerdicts(
  fs: Vault['fs'],
  pass: string,
): Promise<Record<string, SceneVerdicts>> {
  try {
    const raw = JSON.parse(await fs.read(verdictsPath(pass))) as Record<string, SceneVerdicts>
    return raw && typeof raw === 'object' ? raw : {}
  } catch {
    return {}
  }
}

export async function saveVerdicts(
  fs: Vault['fs'],
  pass: string,
  scene: string,
  v: SceneVerdicts,
): Promise<void> {
  const all = await readVerdicts(fs, pass)
  all[scene] = v
  if (!(await fs.exists(VERDICTS_DIR))) await fs.mkdir(VERDICTS_DIR)
  await fs.write(verdictsPath(pass), JSON.stringify(all, null, 2))
}
