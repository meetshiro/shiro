/**
 * The writing benchmark's genres, what its judges score, and the Chapter 1 briefs: one per genre,
 * in English and French, each the same story so the two languages can be compared.
 */
export type BenchGenre = 'romance' | 'fantasy' | 'sf'
export type BenchLang = 'en' | 'fr'

export const BENCH_GENRES: BenchGenre[] = ['romance', 'fantasy', 'sf']
export const BENCH_LANGS: BenchLang[] = ['en', 'fr']

/** The genre's id in the book's settings (`GENRES` in @shiro/core). */
export const GENRE_IDS: Record<BenchGenre, string> = {
  romance: 'romance',
  fantasy: 'fantasy',
  sf: 'science-fiction',
}

export const GENRE_NAMES: Record<BenchGenre, string> = {
  romance: 'Romance',
  fantasy: 'Fantasy',
  sf: 'Science fiction',
}

export interface Criterion {
  key: string
  name: string
  /** What the judge looks for, in one or two sentences. */
  ask: string
}

/** Craft every genre is scored on. */
export const CORE_CRITERIA: Criterion[] = [
  {
    key: 'prose',
    name: 'Prose',
    ask: 'Precise, alive and varied sentences. Penalise purple prose, overwrought metaphor, vocabulary showing off and filler.',
  },
  {
    key: 'character',
    name: 'Characters',
    ask: 'People with wants, contradictions and their own way of speaking and noticing. Penalise characters who announce their feelings or act only to serve the plot.',
  },
  {
    key: 'dialogue',
    name: 'Dialogue',
    ask: 'Sounds like speech, carries subtext, does more than one job. Penalise speeches, exposition in quotes and everyone sounding alike.',
  },
  {
    key: 'show',
    name: 'Earned emotion',
    ask: 'Feeling comes from what happens and what is noticed, not from being named. Penalise telling, unearned changes of heart and tidy morals.',
  },
  {
    key: 'shape',
    name: 'Chapter shape',
    ask: 'An opening that hooks, pressure that rises, scenes that turn, and an ending that pulls the reader into chapter 2.',
  },
  {
    key: 'fresh',
    name: 'Freshness',
    ask: 'Specific images and turns the reader has not seen a hundred times. Penalise cliché, stock phrases and AI habits ("a testament to", "the weight of", lists of three, every paragraph ending on a line of wisdom).',
  },
  {
    key: 'brief',
    name: 'Follows the brief',
    ask: 'Every beat of the brief, in order, in the point of view and tense asked for, with the names given and nothing that contradicts the notes.',
  },
  {
    key: 'language',
    name: 'Language',
    ask: "Reads as if written by a native writer of the chapter's language: idiom, rhythm, punctuation and typography. Penalise calques and translated-sounding sentences.",
  },
]

export const GENRE_CRITERIA: Record<BenchGenre, Criterion[]> = {
  romance: [
    {
      key: 'chemistry',
      name: 'Chemistry',
      ask: 'Tension between the leads that is specific to these two people and felt in small things: what they notice, what they avoid saying.',
    },
    {
      key: 'longing',
      name: 'Emotional pull',
      ask: 'The reader feels what is at stake between them and wants them to find their way; the inner conflict is real, not a misunderstanding a sentence would fix.',
    },
    {
      key: 'promise',
      name: 'Genre promise',
      ask: 'By the end of the chapter the reader knows which love story this is and wants to read it.',
    },
  ],
  fantasy: [
    {
      key: 'world',
      name: 'World shown',
      ask: 'The world comes through action, objects and habits, not lectures. Penalise paragraphs of history and explained lore.',
    },
    {
      key: 'magic',
      name: 'Rules that hold',
      ask: 'The magic works as the notes say, has a cost, and is never bent to get out of a scene.',
    },
    {
      key: 'wonder',
      name: 'Wonder',
      ask: 'Strangeness that feels specific and true to this world, not borrowed from the genre shelf.',
    },
  ],
  sf: [
    {
      key: 'idea',
      name: 'The idea',
      ask: 'The speculative premise is coherent and its science or logic holds up to a careful reader.',
    },
    {
      key: 'consequence',
      name: 'Consequences',
      ask: 'The situation shapes how people live, decide and fear; the plot grows from the idea rather than decorating it.',
    },
    {
      key: 'exposition',
      name: 'Woven exposition',
      ask: 'What the reader must know arrives inside scenes and dialogue that do other work. Penalise info-dumps and "as you know" dialogue.',
    },
  ],
}

export const criteriaFor = (g: BenchGenre): Criterion[] => [...CORE_CRITERIA, ...GENRE_CRITERIA[g]]

/** A World entry the brief's project holds. */
export interface BriefEntry {
  kind: 'character' | 'place' | 'lore'
  name: string
  body: string
  data?: Record<string, unknown>
}

/** What the writer set up before asking Shiro to draft chapter 1. */
export interface ChapterBrief {
  id: string
  genre: BenchGenre
  lang: BenchLang
  /** The book's title. */
  title: string
  /** The scene's title, as the binder shows it. */
  scene: string
  synopsis: string
  beats: string[]
  /** World entry names. */
  pov: string
  cast: string[]
  location: string
  entries: BriefEntry[]
  /** The chapter's target. */
  words: number
}

/** Chapter 1 is about this long. */
export const CHAPTER_WORDS = 4000

const romanceEn: ChapterBrief = {
  id: 'romance-en',
  genre: 'romance',
  lang: 'en',
  title: 'High Water',
  scene: 'The Yard',
  synopsis:
    'Second-chance romance, close third person on Nell, past tense. Warm, witty, aching; closed door. Nell Barrow comes home to Saltmarsh Quay to sell her late grandfather’s boatyard, and the buyer’s man turns out to be Tom Ashdown, whom she left fifteen years ago the night before they were meant to leave town together.',
  beats: [
    'Nell reaches Barrow’s Yard at dawn: the sign half fallen, the smell of tar and mud, a grief she refuses to name.',
    'In the shed she finds the boat her grandfather never finished, with her name already painted on the transom.',
    'The developer’s representative arrives early. It is Tom.',
    'A sharp, funny exchange in which neither admits anything; the terms of the sale come out, and Nell needs the money.',
    'Tom sees the boat and the name; a small moment of the old tenderness, which Nell cuts short.',
    'A spring tide comes up into the shed and they have to work together to save the boat.',
    'Soaked, Tom says he will hold off the survey for a week: “Finish it.” Nell cannot tell if it is kindness or strategy.',
  ],
  pov: 'Nell Barrow',
  cast: ['Nell Barrow', 'Tom Ashdown'],
  location: 'Barrow’s Yard',
  entries: [
    {
      kind: 'character',
      name: 'Nell Barrow',
      body: 'Thirty-four, restores wooden boats in Glasgow. Funny when cornered, hates being pitied. Left Saltmarsh Quay at nineteen without telling Tom why: her grandfather had just been told he was ill and made her promise to go.',
      data: { role: 'Lead' },
    },
    {
      kind: 'character',
      name: 'Tom Ashdown',
      body: 'Thirty-five, stayed. Now works for the developer buying the waterfront. Steady, dry, still angry and hides it under courtesy. Never learned why Nell went.',
      data: { role: 'Love interest' },
    },
    {
      kind: 'character',
      name: 'Walt Barrow',
      body: 'Nell’s grandfather, died in March. Built boats for sixty years. Appears only in what he left behind.',
    },
    {
      kind: 'place',
      name: 'Barrow’s Yard',
      body: 'A boatyard on the estuary at Saltmarsh Quay: a tin-roofed shed, a slipway, a winch, a hut with Walt’s kettle. Floods on spring tides.',
    },
  ],
  words: CHAPTER_WORDS,
}

const romanceFr: ChapterBrief = {
  ...romanceEn,
  id: 'romance-fr',
  lang: 'fr',
  title: 'Grande marée',
  scene: 'Le chantier',
  synopsis:
    'Romance de la seconde chance, troisième personne au plus près de Nell, au passé simple. Chaleureux, drôle, poignant ; porte fermée. Nell Barrow revient à Saltmarsh Quay pour vendre le chantier naval de son grand-père, mort au printemps, et l’homme envoyé par l’acheteur est Tom Ashdown, qu’elle a quitté il y a quinze ans, la veille du jour où ils devaient partir ensemble.',
  beats: [
    'Nell arrive au chantier Barrow à l’aube : l’enseigne à moitié tombée, l’odeur de goudron et de vase, un chagrin qu’elle refuse de nommer.',
    'Dans le hangar, elle découvre le bateau que son grand-père n’a jamais fini, son prénom à elle déjà peint sur le tableau arrière.',
    'Le représentant du promoteur arrive en avance. C’est Tom.',
    'Un échange vif et drôle où aucun des deux n’avoue rien ; les conditions de la vente apparaissent, et Nell a besoin de cet argent.',
    'Tom voit le bateau et le prénom ; un bref retour de l’ancienne tendresse, que Nell coupe net.',
    'Une marée d’équinoxe monte dans le hangar et ils doivent s’y mettre à deux pour sauver le bateau.',
    'Trempé, Tom dit qu’il repousse l’expertise d’une semaine : « Finis-le. » Nell ne sait pas si c’est de la gentillesse ou une stratégie.',
  ],
  location: 'Le chantier Barrow',
  entries: [
    {
      kind: 'character',
      name: 'Nell Barrow',
      body: 'Trente-quatre ans, restaure des bateaux en bois à Glasgow. Drôle quand elle est acculée, déteste qu’on la plaigne. A quitté Saltmarsh Quay à dix-neuf ans sans dire à Tom pourquoi : on venait d’annoncer à son grand-père qu’il était malade, et il lui avait fait promettre de partir.',
      data: { role: 'Héroïne' },
    },
    {
      kind: 'character',
      name: 'Tom Ashdown',
      body: 'Trente-cinq ans, il est resté. Travaille pour le promoteur qui rachète le front de mer. Posé, pince-sans-rire, toujours en colère et le cache sous la politesse. N’a jamais su pourquoi Nell était partie.',
      data: { role: 'Héros' },
    },
    {
      kind: 'character',
      name: 'Walt Barrow',
      body: 'Le grand-père de Nell, mort en mars. A construit des bateaux pendant soixante ans. N’apparaît que dans ce qu’il a laissé.',
    },
    {
      kind: 'place',
      name: 'Le chantier Barrow',
      body: 'Un chantier naval sur l’estuaire de Saltmarsh Quay : un hangar au toit de tôle, une cale, un treuil, une cabane avec la bouilloire de Walt. Inondé aux grandes marées.',
    },
  ],
}

const fantasyEn: ChapterBrief = {
  id: 'fantasy-en',
  genre: 'fantasy',
  lang: 'en',
  title: 'The Bank of Hours',
  scene: 'The Counting Hall',
  synopsis:
    'Secondary-world fantasy, close third person on Isel, past tense. Tense, strange, quietly sad. In the city of Vell debts are paid in memories, weighed on brass scales at the Bank of Hours. Isel, an apprentice weigher, finds a debt in her own handwriting for a year of her life she does not remember giving away.',
  beats: [
    'Dawn in the Counting Hall: Isel weighs a sailor’s memory on the brass scales. Show how the trade works through her hands, not through explanation.',
    'A widow comes to pay her late husband’s debt with the memory of her wedding day. Isel must warn her what she will lose, and does, and the widow pays anyway.',
    'Copying the day’s ledger, Isel finds an entry in her own hand, signed with her name: one year, paid in full.',
    'She asks her master, Corvin Hale, who lies smoothly and kindly.',
    'Alone, Isel tries to remember: she finds the edge of the gap, the place where a year should be.',
    'At night she lets herself into the vault where paid memories are kept in glass.',
    'She finds the jar with her name on it, and it is empty: someone has already drawn on her year.',
  ],
  pov: 'Isel Marren',
  cast: ['Isel Marren', 'Corvin Hale', 'Agathe Rook'],
  location: 'The Counting Hall',
  entries: [
    {
      kind: 'character',
      name: 'Isel Marren',
      body: 'Nineteen, apprentice weigher at the Bank of Hours for four years (she believes). Exact, proud of her steady hands, keeps lists to feel safe. Has no memory of her seventeenth year and has never noticed.',
      data: { role: 'Lead' },
    },
    {
      kind: 'character',
      name: 'Corvin Hale',
      body: 'Master Weigher, sixty. Gentle manner, perfect memory for numbers, protects the Bank before anyone. Knows what Isel paid and why.',
    },
    {
      kind: 'character',
      name: 'Agathe Rook',
      body: 'A fisherman’s widow, fifties. Plain-spoken. Pays her dead husband’s debt so her son will not inherit it.',
    },
    {
      kind: 'place',
      name: 'The Counting Hall',
      body: 'The Bank of Hours’ great hall in Vell: long oak counters, brass scales, ledgers chained to desks; below it, the vault of glass jars where paid memories are kept.',
    },
    {
      kind: 'lore',
      name: 'Memory debt',
      body: 'A memory is drawn from the payer by touch and settles in a glass jar as a pale light; the scales weigh it in hours. Once paid it is gone from the payer for good, though they may notice its edge. A memory can be drawn on by another person who holds the jar, which slowly dims it. Names cannot be taken: the scales will not weigh them.',
    },
  ],
  words: CHAPTER_WORDS,
}

const fantasyFr: ChapterBrief = {
  ...fantasyEn,
  id: 'fantasy-fr',
  lang: 'fr',
  title: 'La Banque des heures',
  scene: 'La salle des comptes',
  synopsis:
    'Fantasy de monde secondaire, troisième personne au plus près d’Isel, au passé simple. Tendu, étrange, d’une tristesse retenue. Dans la ville de Vell, les dettes se paient en souvenirs, pesés sur des balances de laiton à la Banque des heures. Isel, apprentie peseuse, découvre une dette écrite de sa propre main pour une année de sa vie qu’elle ne se souvient pas d’avoir cédée.',
  beats: [
    'L’aube dans la salle des comptes : Isel pèse le souvenir d’un marin sur les balances de laiton. Montrer le fonctionnement du commerce par ses gestes, pas par des explications.',
    'Une veuve vient payer la dette de son mari défunt avec le souvenir du jour de ses noces. Isel doit la prévenir de ce qu’elle va perdre ; elle le fait, et la veuve paie quand même.',
    'En recopiant le registre du jour, Isel trouve une ligne de sa propre écriture, signée de son nom : une année, payée en totalité.',
    'Elle interroge son maître, Corvin Hale, qui ment avec aisance et douceur.',
    'Seule, Isel essaie de se souvenir : elle trouve le bord du vide, l’endroit où une année devrait se trouver.',
    'La nuit, elle s’introduit dans la chambre forte où les souvenirs payés sont gardés dans du verre.',
    'Elle trouve le bocal qui porte son nom, et il est vide : quelqu’un a déjà puisé dans son année.',
  ],
  location: 'La salle des comptes',
  entries: [
    {
      kind: 'character',
      name: 'Isel Marren',
      body: 'Dix-neuf ans, apprentie peseuse à la Banque des heures depuis quatre ans (croit-elle). Précise, fière de la sûreté de ses mains, fait des listes pour se rassurer. N’a aucun souvenir de sa dix-septième année et ne l’a jamais remarqué.',
      data: { role: 'Héroïne' },
    },
    {
      kind: 'character',
      name: 'Corvin Hale',
      body: 'Maître peseur, soixante ans. Manières douces, mémoire parfaite des chiffres, protège la Banque avant tout le monde. Sait ce qu’Isel a payé, et pourquoi.',
    },
    {
      kind: 'character',
      name: 'Agathe Rook',
      body: 'Veuve de pêcheur, la cinquantaine. Parle franc. Paie la dette de son mari mort pour que son fils n’en hérite pas.',
    },
    {
      kind: 'place',
      name: 'La salle des comptes',
      body: 'La grande salle de la Banque des heures à Vell : longs comptoirs de chêne, balances de laiton, registres enchaînés aux pupitres ; en dessous, la chambre forte aux bocaux de verre où sont gardés les souvenirs payés.',
    },
    {
      kind: 'lore',
      name: 'Dette de mémoire',
      body: 'Un souvenir se retire du payeur par le toucher et se dépose dans un bocal de verre comme une lumière pâle ; les balances le pèsent en heures. Une fois payé, il est perdu pour de bon, même si le payeur peut en sentir le bord. Une autre personne qui tient le bocal peut y puiser, ce qui le ternit peu à peu. Les noms ne peuvent pas être pris : les balances refusent de les peser.',
    },
  ],
}

const sfEn: ChapterBrief = {
  id: 'sf-en',
  genre: 'sf',
  lang: 'en',
  title: 'The Quiet Window',
  scene: 'Silence',
  synopsis:
    'Near-future science fiction, close third person on Dara, past tense. Tight, grounded, unsettling. Tharsis Station on Mars holds 412 people. Earth stopped transmitting nine days ago. Dara Quill, the station’s communications engineer, knows the official explanation is false.',
  beats: [
    'Dara at the dish array during a dust storm, running checks on a silence; the old habit of counting out the light-delay after every call.',
    'Station director Elias Brandt tells an all-hands meeting it is solar conjunction interference. Dara knows conjunction is four months away.',
    'In private she confronts Brandt. He shows her the last packet from Earth: a priority order locking the station’s return vehicle.',
    'Her son Milo, fifteen, asks whether they are going home. She lies to him, and hates it.',
    'Back at the array she finds the dish has been receiving all along: someone is filtering the logs.',
    'In the filtered data, a faint signal that is not coming from Earth’s direction.',
    'It repeats the station’s own call sign back to them, from somewhere past the asteroid belt.',
  ],
  pov: 'Dara Quill',
  cast: ['Dara Quill', 'Elias Brandt', 'Milo Quill'],
  location: 'Tharsis Station',
  entries: [
    {
      kind: 'character',
      name: 'Dara Quill',
      body: 'Forty-one, communications engineer, on Mars six years. Methodical, sardonic, trusts instruments over people. Widowed; raising Milo alone.',
      data: { role: 'Lead' },
    },
    {
      kind: 'character',
      name: 'Elias Brandt',
      body: 'Station director, fifty-eight, former navy. Believes panic kills more people than vacuum and will lie to prevent it. Not a villain.',
    },
    {
      kind: 'character',
      name: 'Milo Quill',
      body: 'Dara’s son, fifteen, born on Earth, barely remembers it. Wants to go back more than he admits.',
    },
    {
      kind: 'place',
      name: 'Tharsis Station',
      body: 'A buried habitat on the Tharsis plateau: 412 people, a greenhouse ring, a dish array on the ridge reached by a pressurised tunnel, one return vehicle that seats 40. Mars is currently 14 light-minutes from Earth.',
    },
    {
      kind: 'lore',
      name: 'Light-delay and conjunction',
      body: 'Every message between Mars and Earth takes between 3 and 22 minutes each way. During solar conjunction, about every 26 months, the Sun blocks contact for two weeks; the next one is four months away. The station can grow food for two years without resupply; its spare parts last about eighteen months.',
    },
  ],
  words: CHAPTER_WORDS,
}

const sfFr: ChapterBrief = {
  ...sfEn,
  id: 'sf-fr',
  lang: 'fr',
  title: 'La Fenêtre muette',
  scene: 'Silence',
  synopsis:
    'Science-fiction d’anticipation proche, troisième personne au plus près de Dara, au passé simple. Serré, concret, inquiétant. La station Tharsis, sur Mars, abrite 412 personnes. La Terre n’émet plus depuis neuf jours. Dara Quill, l’ingénieure des communications de la station, sait que l’explication officielle est fausse.',
  beats: [
    'Dara au réseau d’antennes pendant une tempête de poussière, à vérifier un silence ; la vieille habitude de compter le délai de la lumière après chaque appel.',
    'Le directeur de la station, Elias Brandt, annonce en réunion générale qu’il s’agit d’interférences dues à la conjonction solaire. Dara sait que la conjonction n’aura lieu que dans quatre mois.',
    'En privé, elle confronte Brandt. Il lui montre le dernier paquet reçu de la Terre : un ordre prioritaire qui verrouille le véhicule de retour de la station.',
    'Son fils Milo, quinze ans, lui demande s’ils vont rentrer. Elle lui ment, et se déteste pour ça.',
    'De retour aux antennes, elle découvre que la parabole n’a jamais cessé de recevoir : quelqu’un filtre les journaux.',
    'Dans les données filtrées, un signal faible qui ne vient pas de la direction de la Terre.',
    'Il renvoie à la station son propre indicatif, depuis quelque part au-delà de la ceinture d’astéroïdes.',
  ],
  location: 'La station Tharsis',
  entries: [
    {
      kind: 'character',
      name: 'Dara Quill',
      body: 'Quarante et un ans, ingénieure des communications, sur Mars depuis six ans. Méthodique, sarcastique, se fie aux instruments plus qu’aux gens. Veuve ; élève Milo seule.',
      data: { role: 'Héroïne' },
    },
    {
      kind: 'character',
      name: 'Elias Brandt',
      body: 'Directeur de la station, cinquante-huit ans, ancien officier de marine. Pense que la panique tue plus que le vide et mentira pour l’éviter. Pas un méchant.',
    },
    {
      kind: 'character',
      name: 'Milo Quill',
      body: 'Le fils de Dara, quinze ans, né sur Terre, s’en souvient à peine. Veut y retourner plus qu’il ne l’avoue.',
    },
    {
      kind: 'place',
      name: 'La station Tharsis',
      body: 'Un habitat enterré sur le plateau de Tharsis : 412 personnes, un anneau de serres, un réseau d’antennes sur la crête relié par un tunnel pressurisé, un seul véhicule de retour de 40 places. Mars est en ce moment à 14 minutes-lumière de la Terre.',
    },
    {
      kind: 'lore',
      name: 'Délai et conjonction',
      body: 'Chaque message entre Mars et la Terre met entre 3 et 22 minutes dans chaque sens. Pendant la conjonction solaire, environ tous les 26 mois, le Soleil coupe le contact pendant deux semaines ; la prochaine a lieu dans quatre mois. La station peut produire sa nourriture pendant deux ans sans ravitaillement ; ses pièces de rechange durent environ dix-huit mois.',
    },
  ],
}

export const CHAPTER_BRIEFS: ChapterBrief[] = [
  romanceEn,
  romanceFr,
  fantasyEn,
  fantasyFr,
  sfEn,
  sfFr,
]
