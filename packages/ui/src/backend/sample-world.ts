// The rest of the sample shown in the browser build: the series around "Salt and Silence" with its
// shared World (board AppWorld and AppMedia), the other two books, and a non-fiction project with
// Research (board AppResearch).

const json = (v: unknown) => `${JSON.stringify(v, null, 2)}\n`

const entry = (front: string, body = '') => `---\n${front.trim()}\n---\n\n${body.trim()}\n`

/** A soft gradient tile standing in for a photo or painting in the sample media. */
export function tile(from: string, to: string, label = ''): Uint8Array {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="640" viewBox="0 0 640 640"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient></defs><rect width="640" height="640" fill="url(#g)"/>${label}</svg>`
  return new TextEncoder().encode(svg)
}

// Sample art only: these colours live in the sample's image files, not in the interface.
const PORTRAIT =
  '<circle cx="320" cy="250" r="90" fill="#e2c9a8"/><path d="M150 640c0-150 80-260 170-260s170 110 170 260z" fill="#3c5a6e"/>'
const MAP =
  '<path d="M80 160c120-60 200 20 220 120s60 200 160 260" fill="none" stroke="#6b5f50" stroke-width="5" stroke-dasharray="14 12"/><circle cx="300" cy="290" r="14" fill="#c0442c"/>'

export const SAMPLE_MEDIA: Record<string, Uint8Array> = {
  'World/Characters/assets/Mara portrait.svg': tile('#9fb3bf', '#5f7b8c', PORTRAIT),
  'World/Characters/assets/Mara at the rail.svg': tile('#8fa092', '#5f7263'),
  'World/Characters/assets/Mara sketch.svg': tile('#b8a78f', '#857561', PORTRAIT),
  'World/Media/assets/Harbour at dusk.svg': tile('#7f97a6', '#3e5a6e'),
  'World/Media/assets/The Lantern Inn.svg': tile('#c4b08e', '#8c7656'),
  'World/Media/assets/Quay lamps.svg': tile('#97a69a', '#5d6e62'),
  'World/Media/assets/Map of Port Laurent.svg': tile('#d8d1c2', '#c2b8a4', MAP),
  'World/Media/assets/Storm reference.svg': tile('#55555c', '#1f1f24'),
  'World/Media/assets/Salt flats at low tide.svg': tile('#6c7e8c', '#2f3c47'),
  "World/Media/assets/Rousse's boat.svg": tile('#a39383', '#5b4a3d'),
}

/** The Tide Keepers: the series folder with its shared World. Books live beside it. */
export function tideKeepers(): Record<string, string> {
  return {
    '.shiro/series.json': json({
      id: '01JSAMPLETIDEKEEPERS000001',
      name: 'The Tide Keepers',
      level: 'series',
      items: [
        { folder: 'The Drowned Bell', title: 'The Drowned Bell', kind: 'book' },
        { folder: 'Salt and Silence', title: 'Salt and Silence', kind: 'book' },
        { folder: 'Low Water', title: 'Low Water', kind: 'book' },
      ],
      releases: [
        { folder: 'The Drowned Bell', date: '2025-11-04', status: 'published' },
        { folder: 'Salt and Silence', date: '2027-03-01', status: 'writing' },
        { folder: 'Low Water', status: 'planned' },
      ],
      numbering: 'number',
      backMatter: { alsoBy: true, readingOrder: true, teaser: true },
    }),
    'World/Characters/Mara Vey.md': entry(
      `
id: SAMPLEW001
type: character
aliases: [Mara]
role: { 1: Ferry hand, 2: Keeper of the north light }
age: { 1: 27, 2: 29 }
appearance: Tall, salt-bleached hair, grey eyes, a burn scar across her left palm.
voice: Short sentences. Harbour slang. Never says sorry.
wants: To find out why her mother left.
relations:
  - { to: "[[Joss Tamberlane]]", kind: old friend }
  - { to: "[[Elin Vey]]", kind: daughter of }
threads: [Why Elin left]
media:
  - World/Characters/assets/Mara portrait.svg
  - World/Characters/assets/Mara at the rail.svg
  - World/Characters/assets/Mara sketch.svg
`,
      'Grew up on Île Basse. Learned the channel from Rousse before she could read.',
    ),
    'World/Characters/Joss Tamberlane.md': entry(
      `
id: SAMPLEW002
type: character
aliases: [Joss]
role: Innkeeper at the Lantern Inn
age: 31
appearance: Broad, unhurried, ink on his fingers.
relations:
  - { to: "[[Mara Vey]]", kind: old friend }
`,
      'Kept the letter for six years.',
    ),
    'World/Characters/Rousse.md': entry(
      `
id: SAMPLEW003
type: character
role: Ferry captain
age: 58
voice: Answers every question with the weather.
`,
    ),
    'World/Characters/Harbour master.md': entry(
      `
id: SAMPLEW004
type: character
role: Port Laurent's harbour master
`,
    ),
    'World/Characters/Elin Vey.md': entry(
      `
id: SAMPLEW005
type: character
aliases: [Elin]
role: Mara's mother
life: { 1: Missing, 3: Found }
`,
    ),
    'World/Characters/Ada Quill.md': entry(
      `
id: SAMPLEW006
type: character
role: A lighthouse keeper from book 1
`,
    ),
    'World/Places/Port Laurent.md': entry(
      `
id: SAMPLEW010
type: place
place_kind: Harbour town
description: Grey stone quays, a harbour that empties at low tide.
senses: Tar, wet rope, gulls, the bell of the north light.
`,
    ),
    'World/Places/The Lantern Inn.md': entry(
      `
id: SAMPLEW011
type: place
aliases: [Lantern Inn]
place_kind: Inn
parent: "[[Port Laurent]]"
`,
    ),
    'World/Places/Île Basse.md': entry(
      `
id: SAMPLEW012
type: place
place_kind: Island
description: Salt flats that run white to the edge of the world.
`,
    ),
    'World/Groups/The tide keepers.md': entry(
      `
id: SAMPLEW020
type: group
purpose: Keep the lights of the coast burning.
members: ["[[Mara Vey]]", "[[Elin Vey]]"]
`,
    ),
    'World/Lore/The Saltway.md': entry(
      `
id: SAMPLEW030
type: lore
rule: At the lowest tide of the year, a road of salt opens between Île Basse and the mainland.
limits: Open for one hour. Nobody crosses twice in a year.
`,
    ),
    'World/Events/The night of the wreck.md': entry(
      `
id: SAMPLEW040
type: event
date: Twelve years before book 1
participants: ["[[Elin Vey]]", "[[Rousse]]"]
consequences: Elin disappears. The north light goes dark for a year.
`,
    ),
    'World/Media/Port Laurent mood.board.json': json({
      id: 'SAMPLEB001',
      name: 'Port Laurent mood',
      links: ['Port Laurent', 'The Lantern Inn'],
      items: [
        {
          id: 'm1',
          file: 'World/Media/assets/Harbour at dusk.svg',
          caption: 'Harbour at dusk',
          type: 'image',
          w: 2,
          h: 2,
        },
        {
          id: 'm2',
          file: 'World/Media/assets/The Lantern Inn.svg',
          caption: 'The Lantern Inn',
          type: 'image',
        },
        {
          id: 'm3',
          file: 'World/Media/assets/Quay lamps.svg',
          caption: 'Quay lamps',
          type: 'image',
        },
        {
          id: 'm4',
          file: 'World/Media/assets/Map of Port Laurent.svg',
          caption: 'Map of Port Laurent',
          type: 'image',
          h: 2,
        },
        {
          id: 'm5',
          file: 'World/Media/assets/Storm reference.svg',
          caption: 'Storm reference',
          type: 'video',
          duration: 6,
        },
        {
          id: 'm6',
          file: 'World/Media/assets/Salt flats at low tide.svg',
          caption: 'Salt flats at low tide',
          type: 'image',
          w: 2,
        },
        {
          id: 'm7',
          file: "World/Media/assets/Rousse's boat.svg",
          caption: 'Rousse’s boat',
          type: 'image',
        },
      ],
    }),
    'World/style-sheet.md': entry(
      `
words:
  - { word: Saltway, kind: invented, note: One word, capital S. }
  - { word: Île Basse, kind: fixed }
  - { word: harbour, kind: spelling, note: British spelling throughout. }
`,
      'Invented words, preferred spellings, capitals and names that must never change.',
    ),
  }
}

const scene = (id: string, synopsis: string, body: string, extra = '') =>
  `---\nid: ${id}\ntype: scene\nstatus: ${body.trim() ? 'Final' : 'To do'}\nsynopsis: ${JSON.stringify(synopsis)}\n${extra}---\n\n${body.trim()}\n`

export function drownedBell(): Record<string, string> {
  return {
    '.shiro/project.json': json({
      id: '01JSAMPLEDROWNEDBELL000001',
      title: 'The Drowned Bell',
      format: 'prose',
      fiction: true,
      genre: null,
      shape: 'book',
      extensions: ['people', 'places', 'timeline', 'lore'],
      language: 'en',
      spelling: 'en-GB',
      schema: 1,
      prefixes: true,
      createdAt: '2024-02-01T09:00:00.000Z',
      cast: [
        { entry: 'Mara Vey', role: 'lead' },
        { entry: 'Rousse', role: 'lead' },
        { entry: 'Ada Quill', role: 'supporting' },
        { entry: 'Elin Vey', role: 'mentioned' },
      ],
    }),
    '.shiro/cache/summary.json': json({ words: 41, updatedAt: '2025-10-02T18:00:00.000Z' }),
    'Manuscript/01 Chapter 1/01 The Bell.md': scene(
      'SAMPLEB0101',
      'The bell rings under the water.',
      'Mara heard the bell the night the north light went dark, and Rousse told her it was only the wind.',
      'pov: "[[Mara Vey]]"\nstory_time: Day 1, night\n',
    ),
    'Manuscript/01 Chapter 1/02 Ada.md': scene(
      'SAMPLEB0102',
      'The keeper of the north light.',
      'Ada Quill kept the light the way other people kept a promise.',
      'story_time: Day 2, dawn\n',
    ),
  }
}

export function lowWater(): Record<string, string> {
  return {
    '.shiro/project.json': json({
      id: '01JSAMPLELOWWATER00000001',
      title: 'Low Water',
      format: 'prose',
      fiction: true,
      genre: null,
      shape: 'book',
      extensions: ['people', 'places', 'timeline'],
      language: 'en',
      spelling: 'en-GB',
      schema: 1,
      prefixes: true,
      createdAt: '2026-10-01T09:00:00.000Z',
    }),
    'Manuscript/01 Chapter 1/01 Untitled scene.md': scene('SAMPLEL0101', '', ''),
  }
}

/** The Long Shift: a non-fiction project with Research, sources and claims. */
export function longShift(): Record<string, string> {
  return {
    '.shiro/project.json': json({
      id: '01JSAMPLELONGSHIFT0000001',
      title: 'The Long Shift',
      format: 'prose',
      fiction: false,
      genre: null,
      shape: 'book',
      extensions: ['people', 'places', 'timeline', 'sources', 'ideas'],
      language: 'en',
      spelling: 'en-GB',
      schema: 1,
      prefixes: true,
      createdAt: '2026-06-01T09:00:00.000Z',
      citations: { style: 'chicago-author-date' },
    }),
    '.shiro/cache/summary.json': json({ words: 96, updatedAt: '2026-10-20T21:10:00.000Z' }),
    'Manuscript/01 Chapter 1/01 Night Work.md': scene(
      'SAMPLEN0101',
      'Who works while the city sleeps.',
      'At four in the morning, London belongs to the people who keep it running: bus drivers, porters at Smithfield Market, cleaners, nurses.',
    ),
    'Manuscript/02 Chapter 2/01 The First Sleep.md': scene(
      'SAMPLEN0201',
      'Before the industrial age, people slept twice.',
      `Before the industrial age, many people slept in two phases, waking for an hour or more in the middle of the night [@ekirch2005, p. 301].

Across Europe, everyone slept in two shifts.

Mary Okafor, who drove the N29 for thirty years, remembers the strike of 1952 as the first time the night had a voice [@okafor2024].`,
    ),
    'Research/Sources/At Day’s Close.md': entry(
      `
id: SAMPLER001
type: source
key: ekirch2005
source_type: book
csl:
  type: book
  author: [{ family: Ekirch, given: A. Roger }]
  title: "At Day’s Close: Night in Times Past"
  publisher: W. W. Norton
  publisher-place: New York
  issued: { date-parts: [[2005]] }
  page: 300–310
verified: true
highlights:
  - text: Before the industrial age, many people slept in two phases, waking for an hour or more in the middle of the night.
    locator: p. 301
    used_in: The First Sleep
`,
      'Strong opener for chapter 2. Check whether the night-watch examples are London only before generalising to Europe.',
    ),
    'Research/Sources/ILO night work report.md': entry(
      `
id: SAMPLER002
type: source
key: ilo2019
source_type: report
csl:
  type: report
  author: [{ literal: International Labour Organization }]
  title: Working Time and the Future of Work
  publisher: ILO
  publisher-place: Geneva
  issued: { date-parts: [[2019]] }
`,
    ),
    'Research/Sources/Interview M. Okafor.md': entry(
      `
id: SAMPLER003
type: source
key: okafor2024
source_type: interview
csl:
  type: interview
  author: [{ family: Okafor, given: Mary }]
  title: Interview with the author
  issued: { date-parts: [[2024]] }
`,
    ),
    'Research/Claims/Segmented sleep in England.md': entry(
      `
id: SAMPLER010
type: claim
statement: In England, many people slept in two phases before the industrial age.
sources: [ekirch2005]
verdict: verified
`,
    ),
    'Research/Claims/All of Europe slept in two shifts.md': entry(
      `
id: SAMPLER011
type: claim
statement: Across Europe, everyone slept in two shifts.
`,
    ),
    'Research/Claims/The 1952 strike was the first.md': entry(
      `
id: SAMPLER012
type: claim
statement: The 1952 night bus strike was the first strike by night workers in London.
sources: [okafor2024]
verdict: disputed
`,
    ),
    'Research/People/Mary Okafor.md': entry(
      `
id: SAMPLER020
type: person
aliases: [Okafor]
who: Night bus driver on the N29, 1961 to 1991.
`,
    ),
    'Research/Organisations/Transport for London.md': entry(
      `
id: SAMPLER030
type: organisation
aliases: [TfL]
what: London's transport authority.
`,
    ),
    'Research/Ideas/Segmented sleep.md': entry(
      `
id: SAMPLER040
type: idea
definition: Sleep in two phases, with a waking hour between them.
`,
    ),
    'Research/Events/1952 night bus strike.md': entry(
      `
id: SAMPLER050
type: event
date: 1952
`,
    ),
    'Research/Places/Smithfield Market.md': entry(
      `
id: SAMPLER060
type: place
where: Farringdon, London
`,
    ),
  }
}
