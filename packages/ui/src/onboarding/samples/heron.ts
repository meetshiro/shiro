// The fiction sample for writers who keep AI off: "The Light at Heron Point", a short novel
// taken all the way, from its plan to its editions. It is the book Ines Calder writes in "The
// Margin" (novel.ts), finished, and it carries every part of a project Shiro shows without AI:
// a structure with a beat on each card, scene beats, plotlines, a rating field and its chart,
// collections, a flashback, snapshots, a parked take, comments and readers' notes, stash, a
// finished set of revision passes, a World with relations over time, who knows what, a map, a
// whiteboard, a mind map, a style sheet and a kind of its own, templates, an inbox note, and the
// Publish matter (cover, pen name, blurb, two editions and a style). It carries nothing of
// Shiro's AI and no writing days, which would count in the writer's own progress.
// English only for now. The prose is in heron-text.ts.

import { BUILTIN_STRUCTURE_FILES, passFromTemplate, type PassTemplate } from '@shiro/core'
import { HANDOVER_ODILE, NIGHT_CLIMB_FIRST_DRAFT, SCENES } from './heron-text'

const json = (v: unknown) => `${JSON.stringify(v, null, 2)}\n`
/** Front matter as YAML: every value written as JSON, which YAML reads as it is. */
const yaml = (o: Record<string, unknown>) =>
  Object.entries(o)
    .filter(([, v]) => v !== undefined)
    .map(([k, v]) => `${k}: ${JSON.stringify(v)}`)
    .join('\n')
const page = (front: Record<string, unknown>, body = '') =>
  `---\n${yaml(front)}\n---\n\n${body.trim()}\n`

// ---------------------------------------------------------------- the people and places

const M = '[[Marguerite Aubry]]'
const SAMI = '[[Sami Haddad]]'
const ODILE = '[[Odile Kerhervé]]'
const JULES = '[[Jules Kerhervé]]'
const YANN = '[[Yann Kerhervé]]'
const EMILE = '[[Émile Aubry]]'

/** World entry ids, for the map's pins and the bookmarks. */
const W = {
  marguerite: 'HERONW001',
  sami: 'HERONW002',
  odile: 'HERONW003',
  jules: 'HERONW004',
  yann: 'HERONW005',
  emile: 'HERONW006',
  claire: 'HERONW007',
  sorrel: 'HERONW010',
  point: 'HERONW011',
  light: 'HERONW012',
  house: 'HERONW013',
  slip: 'HERONW014',
  anchor: 'HERONW015',
  pier: 'HERONW016',
  teeth: 'HERONW017',
  channel: 'HERONW018',
  secret: 'HERONW060',
} as const

// ---------------------------------------------------------------- the scenes

interface SceneDef {
  path: string
  synopsis: string
  meta: Record<string, unknown>
}

/** Each scene's file and details, in book order: the Board's cards. */
const SCENE_DEFS: Record<string, SceneDef> = {
  HERON0101: {
    path: 'Manuscript/01 The Keeper/01 Night Climb.md',
    synopsis: 'A hundred and eight stairs for a light that has not needed her in eleven years.',
    meta: {
      label: 'Present',
      pov: M,
      mentioned: [ODILE],
      location: '[[Heron Point light]]',
      story_time: '2025-11-17 23:00',
      duration: '1h',
      keywords: ['Logbook'],
      plotlines: ['The keeper'],
      plot_beats: { 'The keeper': 'She climbs for no one, and leaves the letter unopened.' },
      structure_beat: 'Hook',
      beats: [
        'Keep the light, as every night',
        'The letter under the salt; the north window',
        'She climbs anyway, and breaks her rule for a moment',
      ],
      tension: 2,
    },
  },
  HERON0102: {
    path: 'Manuscript/01 The Keeper/02 The Letter.md',
    synopsis: 'The Authority sends an engineer. She will give him everything, on the thirtieth.',
    meta: {
      label: 'Present',
      pov: SAMI,
      cast: [M],
      location: "[[The keeper's house]]",
      story_time: '2025-11-18 10:00',
      duration: '1h',
      keywords: ['Logbook'],
      plotlines: ['The keeper', 'The log'],
      plot_beats: { 'The log': 'Sami hears of the logbooks, going back to 1879.' },
      structure_beat: 'Inciting incident',
      beats: [
        'Get the handover signed',
        'She gives him everything but the logbooks, until the thirtieth',
        'Yes, but: a handshake, and "after the last night"',
      ],
      tension: 3,
    },
  },
  HERON0103: {
    path: 'Manuscript/01 The Keeper/03 The Anchor.md',
    synopsis: 'Tuesday at the café, where she and Odile have not talked for twenty-seven years.',
    meta: {
      label: 'The town',
      pov: M,
      cast: [ODILE, JULES],
      mentioned: [YANN],
      location: '[[The Anchor]]',
      story_time: '2025-11-18 16:10',
      duration: '45m',
      keywords: ['Tuesday', 'The Teeth'],
      plotlines: ['The keeper', 'Jules'],
      plot_beats: { Jules: 'Jules wants off the island, through the Teeth.' },
      structure_beat: 'Plot point one',
      beats: [
        'Tell Odile she is leaving',
        'Jules and the Teeth; twenty-seven years of silence',
        'She will keep the last night. "Then who is it for?"',
      ],
      tension: 4,
    },
  },
  HERON0201: {
    path: 'Manuscript/02 The Logbooks/01 Fourteenth of November.md',
    synopsis: '1998. She keeps the watch so her father can sleep, and falls asleep herself.',
    meta: {
      label: '1998',
      frame: 'flashback',
      pov: M,
      cast: [EMILE, ODILE],
      mentioned: [YANN],
      location: '[[Heron Point light]]',
      story_time: '1998-11-14 22:00',
      duration: '9h',
      keywords: ['Storm', 'Logbook', 'The Teeth'],
      plotlines: ['The log'],
      plot_beats: { 'The log': 'Her father takes the watch, and never says what he saw.' },
      structure_beat: 'Rising action',
      beats: [
        'Keep the watch so her father can sleep',
        'The storm sings her to sleep',
        'The Annick on the Teeth. "It was you."',
      ],
      tension: 7,
    },
  },
  HERON0202: {
    path: 'Manuscript/02 The Logbooks/02 The Taped Book.md',
    synopsis: 'The tape gives way, and Sami reads what her father wrote that night.',
    meta: {
      label: 'Present',
      pov: SAMI,
      mentioned: [M, EMILE, YANN, ODILE],
      location: '[[Heron Point light]]',
      story_time: '2025-11-20 21:00',
      duration: '1h',
      keywords: ['Logbook'],
      plotlines: ['The log'],
      plot_beats: { 'The log': 'The reader learns the truth, before Marguerite.' },
      structure_beat: 'Midpoint',
      beats: [
        'Finish the inventory of the watch room',
        'The taped book falls open at the fourteenth of November',
        'He knows, and writes nothing down',
      ],
      tension: 6,
    },
  },
  HERON0203: {
    path: 'Manuscript/02 The Logbooks/03 The Teeth.md',
    synopsis: 'Jules buys a boat. The keeper teaches him one signal.',
    meta: {
      label: 'The town',
      pov: JULES,
      cast: [M],
      mentioned: [YANN, ODILE],
      location: '[[The old slip]]',
      story_time: '2025-11-21 15:00',
      duration: '1h',
      keywords: ['The Teeth'],
      plotlines: ['Jules'],
      plot_beats: { Jules: 'The Petrel, and "three long, go south".' },
      structure_beat: 'Crisis',
      beats: [
        'Learn the Petrel and plan the crossing',
        'The keeper will not bless the Teeth',
        'Three long: go south',
      ],
      tension: 5,
    },
  },
  HERON0301: {
    path: 'Manuscript/03 The Storm/01 Warning.md',
    synopsis: 'Jules is out in the gale. Odile remembers a promise she made in 2004.',
    meta: {
      label: 'The town',
      pov: ODILE,
      cast: [M],
      mentioned: [JULES, EMILE],
      location: '[[The Anchor]]',
      story_time: '2025-11-25 07:00',
      duration: '11h',
      keywords: ['Storm', 'Tuesday'],
      plotlines: ['Jules', 'The log'],
      plot_beats: { 'The log': 'Odile has known since 2004.', Jules: 'The engine fails.' },
      structure_beat: 'Plot point two',
      beats: [
        'Get through the day, cross',
        'The call; the promise in the hospital',
        'She knocks on the red door',
      ],
      tension: 8,
    },
  },
  HERON0302: {
    path: 'Manuscript/03 The Storm/02 Midnight.md',
    synopsis: 'The power fails, and the light goes out. She cannot climb the stairs.',
    meta: {
      label: 'Present',
      pov: M,
      cast: [ODILE, SAMI],
      location: '[[Heron Point light]]',
      story_time: '2025-11-25 23:58',
      duration: '15m',
      keywords: ['Storm'],
      plotlines: ['The keeper', 'Jules'],
      plot_beats: { 'The keeper': 'She climbs, and looks out of the north window.' },
      structure_beat: 'Climax',
      beats: ['Light the old lamp', 'She cannot climb', 'Three long, from the north window'],
      tension: 10,
    },
  },
  HERON0303: {
    path: 'Manuscript/03 The Storm/03 Coming in Blind.md',
    synopsis: 'Jules rows for the light, until the light tells him to turn away from it.',
    meta: {
      label: 'The town',
      pov: JULES,
      cast: [SAMI, ODILE],
      mentioned: [M],
      location: '[[The Teeth]]',
      story_time: '2025-11-26 00:15',
      duration: '30m',
      keywords: ['Storm', 'The Teeth'],
      plotlines: ['Jules'],
      plot_beats: { Jules: 'He turns south, and comes home.' },
      structure_beat: 'Climax',
      beats: ['Row for the light', 'The light stops; the Teeth', 'He turns south, and comes home'],
      tension: 10,
    },
  },
  HERON0401: {
    path: 'Manuscript/04 The Last Keeper/01 The Sentence.md',
    synopsis: 'Winding the clockwork till dawn, she says it out loud to the glass.',
    meta: {
      label: 'Present',
      pov: M,
      cast: [ODILE],
      mentioned: [YANN, SAMI, JULES],
      location: '[[Heron Point light]]',
      story_time: '2025-11-26 01:00',
      duration: '6h',
      keywords: ['Logbook'],
      plotlines: ['The keeper'],
      plot_beats: { 'The keeper': '"I was asleep, and I\'m sorry."' },
      structure_beat: 'Climax',
      beats: ['Keep the light till dawn', 'Who it was for', 'She says it; Odile climbs the stairs'],
      tension: 7,
    },
  },
  HERON0402: {
    path: 'Manuscript/04 The Last Keeper/02 Morning.md',
    synopsis: 'Sami brings her the book. "He came anyway."',
    meta: {
      label: 'Present',
      pov: SAMI,
      cast: [M, ODILE],
      mentioned: [EMILE, YANN, JULES],
      location: '[[Heron Point light]]',
      story_time: '2025-11-26 07:30',
      duration: '1h',
      keywords: ['Logbook'],
      plotlines: ['The log', 'The keeper'],
      plot_beats: { 'The log': "Marguerite reads her father's page." },
      structure_beat: 'Resolution',
      beats: ['Give her the book', "Odile's promise of 2004", '"He came anyway"'],
      tension: 6,
    },
  },
  HERON0403: {
    path: 'Manuscript/04 The Last Keeper/03 Handover.md',
    synopsis: 'The last night, she does not climb the stairs. In the morning she signs.',
    meta: {
      label: 'Present',
      pov: M,
      cast: [ODILE, JULES, SAMI],
      location: '[[The Anchor]]',
      story_time: '2025-11-29 18:00',
      duration: '1d',
      keywords: ['Tuesday', 'Logbook'],
      plotlines: ['The keeper', 'Jules'],
      plot_beats: { 'The keeper': 'She lets the light keep itself.' },
      structure_beat: 'Resolution',
      alternative: "Marguerite's evening",
      beats: [
        'Spend the last night with people',
        '"It\'s not Tuesday"',
        'She lets the light keep itself, and signs',
      ],
      tension: 2,
    },
  },
}

/** Every pass the book went through, done on every scene. */
const PASSES: PassTemplate[] = ['structure', 'scene', 'character', 'dialogue', 'line', 'proof']

const sceneFile = (id: string, def: SceneDef, body: string, status = 'Final') =>
  page(
    {
      id,
      type: 'scene',
      status,
      synopsis: def.synopsis,
      ...def.meta,
      passes: Object.fromEntries(PASSES.map((p) => [p, 'done'])),
    },
    body,
  )

const enc = (id: string) => encodeURIComponent(id)

// ---------------------------------------------------------------- pictures

const MAP = `<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="700" viewBox="0 0 1000 700">
<rect width="1000" height="700" fill="rgb(206,222,228)"/>
<path d="M1000 330 L840 360 L760 430 L700 520 L640 600 L600 700 L1000 700 Z" fill="rgb(226,220,198)" stroke="rgb(150,140,116)" stroke-width="3"/>
<path d="M0 260 L120 250 L230 230 L300 200 L330 240 L340 300 L300 330 L200 360 L120 420 L0 460 Z" fill="rgb(226,220,198)" stroke="rgb(150,140,116)" stroke-width="3"/>
<g fill="rgb(60,64,70)"><circle cx="190" cy="100" r="11"/><circle cx="215" cy="118" r="8"/><circle cx="168" cy="122" r="9"/><circle cx="238" cy="96" r="7"/><circle cx="200" cy="140" r="6"/></g>
<path d="M120 640 Q 380 560 560 640" stroke="rgb(110,140,160)" stroke-width="3" stroke-dasharray="12 10" fill="none"/>
<path d="M330 260 Q 520 300 720 470" stroke="rgb(150,140,116)" stroke-width="3" stroke-dasharray="4 8" fill="none"/>
<circle cx="300" cy="215" r="10" fill="rgb(246,222,160)" stroke="rgb(60,64,70)" stroke-width="3"/>
<g font-family="Georgia, serif" font-size="22" fill="rgb(50,56,62)">
<text x="830" y="520">Port Sorrel</text><text x="40" y="320">Heron Point</text><text x="250" y="80">The Teeth</text><text x="200" y="600">The channel</text><text x="470" y="250">The bay</text>
</g>
</svg>
`

// ---------------------------------------------------------------- the project

export function heronVault(): Record<string, string> {
  const files: Record<string, string> = {
    '.shiro/project.json': json({
      id: '01JSAMPLEHERONPOINT000001',
      title: 'The Light at Heron Point',
      format: 'prose',
      fiction: true,
      genre: 'literary',
      shape: 'book',
      audience: 'adult',
      extensions: ['people', 'places', 'timeline', 'lore', 'secrets', 'diagrams'],
      language: 'en',
      spelling: 'en-GB',
      // Who knows what keeps the reader's row in the ledger, which needs schema 2.
      schema: 2,
      prefixes: true,
      cast: [
        { entry: 'Marguerite Aubry', role: 'lead' },
        { entry: 'Sami Haddad', role: 'lead' },
        { entry: 'Odile Kerhervé', role: 'supporting' },
        { entry: 'Jules Kerhervé', role: 'supporting' },
        { entry: 'Yann Kerhervé', role: 'mentioned' },
        { entry: 'Émile Aubry', role: 'supporting' },
      ],
      labels: [
        { name: 'Present', color: 'indigo' },
        { name: '1998', color: 'ochre' },
        { name: 'The town', color: 'moss' },
      ],
      keywords: [
        { name: 'Storm', color: 'slate' },
        { name: 'Logbook', color: 'ochre' },
        { name: 'The Teeth', color: 'plum' },
        { name: 'Tuesday', color: 'moss' },
      ],
      plotlines: [
        { name: 'The keeper', color: 'vermilion' },
        { name: 'The log', color: 'indigo' },
        { name: 'Jules', color: 'moss' },
      ],
      fields: [
        {
          key: 'tension',
          name: 'Tension',
          type: 'rating',
          card: true,
          help: 'How hard the scene pulls, from 1 to 10.',
        },
      ],
      structure: 'three-act',
      scene_structure: 'goal-conflict-outcome',
      goals: { target: 7000, deadline: '2026-03-01' },
      passes: PASSES.map((t, i) => ({
        ...passFromTemplate(t, 'en'),
        state: 'done',
        startedAt: `2026-0${1 + Math.floor(i / 3)}-${String(5 + (i % 3) * 9).padStart(2, '0')}T09:00:00.000Z`,
        doneAt: `2026-0${1 + Math.floor(i / 3)}-${String(12 + (i % 3) * 9).padStart(2, '0')}T18:00:00.000Z`,
      })),
      activePass: null,
      highlights: { yellow: 'Check', green: 'Keep' },
      replacements: [{ find: 'light house', replace: 'lighthouse' }],
      publish: {
        subtitle: 'A novel',
        penName: {
          id: 'pn_Ines0Calder00001',
          name: 'Ines Calder',
          sortName: 'Calder, Ines',
          bio: {
            en: 'Ines Calder lives in Port Sorrel, above a laundrette, and writes at the kitchen table. *The Light at Heron Point* is her third novel.',
          },
          alsoBy: ['The Salt Year', 'Small Hours'],
          links: [],
          rev: 1,
        },
        genre: 'Literary fiction',
        description:
          'For eleven years the light at Heron Point has turned by itself, and every night Marguerite Aubry has climbed its hundred and eight stairs anyway. Now the post of keeper is closing, an engineer has come to count what is left, and a taped-up logbook on the highest shelf is about to fall open at the night of the fourteenth of November, 1998.\n\nA short novel about a lighthouse that no longer needs its keeper, a town that knows a little of everything, and the one sentence a woman has waited twenty-seven years to say.',
        keywords: ['lighthouse', 'grief', 'small town', 'storm', 'second chances', 'friendship'],
        year: '2026',
        dedication: 'For the keepers, and for the people who wait for them.',
        epigraph: 'For nothing was simply one thing.\n\nVirginia Woolf, *To the Lighthouse*',
        cover: 'assets/cover.jpg',
        aiUse: 'none',
      },
      createdAt: '2025-09-01T09:00:00.000Z',
    }),
    '.shiro/structures/three-act.md': BUILTIN_STRUCTURE_FILES['three-act.md']!,

    // ---------------------------------------------------------------- chapters

    'Manuscript/01 The Keeper/.folder.json': json({
      id: 'HERONC01',
      summary: 'Marguerite, the light, and the letter. The post closes on the thirtieth.',
      target: 1800,
    }),
    'Manuscript/02 The Logbooks/.folder.json': json({
      id: 'HERONC02',
      summary: 'The night of the fourteenth of November, 1998, and what the logbook says.',
      target: 1800,
    }),
    'Manuscript/03 The Storm/.folder.json': json({
      id: 'HERONC03',
      summary: 'Jules goes. The light goes out. Three long.',
      target: 1800,
    }),
    'Manuscript/04 The Last Keeper/.folder.json': json({
      id: 'HERONC04',
      summary: 'The sentence, the book, and the last night.',
      target: 1800,
    }),

    // ---------------------------------------------------------------- the notebook: people

    'World/Characters/Marguerite Aubry.md': page(
      {
        id: W.marguerite,
        type: 'character',
        aliases: ['Margot', 'the keeper'],
        role: [
          { value: 'Keeper of Heron Point light' },
          { value: 'Former keeper', from: 'HERON0403', note: 'Signs the handover' },
        ],
        born: '1965',
        age: 60,
        appearance: "Tall and grey. A man's jumper with the sleeves pushed up.",
        voice: 'Short sentences. Says "you\'ll" for "you will". Never explains herself.',
        wants: 'To be forgiven for 1998, by someone she will never ask.',
        fears: 'That she could have done it, and did not.',
        arc: 'From keeping a light for a man who is not coming, to letting the light keep itself.',
        relations: [
          { to: EMILE, kind: 'daughter of' },
          { to: YANN, kind: 'engaged to', until: 'HERON0201' },
          { to: ODILE, kind: 'estranged from', until: 'HERON0402' },
          { to: ODILE, kind: 'friend of', from: 'HERON0402' },
          { to: '[[Coastal Lights Authority]]', kind: 'member of', until: 'HERON0403' },
        ],
        knows: [{ value: '[[What the log says]]', from: 'HERON0402' }],
      },
      'Assistant keeper from 1984, at nineteen; keeper from 2004, when her father died; keeper of a light that keeps itself from 2014. She has counted the stairs since she was nine.',
    ),
    'World/Characters/Sami Haddad.md': page(
      {
        id: W.sami,
        type: 'character',
        role: 'Engineer, Coastal Lights Authority',
        age: 29,
        voice: 'Polite, precise, apologises too often. Thinks in inventories.',
        wants: 'To get it signed, and then, without noticing when, to do the right thing.',
        relations: [{ to: '[[Coastal Lights Authority]]', kind: 'member of' }],
        knows: [{ value: '[[What the log says]]', from: 'HERON0202' }],
      },
      'Looks after twelve lights on this coast from a screen in an office, and has been inside few of them. Writes "excellent condition" about things he means more by.',
    ),
    'World/Characters/Odile Kerhervé.md': page(
      {
        id: W.odile,
        type: 'character',
        role: 'Runs the Anchor',
        born: '1963',
        age: 62,
        voice: 'Orders, not questions. "You will not."',
        wants: 'Jules safe, and not to have to say what she knows.',
        secrets: 'Émile Aubry told her the truth in 2004, and asked her to pass it on.',
        relations: [
          { to: YANN, kind: 'sister of' },
          { to: '[[Claire Kerhervé]]', kind: 'mother of' },
        ],
        knows: [
          { value: '[[What the log says]]', from: 'HERON0301', note: 'Told by Émile in 2004' },
        ],
      },
      'Has brought Marguerite a coffee and a slice of almond cake every Tuesday since 1998, without a word. After 2004 it became the only apology she knew how to make.',
    ),
    'World/Characters/Jules Kerhervé.md': page(
      {
        id: W.jules,
        type: 'character',
        role: "Odile's grandson",
        age: 16,
        appearance: "All wrists. His grandmother's eyes, and his great-uncle's way of standing.",
        wants: 'Off the island, to his mother in the city.',
        relations: [{ to: '[[Claire Kerhervé]]', kind: 'son of' }],
      },
      'Lives with Odile since his mother went to the city. Buys the *Petrel* for three hundred and eighty pounds and a shed to paint.',
    ),
    'World/Characters/Yann Kerhervé.md': page(
      {
        id: W.yann,
        type: 'character',
        role: 'Fisherman, skipper of the Annick',
        born: '1964',
        died: '1998-11-14',
        voice: 'Laughing. Sang badly.',
        relations: [{ to: ODILE, kind: 'brother of' }],
      },
      'The best boatman in Port Sorrel, and the one who always ran the Teeth. Lost with the *Annick* on the night of the fourteenth of November, 1998.',
    ),
    'World/Characters/Émile Aubry.md': page(
      {
        id: W.emile,
        type: 'character',
        role: 'Keeper of Heron Point light until 2004',
        died: '2004',
        relations: [{ to: M, kind: 'father of' }],
        knows: [{ value: '[[What the log says]]', from: 'HERON0201' }],
      },
      'Kept the watch on the night of the fourteenth of November, 1998, wrote down what he saw, and never told his daughter.',
    ),
    'World/Characters/Claire Kerhervé.md': page(
      {
        id: W.claire,
        type: 'character',
        role: "Odile's daughter, Jules's mother",
        relations: [
          { to: ODILE, kind: 'daughter of' },
          { to: JULES, kind: 'mother of' },
        ],
      },
      'Lives in the city. Never seen; rung, once, after the storm.',
    ),
    'World/Groups/Coastal Lights Authority.md': page(
      {
        id: 'HERONW008',
        type: 'group',
        purpose: 'Keeps the lights of the coast burning, from an office two hundred miles away.',
        members: [SAMI, M],
      },
      'Its letters come in white envelopes with a blue mark.',
    ),
    'World/.relations.json': json({
      v: 1,
      labels: [{ label: 'estranged from', type: 'other', inverse: 'estranged from' }],
    }),

    // ---------------------------------------------------------------- places

    'World/Places/Port Sorrel.md': page({
      id: W.sorrel,
      type: 'place',
      place_kind: 'Town',
      description:
        'A small Atlantic town on the east side of the bay: one pier, one café, a ferry that docks itself.',
      senses: 'Gulls, wet stone, diesel from the harbour.',
    }),
    'World/Places/The Anchor.md': page({
      id: W.anchor,
      type: 'place',
      aliases: ['the café'],
      place_kind: 'Café',
      parent: '[[Port Sorrel]]',
      description:
        'A café for sixty years and a bar for a hundred before that. The bell over the door has one cracked note.',
      senses: 'Onions, almond cake, the shipping forecast on the radio.',
    }),
    'World/Places/Port Sorrel pier.md': page({
      id: W.pier,
      type: 'place',
      place_kind: 'Pier',
      parent: '[[Port Sorrel]]',
      description:
        'Where the ferry from the mainland docks itself, until the twentieth of November.',
    }),
    'World/Places/Heron Point.md': page({
      id: W.point,
      type: 'place',
      place_kind: 'Headland',
      description:
        'The west arm of the bay, forty minutes round by the road. Gorse, rock, a tower and a house.',
    }),
    'World/Places/Heron Point light.md': page(
      {
        id: W.light,
        type: 'place',
        aliases: ['the light', 'the tower'],
        place_kind: 'Lighthouse',
        parent: '[[Heron Point]]',
        description:
          'A hundred and eight stairs. The north window at the ninetieth looks out on the Teeth. Automatic since 2014.',
        senses: 'The motor humming; the clock ticking; dark to gold to dark every ten seconds.',
      },
      'Built in 1879. A white beam every ten seconds, turned by a motor since 2014 and by clockwork before. The old lamp is brass, the size of a dustbin.',
    ),
    "World/Places/The keeper's house.md": page({
      id: W.house,
      type: 'place',
      place_kind: 'House',
      parent: '[[Heron Point]]',
      description: 'Low and white, at the foot of the tower. A red door that sticks.',
    }),
    'World/Places/The old slip.md': page({
      id: W.slip,
      type: 'place',
      place_kind: 'Slipway',
      parent: '[[Heron Point]]',
      description: 'Below the light, in the lee of the point. Where the Petrel comes in.',
    }),
    'World/Places/The Teeth.md': page({
      id: W.teeth,
      type: 'place',
      place_kind: 'Rocks',
      description:
        'Black rocks off the point in a collar of white water. The gap between them saves an hour and a half to the mainland.',
      senses: 'A deep booming, a hiss, a booming again.',
    }),
    'World/Places/The channel.md': page({
      id: W.channel,
      type: 'place',
      place_kind: 'Sea lane',
      description:
        'The deep water to the south. Three and a half hours to the mainland in a small boat. The safe way.',
    }),

    // ---------------------------------------------------------------- things, lore, events

    'World/Items/The old lamp.md': page({
      id: 'HERONW020',
      type: 'item',
      description:
        'Brass, the size of a dustbin, burns paraffin. Unlit from 2014 to the night of the storm.',
      owner: '[[Heron Point light]]',
      significance: 'The colour of 1998.',
    }),
    'World/Items/The Petrel.md': page({
      id: 'HERONW021',
      type: 'item',
      description: 'A twelve-foot dinghy, an outboard older than Jules, oars that do not match.',
      owner: JULES,
      significance: 'Low and heavy and stubborn, like an animal that will not lie down.',
    }),
    'World/Items/The Annick.md': page({
      id: 'HERONW022',
      type: 'item',
      description: "Yann's fishing boat. Lost on the Teeth with all her lights burning.",
      owner: YANN,
    }),
    'World/Lore/Light signals.md': page({
      id: 'HERONW030',
      type: 'lore',
      rule: 'From the point, a hand lamp: three long flashes means go south, into the channel. Whatever you think. Whatever you can see.',
      limits: 'Only works if someone is watching, and if the boat believes it.',
      examples: 'Émile, 1998, to the Annick. Marguerite, 2025, to the Petrel.',
    }),
    'World/Events/The loss of the Annick.md': page({
      id: 'HERONW040',
      type: 'event',
      date: '1998-11-14',
      participants: [YANN, EMILE, M],
      consequences:
        'Yann does not come home. Marguerite believes she slept through it. Odile says it was her.',
    }),
    'World/Events/The light goes automatic.md': page({
      id: 'HERONW041',
      type: 'event',
      date: '2014',
      participants: [M, '[[Coastal Lights Authority]]'],
      consequences: 'The motor turns the lens. Marguerite goes on climbing the stairs.',
    }),
    'World/Events/The November storm.md': page({
      id: 'HERONW042',
      type: 'event',
      date: '2025-11-25',
      participants: [M, JULES, ODILE, SAMI],
      consequences:
        'The power fails at midnight; the old lamp is lit; the Petrel comes in by the channel.',
    }),
    'World/Secrets/What the log says.md': page(
      {
        id: W.secret,
        type: 'secret',
        statement:
          'On the night of the fourteenth of November, 1998, Émile Aubry kept the watch, saw the Annick make for the Teeth, signalled three long again and again, and wrote it all down.',
        truth: 'True',
        about: [YANN, M, '[[Logbook 1998]]'],
      },
      'Émile knew it, and told Odile in 2004. Sami reads it in The Taped Book; the reader with him. Marguerite reads it last, in Morning.',
    ),

    // ---------------------------------------------------------------- a kind of the book's own

    '.shiro/kinds/logbook.md': page({ name: 'Logbook', icon: 'notebook-pen' }),
    'World/Logbooks/Logbook 1998.md': page(
      {
        id: 'HERONW050',
        type: 'logbook',
        locked: true,
      },
      'Kept by Marguerite and Émile Aubry. Taped shut in 2004, on the highest shelf of the watch room. Opened by Sami Haddad on the twentieth of November, 2025. Goes to the archive with the other hundred and forty-six.',
    ),
    'World/Logbooks/Logbook 2025.md': page(
      { id: 'HERONW051', type: 'logbook' },
      "The current book, on the lower shelf. Every entry in Marguerite's upright hand: the hour, the light, the wind, the visibility, M.A.",
    ),

    // ---------------------------------------------------------------- style sheet, map, boards

    'World/style-sheet.md': page(
      {
        words: [
          { word: 'Kerhervé', kind: 'fixed', note: 'Always with the accent.' },
          { word: 'Émile', kind: 'fixed', note: 'Capital É, with the accent.' },
          {
            word: 'the Teeth',
            kind: 'capitals',
            note: 'Capital T for the rocks; lower case for teeth.',
          },
          { word: 'the Anchor', kind: 'capitals' },
          { word: 'logbook', kind: 'spelling', note: 'One word.' },
          { word: 'harbour', kind: 'spelling', note: 'British spelling throughout.' },
          { word: 'Annick', kind: 'fixed', note: 'Boats in italics: *Annick*, *Petrel*.' },
        ],
      },
      'Names that must never change, capitals, and spellings for the whole book.',
    ),
    'World/Media/assets/Port Sorrel and Heron Point.svg': MAP,
    'World/Media/Port Sorrel and Heron Point.board.json': json({
      id: 'HERONB001',
      name: 'Port Sorrel and Heron Point',
      links: ['Port Sorrel', 'Heron Point'],
      items: [
        {
          id: 'm1',
          file: 'World/Media/assets/Port Sorrel and Heron Point.svg',
          caption: 'The bay, the point and the Teeth',
          type: 'image',
        },
      ],
      map: {
        v: 1,
        image: 'World/Media/assets/Port Sorrel and Heron Point.svg',
        scale: { width: 4, unit: 'mi' },
        aspect: 0.7,
        pins: [
          { id: 'p-sorrel', entry: W.sorrel, x: 0.88, y: 0.72 },
          { id: 'p-anchor', entry: W.anchor, x: 0.86, y: 0.66 },
          { id: 'p-pier', entry: W.pier, x: 0.76, y: 0.62 },
          { id: 'p-point', entry: W.point, x: 0.12, y: 0.43 },
          { id: 'p-light', entry: W.light, x: 0.3, y: 0.31 },
          { id: 'p-house', entry: W.house, x: 0.27, y: 0.37 },
          { id: 'p-slip', entry: W.slip, x: 0.33, y: 0.4 },
          { id: 'p-teeth', entry: W.teeth, x: 0.2, y: 0.17 },
          { id: 'p-channel', entry: W.channel, x: 0.34, y: 0.86 },
        ],
        zones: [
          {
            id: 'z-teeth',
            entry: W.teeth,
            points: [
              [0.15, 0.11],
              [0.26, 0.11],
              [0.26, 0.22],
              [0.15, 0.22],
            ],
          },
        ],
        routes: [
          {
            id: 'r-road',
            ends: ['p-light', 'p-sorrel'],
            points: [
              [0.33, 0.37],
              [0.52, 0.43],
              [0.72, 0.67],
            ],
            mode: 'road',
          },
          {
            id: 'r-petrel',
            ends: ['p-channel', 'p-slip'],
            points: [
              [0.25, 0.75],
              [0.4, 0.55],
            ],
            mode: 'sea',
          },
        ],
      },
    }),
    'World/Whiteboards/The storm night.md': page(
      { id: 'HERONW070', type: 'whiteboard', canvas: 'The storm night.canvas' },
      'The night of the twenty-fifth, hour by hour, as it was planned before the third chapter was written.',
    ),
    'World/Whiteboards/The storm night.canvas': `${JSON.stringify(
      {
        nodes: [
          {
            id: 'n1',
            type: 'text',
            x: 0,
            y: 0,
            width: 260,
            height: 90,
            text: '17:00. Jules rings Odile. The engine has gone.',
          },
          {
            id: 'n2',
            type: 'file',
            x: 320,
            y: 0,
            width: 260,
            height: 90,
            file: 'Manuscript/03 The Storm/01 Warning.md',
          },
          {
            id: 'n3',
            type: 'text',
            x: 0,
            y: 160,
            width: 260,
            height: 90,
            text: '23:58. A line comes down. The motor stops.',
          },
          {
            id: 'n4',
            type: 'file',
            x: 320,
            y: 160,
            width: 260,
            height: 90,
            file: 'Manuscript/03 The Storm/02 Midnight.md',
          },
          {
            id: 'n5',
            type: 'text',
            x: 0,
            y: 320,
            width: 260,
            height: 90,
            text: '00:20. Three long. He turns south.',
          },
          {
            id: 'n6',
            type: 'file',
            x: 320,
            y: 320,
            width: 260,
            height: 90,
            file: 'Manuscript/03 The Storm/03 Coming in Blind.md',
          },
          {
            id: 'n7',
            type: 'text',
            x: 660,
            y: 160,
            width: 240,
            height: 120,
            text: 'Rule: she looks out of the north window only once in the whole book. Here.',
          },
        ],
        edges: [
          { id: 'e1', fromNode: 'n1', toNode: 'n3', toEnd: 'arrow' },
          { id: 'e2', fromNode: 'n3', toNode: 'n5', toEnd: 'arrow' },
          { id: 'e3', fromNode: 'n4', toNode: 'n7', toEnd: 'arrow', label: 'the ninetieth stair' },
        ],
      },
      null,
      '\t',
    )}\n`,
    'World/Mind maps/What the light means.md': page(
      { id: 'HERONW071', type: 'mindmap' },
      `# The light

- For Marguerite
  - A man who is not coming
  - The ninetieth stair
- For Jules
  - The way home
  - The way not to go
- For Sami
  - Twelve dots on a screen
  - [[Heron Point light]], in excellent condition
- For the town
  - What everybody knows a little of`,
    ),

    // ---------------------------------------------------------------- notes, templates, inbox

    'Notes/Ideas.md': page(
      { id: 'HERONN001' },
      `The book is the stairs. Every scene she climbs, or does not.

She looks out of the north window once, and only once.

Odile's coffee every Tuesday is the apology. Nobody says so until Warning.

Later: a short story about Sami's other eleven lights?`,
    ),
    'Notes/Lighthouse research.md': page(
      { id: 'HERONN002', links: ['HERON0302', 'HERONW020'] },
      `Clockwork rotation: weights wound up the tower on a drum, released through a governor. A good mechanism ran two to four hours between windings; ours runs twenty minutes, because the weights are short (the tower was cut down in 1952 for the motor housing). Keep it at twenty minutes: it gives Sami something to do with his hands.

Paraffin lamps: pressure burners, mantles. Lit with a match after pre-heating. Takes a few minutes, which is why she lights the hand lamp first.

Signals from a station to a vessel: no standard code for "go south" here. It's Heron Point's own, kept in the family. See [[Light signals]].`,
    ),
    'Templates/Scene, goal conflict outcome.md': page(
      { template: 'scene', name: 'Scene: goal, conflict, outcome' },
      `> What does the point-of-view character want when the scene opens?

> What stands in the way?

> How does it end: yes, no, or yes but?`,
    ),
    'Templates/Logbook entry.md': page(
      { template: 'entry', name: 'Logbook', kind: 'logbook' },
      `> Who kept it, and from when to when?

> Where is it now?`,
    ),
    'Inbox/2025-09-03 0712 The colour of the old lamp.md': page(
      { id: 'HERONI001', at: '2025-09-03T07:12:00.000Z', source: 'desktop', kind: 'text' },
      'The old lamp is yellower than the electric one. When it comes back on in the storm, it should be the colour of 1998.',
    ),

    // ---------------------------------------------------------------- Board extras

    '.shiro/collections.json': json([
      {
        id: 'col-storm',
        name: 'The storm night',
        kind: 'smart',
        filter: { keyword: ['Storm'] },
      },
      {
        id: 'col-launch',
        name: 'To read at the launch',
        kind: 'manual',
        ids: ['HERON0101', 'HERON0302'],
      },
    ]),
    '.shiro/views/tension.json': json({
      v: 1,
      id: 'tension',
      name: 'Tension',
      type: 'line',
      x: 'scenes',
      series: [{ name: 'Tension', query: 'scenes show first tension' }],
    }),
    '.shiro/bookmarks.json': json([
      { kind: 'doc', id: 'HERON0302' },
      { kind: 'entry', id: W.secret },
      { kind: 'board', id: 'HERONB001' },
    ]),
    // ---------------------------------------------------------------- Publish: editions, style

    '.shiro/editions.json': json({
      editions: [
        { id: 'ebook', kind: 'book', from: 'ebook', name: 'Ebook', stores: ['kindle', 'kobo'] },
        { id: 'paperback', kind: 'book', from: 'kdp-paperback', name: 'Paperback' },
      ],
    }),
    '.shiro/compile/ebook.json': json({ style: 'heron', sceneBreak: '' }),
    '.shiro/compile/paperback.json': json({
      style: 'heron',
      trim: '5x8',
      dropCaps: true,
      back: { about: true, alsoBy: true },
    }),
    '.shiro/styles/heron.json': json({
      id: 'heron',
      name: 'Heron Point',
      fonts: { heading: 'Spectral', body: 'Spectral' },
      opening: 'ornament',
      ornament: 'star',
      smallCaps: true,
      dropCaps: true,
    }),
    '.shiro/dictionary.txt': 'Kerhervé\nAubry\nAnnick\nSorrel\n',

    // ---------------------------------------------------------------- who knows what: the reader

    '.shiro/ledger/HERON0202.json': json({
      v: 1,
      scope: 'HERON0202',
      readings: [
        {
          id: 'r1',
          by: 'writer:Ines Calder',
          subject: 'reader',
          key: 'knows',
          value: `entry:${W.secret}`,
          state: 'kept',
        },
      ],
    }),

    // ---------------------------------------------------------------- the road to Final

    '.shiro/comments.json': json([
      {
        id: 'HERONK01',
        doc: 'HERON0101',
        quote: 'for no reason at all',
        text: 'Keep this, whatever else changes. It is the whole book in five words.',
        author: 'Theo Marsh',
        source: 'writer',
        at: '2026-01-14T10:20:00.000Z',
        resolved: true,
        replies: [{ author: 'Ines Calder', text: 'Keeping it.', at: '2026-01-14T18:02:00.000Z' }],
      },
      {
        id: 'HERONK02',
        doc: 'HERON0102',
        quote: 'Forty-one years',
        text: 'Check against the dates: assistant keeper in 1984, at nineteen.',
        author: 'Ines Calder',
        source: 'writer',
        at: '2026-01-20T08:45:00.000Z',
        resolved: true,
        task: { pass: 'character' },
        replies: [
          {
            author: 'Ines Calder',
            text: 'Right. Fixed the 1998 scene to match.',
            at: '2026-01-20T09:10:00.000Z',
          },
        ],
      },
      {
        id: 'HERONK03',
        doc: 'HERON0201',
        quote: '"Then it was you," she said. "It was you."',
        text: 'This is the line the book hangs on. We need to hear it again from her side.',
        author: 'Theo Marsh',
        source: 'writer',
        at: '2026-01-14T10:31:00.000Z',
        resolved: true,
        replies: [
          {
            author: 'Ines Calder',
            text: 'Odile remembers it in Warning.',
            at: '2026-01-22T07:40:00.000Z',
          },
        ],
      },
      {
        id: 'HERONK04',
        doc: 'HERON0203',
        quote: "You're holding the tiller like it owes you money",
        text: 'Tiller or helm, on a dinghy that size? Tiller.',
        author: 'Ines Calder',
        source: 'writer',
        at: '2026-02-02T21:05:00.000Z',
        resolved: true,
        task: { pass: 'proof' },
      },
      {
        id: 'HERONK05',
        doc: 'HERON0302',
        quote: 'She put the hand lamp to the glass. Three long.',
        text: 'Read this aloud at the launch. Slowly. I had to put the book down.',
        author: 'Mrs Aubel',
        source: 'writer',
        at: '2026-02-11T16:00:00.000Z',
        resolved: true,
      },
      {
        id: 'HERONK06',
        doc: 'HERON0402',
        quote: 'He always said he would.',
        text: 'I cried in the laundrette. Twice. Mrs A.',
        author: 'Mrs Aubel',
        source: 'writer',
        at: '2026-02-11T16:24:00.000Z',
        resolved: true,
      },
    ]),
    '.shiro/stash.json': json([
      {
        id: 'HERONS01',
        title: 'Cut: the lifeboat station',
        text: 'On the mainland, a man called Duval logged the call at 17:12 and said, to nobody, that it would be the Kerhervé boy, because it was always a Kerhervé.',
        from: 'HERON0301',
        at: '2026-01-25T11:12:00.000Z',
      },
    ]),
  }

  // The scenes, all Final.
  for (const [id, def] of Object.entries(SCENE_DEFS))
    files[def.path] = sceneFile(id, def, SCENES[id]!)

  // The first scene as first drafted, kept as a snapshot in its Versions.
  files[`.shiro/snapshots/${enc('HERON0101')}/2025-09-02T21-14-00-000Z First draft.md`] = sceneFile(
    'HERON0101',
    SCENE_DEFS.HERON0101!,
    NIGHT_CLIMB_FIRST_DRAFT,
    'First draft',
  )
  files[`.shiro/snapshots/${enc('HERON0101')}/pinned.json`] = json([
    '2025-09-02T21-14-00-000Z First draft.md',
  ])

  // The last scene's two takes: Marguerite's in the book, Odile's parked beside it.
  files['.shiro/alternatives/HERON0403/01K8ZQ3M5W2N7R4T6Y9B1C3D5F.md'] = page({
    name: "Marguerite's evening",
    origin: 'typed',
    at: '2025-12-01T20:00:00.000Z',
    book: true,
  })
  files['.shiro/alternatives/HERON0403/01K8ZQ3M5W2N7R4T6Y9B1C3D5G.md'] = page(
    {
      name: "Odile's evening",
      note: 'The same night from the café. Kept in case the ending wants her eyes.',
      origin: 'typed',
      at: '2025-12-02T21:30:00.000Z',
      pov: ODILE,
    },
    HANDOVER_ODILE,
  )

  return files
}
