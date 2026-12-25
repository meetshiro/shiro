// The non-fiction sample for a new writer who switched AI off on the first run: "Shiro: A
// Practical Guide", a short guide to the app with no word about its AI, laid out as a finished
// non-fiction project taken all the way (structure, fields, Research with sources and citations,
// comments, passes, versions, editions), so it shows every feature it explains. It points to the
// companion novel, "The Light at Heron Point" (heron.ts), for what only fiction has. English only.

const json = (v: unknown) => `${JSON.stringify(v, null, 2)}\n`
const entry = (front: string, body = '') => `---\n${front.trim()}\n---\n\n${body.trim()}\n`
/** Front matter as YAML: JSON values are YAML too. */
const fm = (o: Record<string, unknown>) =>
  Object.entries(o)
    .filter(([, v]) => v !== undefined)
    .map(([k, v]) => `${k}: ${JSON.stringify(v)}`)
    .join('\n')

/** Every section went through both passes of the book. */
const PASSES = { clarity: { step: 'done', checks: [0, 1, 2, 3] }, 'fact-check': 'done' }

interface Section {
  id: string
  synopsis: string
  label: 'Explainer' | 'How-to' | 'Reference'
  level: 'Start' | 'Everyday' | 'Later'
  /** Minutes the section's "Try it" takes. */
  minutes: number
  plotlines: string[]
  keywords?: string[]
  /** The beat of the book's structure the section carries. */
  beat?: string
  /** Point, example, try: the scene structure's three beats. */
  beats: [string, string, string]
  status?: string
  target?: number
  alternative?: string
  body: string
}

const section = (s: Section) =>
  `---\n${fm({
    id: s.id,
    type: 'scene',
    status: s.status ?? 'Final',
    synopsis: s.synopsis,
    label: s.label,
    keywords: s.keywords,
    plotlines: s.plotlines,
    structure_beat: s.beat,
    beats: s.beats,
    level: s.level,
    minutes: s.minutes,
    target: s.target,
    alternative: s.alternative,
    passes: PASSES,
  })}\n---\n\n${s.body.trim()}\n`

const APP = 'The app'
const CRAFT = 'The craft'

// What This Book Is, as it read before it was cut down: kept as a named version.
const OPENING_BEFORE = `Shiro is the app you are reading this in. It is a place to plan a book, write it, revise it and publish it, on a computer, in a browser or on a phone. This is a short guide to it.

It is also a finished project, made in Shiro from the first note to the exported ebook, and everything it describes, it uses. Its sections have statuses and descriptions on the Board. The works it cites are in Research. Its readers left notes in the margin. Its editions are ready in Publish. When this guide says "look at this book", it means the project you have open now.

You cannot break anything here. Change it, cut it, move it around, delete it.

Four ideas run through everything that follows.

**Your book is yours.** A project in the desktop app can be a folder of plain text files on your own disk. A project on Shiro Cloud is saved as you type and opens on any device you sign in on. Either way, you can take every file with you, readable in any other app.

**Nothing is lost by trying.** Shiro keeps a History as you write, and a trash for what you delete.

**Every tool waits until you need it.** You can write a whole book without opening half of what is in here.

**You decide.** Shiro never changes your text on its own.`

const OPENING = `Shiro is the app you are reading this in: a place to plan a book, write it, revise it and publish it, on a computer, in a browser or on a phone. This is a short guide to it.

It is also a finished project, made in Shiro from the first note to the exported ebook, and everything it describes, it uses. Its sections have statuses and descriptions on the Board. The works it cites are in Research. Its readers left notes in the margin. Its editions are ready in Publish. When this guide says "look at this book", it means the project you have open now.

You cannot break anything here. Change it, cut it, move it around, delete it. That is what it is for.

Three ideas run through everything that follows.

**Your book is yours.** A project in the desktop app can be a folder of plain text files on your own disk. A project on Shiro Cloud is saved as you type and opens on any device you sign in on. Either way, Export on Home hands you every file, in a form any other app can read.

**Nothing is lost by trying.** Shiro keeps versions of each section as you write, and a trash for what you delete. Be bold: the old version is still there.

**Every tool waits until you need it.** You can write a whole book with Write alone. The rest is here for the day a question comes up.

Shiro also has an assistant, which is called Shiro too. You switched it off, so it shows nowhere and reads nothing. If you change your mind one day, the switch is in You, under Shiro AI.

**Try it:** press ⌘⌥I to open the side panel and look at this section's Alternatives. A shorter take of it, called Short, is parked there.`

const OPENING_SHORT = `Shiro is the app you are reading this in: a place to plan a book, write it, revise it and publish it. This guide is about it, and it is also a finished project made in Shiro, so everything it describes, it uses.

Change it, cut it, delete it: nothing can break. Your files are yours, every version is kept, and every tool waits until you need it.

Shiro also has an assistant, called Shiro too. You switched it off. The switch is in You, under Shiro AI.

**Try it:** open the Board and read the cards.`

export function practicalVault(): Record<string, string> {
  return {
    '.shiro/project.json': json({
      id: '01JSAMPLEPRACTICALGUIDE01',
      title: 'Shiro: A Practical Guide',
      format: 'prose',
      fiction: false,
      genre: null,
      shape: 'book',
      audience: 'adult',
      extensions: ['people', 'timeline', 'sources', 'ideas'],
      language: 'en',
      spelling: 'en-GB',
      schema: 1,
      prefixes: true,
      createdAt: '2026-11-01T09:00:00.000Z',
      citations: { style: 'chicago-author-date' },
      structure: 'practical-guide',
      scene_structure: 'point-example-try',
      labels: [
        { name: 'Explainer', color: 'indigo' },
        { name: 'How-to', color: 'moss' },
        { name: 'Reference', color: 'slate' },
      ],
      statuses: ['To do', 'First draft', 'Revised', 'Final'],
      keywords: [
        { name: 'Keyboard', color: 'slate' },
        { name: 'Shiro Cloud', color: 'indigo' },
        { name: 'Desktop', color: 'moss' },
      ],
      fields: [
        {
          key: 'level',
          name: 'Level',
          type: 'list',
          options: ['Start', 'Everyday', 'Later'],
          colors: { Start: 'moss', Everyday: 'ochre', Later: 'plum' },
          card: true,
          help: 'When a new writer needs this section: on day one, every day, or some day.',
        },
        {
          key: 'minutes',
          name: 'Minutes to try',
          type: 'number',
          help: 'How long the "Try it" at the end of the section takes.',
        },
      ],
      plotlines: [
        { name: APP, color: 'vermilion' },
        { name: CRAFT, color: 'ochre' },
      ],
      passes: [
        {
          id: 'clarity',
          name: 'Clarity pass',
          color: 'slate',
          checklist: [
            'Terms are defined before they are used',
            'One idea per paragraph',
            'Examples come right after the idea',
            'No jargon a reader would trip on',
          ],
          state: 'done',
          scope: { kind: 'all' },
          from: 'clarity',
          startedAt: '2026-11-05T08:30:00.000Z',
          doneAt: '2026-11-06T17:10:00.000Z',
        },
        {
          id: 'fact-check',
          name: 'Fact check',
          color: 'moss',
          checklist: [
            'Every figure and date has a source',
            'Quotes match their source word for word',
            'Names, titles and spellings are right',
            'Claims marked To check are resolved',
          ],
          state: 'done',
          scope: { kind: 'all' },
          from: 'fact-check',
          startedAt: '2026-11-07T08:45:00.000Z',
          doneAt: '2026-11-08T16:20:00.000Z',
        },
      ],
      activePass: null,
      highlights: {
        yellow: 'Check a shortcut',
        green: 'Keep for the next edition',
        blue: 'Needs a source',
        red: 'Cut',
      },
      goals: { target: 7000, deadline: '2026-11-10' },
      publish: {
        subtitle: 'From the first note to the finished book',
        penName: {
          id: 'pn_ShiroSampleGuide',
          name: 'Shiro',
          bio: {
            en: 'Shiro is the pen name of the person who makes the writing app of the same name, and who answers the letters that come with it.',
          },
          alsoBy: [],
          links: [{ kind: 'website', url: 'https://meetshiro.com' }],
          rev: 1,
        },
        genre: 'Writing and publishing',
        description:
          'A short, practical guide to Shiro, the app for writing books, that is itself a finished book made in Shiro. Eight chapters walk from the first note to the exported ebook: the four lenses, planning with structures and fields, a notebook of sources, the habits that keep words safe, revising with comments and passes, and publishing. Each section ends with something to try, in the book you are holding.',
        keywords: ['writing app', 'how to write a book', 'self-publishing', 'Markdown', 'EPUB'],
        year: '2026',
        dedication: 'For everyone with a book in a drawer.',
        epigraph:
          '…three hours a day will produce as much as a man ought to write.\n– Anthony Trollope, *An Autobiography*',
        aiUse: 'none',
        cover: 'assets/cover.jpg',
      },
    }),

    // The book's own structure and the shape of its sections (docs/structures).
    '.shiro/structures/practical-guide.md': `---
structure: book
name: Practical guide
by: the shape of a how-to book
for: [non-fiction]
parts:
  - { name: Getting started, to: 25 }
  - { name: The work, to: 80 }
  - { name: Finishing, to: 100 }
---

## The promise · 0%

What the reader will be able to do by the end, said plainly, and how to read the book.

## The lay of the land · 10%

The main parts of the subject, named once, so later chapters can lean on them.

## Planning · 25%

How to decide what to do before doing it.

## Gathering · 40%

Where the material comes from, and how to keep it.

## The daily work · 55%

The habits the work depends on, day after day.

## Revision · 70%

Going back over it, one problem at a time.

## The finished thing · 85%

What a finished piece needs that a draft does not, and how to hand it over.

## Next steps · 97%

What the reader does tomorrow, on their own.
`,
    '.shiro/structures/point-example-try.md': `---
structure: scene
name: Point, example, try
by: the shape of a how-to section
---

## Point

What the reader should know after this section, in one sentence.

## Example

Where to see it at work: in this book, or in the companion novel.

## Try it

One small thing the reader can do now, in a few minutes.
`,

    // 1. Start here

    'Manuscript/01 Start Here/.folder.json': json({
      id: 'f-start-here',
      summary: 'What this book is, how to read it, and the novel that comes with it.',
      target: 800,
    }),
    'Manuscript/01 Start Here/01 What This Book Is.md': section({
      id: 'PRAC0101',
      synopsis: 'A guide to the app you are reading it in, and a finished project made with it.',
      label: 'Explainer',
      level: 'Start',
      minutes: 2,
      plotlines: [APP],
      beat: 'The promise',
      beats: [
        'This is a guide to Shiro, and a finished project made in it.',
        'Everything the guide describes, this project uses.',
        'Open the side panel and find the shorter take.',
      ],
      target: 300,
      alternative: 'Full',
      body: OPENING,
    }),
    'Manuscript/01 Start Here/02 How to Read It.md': section({
      id: 'PRAC0102',
      synopsis: 'In any order, a section at a time, trying things as you go.',
      label: 'How-to',
      level: 'Start',
      minutes: 1,
      plotlines: [APP],
      keywords: ['Keyboard'],
      beats: [
        'Read in any order and try things here.',
        'The lenses along the top, and ⌘K for everything.',
        'Press ⌘K and type board.',
      ],
      body: `Each section of this book is short, and most end with something to try. Try it here, in this project. That is what it is for.

Read it in any order. If you only have ten minutes, read this chapter and the next one, which walks through the four parts of the window. Come back to the others the day you need them: planning before you plan, revising when you have a draft.

Some things worth knowing first:

- The words along the top of the window are the **lenses**: Board, Write, Research and Publish. Each is a different way of looking at the same project, and a change made in one shows in all the others. Ctrl+1 to Ctrl+4 switch between them.
- **⌘K** opens one search for everything: sections, notes, Research entries, comments, commands and help. If you forget where something lives, start there.
- The **side panel** on the right of Write, which ⌘⌥I opens and closes, holds what belongs to the section you are in: its details, notes, comments, versions and more.

Shortcuts in this book are written for a Mac. On Windows and Linux, Ctrl takes the place of ⌘, and Alt the place of ⌥, so ⌘K is Ctrl+K. Every shortcut can be changed in You, under Shortcuts.

This book's **Research** holds the works it cites and a small glossary of book words, under Ideas. When a word like [[Front matter|front matter]] or [[Trim size|trim size]] appears, its definition is one click away.

**Try it:** press ⌘K and type *board*.`,
    }),
    'Manuscript/01 Start Here/03 The Companion Novel.md': section({
      id: 'PRAC0103',
      synopsis: 'The Light at Heron Point, a short finished novel, shows what only fiction has.',
      label: 'Explainer',
      level: 'Start',
      minutes: 3,
      plotlines: [APP, CRAFT],
      beats: [
        'A novel on the same shelf shows the fiction side.',
        'Four points of view, a flashback, a map and a family tree.',
        'Open the novel and look at its Board.',
      ],
      body: `This guide is non-fiction, so its notebook is called Research, and its parts are chapters and sections. A novel is built a little differently: its notebook is called World, its sections are scenes, and it has things a guide never needs, like points of view and a story told out of order.

So a novel came with this guide. It is on the same shelf: *The Light at Heron Point*, a short finished novel in four chapters and twelve scenes, about the last keeper of a lighthouse that no longer needs one.

Whenever this guide says "open the novel", that is the one it means. It is worth a look for:

- **Points of view.** Four people tell it: Marguerite Aubry, the keeper; Sami Haddad, an engineer from the lighthouse authority; Odile Kerhervé, who runs the café; and Jules Kerhervé, her grandson. The Board shows whose scene each card is.
- **Time.** The chapter "Fourteenth of November" goes back to 1998. Its scenes are marked as a flashback, and the labels Present, 1998 and The town tint the cards.
- **A world.** A map of Port Sorrel and Heron Point, a family tree of the Kerhervés, a secret and who knows it, and a kind of entry the author made up for the book: Logbook.

Both books are finished, and both are yours. Nothing in one depends on the other: delete either whenever you like.

**Try it:** go back to Home, open the novel, and look at its Board. Then come back here.`,
    }),

    // 2. The lenses

    'Manuscript/02 The Lenses/.folder.json': json({
      id: 'f-lenses',
      summary: 'The four parts of the window: Board, Write, Research or World, and Publish.',
      target: 850,
    }),
    'Manuscript/02 The Lenses/01 Board.md': section({
      id: 'PRAC0201',
      synopsis: 'The whole project at a glance, as cards.',
      label: 'Explainer',
      level: 'Start',
      minutes: 2,
      plotlines: [APP],
      beat: 'The lay of the land',
      beats: [
        'The Board shows the project as cards, one per section.',
        "This book's cards carry a status, a label and a level.",
        'Drag a card and see Write follow.',
      ],
      body: `The Board shows your project as cards, one per scene or section, in columns by chapter. It is where you plan, and where you go when you have lost the shape of the thing.

Each card can carry a short description, a status, a label, keywords and any field you add yourself. In this book, every card says what its section is for, whether it is an explainer, a how-to or reference, and its level: Start, Everyday or Later. The top of each column says what the chapter's cards have in common, so the cards can say what sets each one apart.

Drag a card to move a section; the text moves with it. Double-click a card to open it in Write.

The Board has other views for other questions:

- **List** shows every section as a row, with its details in columns.
- The **Tools** menu holds three more. **Timeline** lays scenes out in story time, for a book that jumps around. **Grid** puts plotlines in rows and scenes in columns. **Charts** draws the whole project at once.

The **Filter** menu shows only the cards you ask for: one status, one label, a keyword, a field.

None of this is required. Some writers plan every scene before they write a word; others never open the Board until the second draft. Shiro works either way.

**Try it:** drag the card "How to Read It" above "What This Book Is". Then open Write. The order has changed there too. Drag it back when you are done.`,
    }),
    'Manuscript/02 The Lenses/02 Write.md': section({
      id: 'PRAC0202',
      synopsis: 'Where the text is: one section at a time, or the whole thing.',
      label: 'Explainer',
      level: 'Start',
      minutes: 2,
      plotlines: [APP],
      keywords: ['Keyboard'],
      beats: [
        'Write is the page, with the outline and the side panel.',
        'This book in one long page, or a section at a time.',
        'Select a sentence and see what appears.',
      ],
      body: `Write is where you spend most of your time. The outline on the left lists your chapters and sections: click to jump, drag to reorder. The switch at its top shows the project as one long page, or one section at a time.

The side panel on the right holds what belongs to the section you are in. Its tabs show the section's details (status, label, description and your own fields), the notes linked to it, its comments, its History, the alternatives and the passages you cut and kept. ⌘⌥I opens and closes it.

Shiro saves as you type. There is no Save button, because there is nothing to forget.

The page itself is plain on purpose. Select words and a small bar appears, with bold, italic and the rest of the formatting, and Comment. Type **/** for the rest: headings, lists, quotes, a section break, a footnote, a citation, an image.

Some keys worth learning early:

- **⌘N** makes a new section.
- **⌘⌥↓** and **⌘⌥↑** go to the next and previous section.
- **⌘F** finds words in the section, and **⌘⌥H** finds and replaces in the whole project.
- **⌥⌘L** switches between the two themes, Paper and Ink.

**Try it:** select a sentence in this section and look at what appears.`,
    }),
    'Manuscript/02 The Lenses/03 Research and World.md': section({
      id: 'PRAC0203',
      synopsis: 'The notebook beside the book: sources, people, ideas, places.',
      label: 'Explainer',
      level: 'Start',
      minutes: 3,
      plotlines: [APP],
      beats: [
        'Every project has a notebook: World or Research.',
        "This book's Research holds its sources and a glossary.",
        'Open the entry for EPUB under Ideas.',
      ],
      body: `Every project has a notebook. In a novel it is called **World**: characters, places, groups, the rules of the place, the timeline of what happened before page one. In non-fiction, like this book, it is called **Research**: sources, claims to check, people, organisations, ideas and events.

Each entry is a page with fields on top and free notes below. Write an entry's name in your text and Shiro links it: hover the name to see the entry, and click it to open it. In this book, every person and work named in the text has an entry, so the links are already there. When a writer such as [[Anthony Trollope]] comes up later, try hovering his name.

Research also keeps what non-fiction needs to be trusted. A source keeps its citation details, so the bibliography writes itself when you export. A claim keeps the sources it rests on and whether you have checked it. Chapter four goes through all of it.

World does the equivalent for fiction, and more besides: a relationship map, family trees, maps of places with pins, and who knows what at each point of the story. Open the novel's World to see them.

**Try it:** open Research, then Ideas, and read the entry for [[EPUB]]. You will need it in chapter seven.`,
    }),
    'Manuscript/02 The Lenses/04 Publish.md': section({
      id: 'PRAC0204',
      synopsis: 'Where the book leaves Shiro, and where the project keeps its settings.',
      label: 'Explainer',
      level: 'Start',
      minutes: 2,
      plotlines: [APP],
      beats: [
        "Publish holds what a finished book needs, and the project's settings.",
        "This book's details, editions and goals are filled in.",
        'Open Publish and look at the preview.',
      ],
      body: `Publish is where the book leaves Shiro.

It holds what a finished book needs and a draft does not: the title page, the blurb, the cover, front and back matter, your pen name. The **Export as** button, at the top right, makes the files: an EPUB for ebook stores, a PDF for print, a Word file for an editor, and plain Markdown to keep. Exporting never changes your manuscript, so export as often as you like.

Publish is also where the project keeps its settings, in the list on the left:

- **Goals**: how many words, by when, and how you are doing.
- **Structure**: the shape the book follows, if you want one.
- **Labels, keywords and fields**: the names and colours the Board uses.
- **Templates**: what a new section, note or entry starts from.
- **Trash**: what you deleted, for thirty days.

Above them, **Readers** keeps the copies out with beta readers, their feedback, and the copies to give.

In this book all of it is filled in, so you can see what a finished project looks like from the inside. Chapter seven goes through it in order.

**Try it:** open Publish and press Preview. This book is ready to export as it is.`,
    }),

    // 3. Planning

    'Manuscript/03 Planning/.folder.json': json({
      id: 'f-planning',
      summary: 'Structures and beats, plotlines, fields and charts, collections.',
      target: 950,
    }),
    'Manuscript/03 Planning/01 Structures and Beats.md': section({
      id: 'PRAC0301',
      synopsis: 'A shape for the book, and a shape for each section, both only suggestions.',
      label: 'How-to',
      level: 'Later',
      minutes: 4,
      plotlines: [APP, CRAFT],
      beat: 'Planning',
      beats: [
        'A structure places beats along the book; a scene structure names the beats inside a scene.',
        'This book follows its own: Practical guide, and Point, example, try.',
        'Open Publish › Structure.',
      ],
      body: `A **structure** is a shape for the whole book: a few parts, and beats placed along it, each at a share of the length. Three acts is one. A memoir arc is another. A structure is only ever a suggestion. It never moves your text; it shows where the book stands against the shape you chose.

You choose one in Publish › Structure, where its shape is drawn. To see which section carries each beat, open the book's own page in Write (the command Book page) and choose **Structure**: every beat is listed with its section, or Not placed yet. A section carries a beat when you tag it in its details, and the Board's Filter can then show only the sections on a beat.

This book follows a structure of its own, called Practical guide, kept in the project with its eight beats: The promise, The lay of the land, Planning, Gathering, The daily work, Revision, The finished thing and Next steps. Each chapter opens on one. The novel follows the classic three acts, with a beat on each card.

A **scene structure** does the same inside a single scene or section. The novel's scenes use Goal, conflict, outcome: what the character wants, what stands in the way, and how it ends. This book's sections use Point, example, try, which is why each one says something, shows it, and ends with something to do. The Beats card in the side panel lists a section's beats, one per line.

If you like to plan, structures give you a frame. If you would rather find the shape as you write, leave them off: nothing else depends on them.

**Try it:** in Write, open the book's page, choose Structure, and find which section carries the beat called Revision.`,
    }),
    'Manuscript/03 Planning/02 Plotlines.md': section({
      id: 'PRAC0302',
      synopsis: 'Threads through the book, in rows on the Grid.',
      label: 'How-to',
      level: 'Later',
      minutes: 3,
      plotlines: [APP, CRAFT],
      beats: [
        'Plotlines are threads that run through the book, shown on the Grid.',
        'This book has two threads: the app and the craft.',
        'Open the Grid and find a section on both.',
      ],
      body: `Most books have more than one thread. A novel has its main plot, a subplot, a character's arc. A how-to book has its threads too: in this one, the app on one side, and the craft of writing a book on the other.

A **plotline** is one such thread. You name it and give it a colour, and each scene or section says which plotlines it moves forward, with a line on what it does for each.

The Board's **Grid**, in the Tools menu, draws them: plotlines in rows, scenes in columns, and a mark where they meet. It is the fastest way to see a thread go quiet for too long, or two threads crowd the same chapter.

In this book, most sections are on The app. Some are on The craft too, like the one on goals, which owes as much to Anthony Trollope as to the app. On the Grid you can see that the craft thread is thin at the start and thicker from the middle on, which is the shape this kind of guide should have: show the tools first, then how to use them well.

The novel uses the Grid for what novels use it for: one row per thread of the story, so you can follow each across its twelve scenes.

**Try it:** open the Board, choose Tools, then Grid. Find a section that is on both threads.`,
    }),
    'Manuscript/03 Planning/03 Fields and Charts.md': section({
      id: 'PRAC0303',
      synopsis: 'Labels, keywords and fields of your own, and charts drawn from them.',
      label: 'How-to',
      level: 'Later',
      minutes: 4,
      plotlines: [APP],
      beats: [
        'Labels, keywords and your own fields say what each section is.',
        'Level on every card, and a chart of minutes to try.',
        'Open Charts and find Minutes to try.',
      ],
      body: `A card can say a great deal, and you choose what.

**Statuses** say how far along a section is. This book uses the usual four: To do, First draft, Revised and Final. **Labels** say what kind of section it is, in six colours: here, Explainer, How-to and Reference. **Keywords** are tags you can put any number of on a card: here, Keyboard for sections that teach shortcuts, Shiro Cloud and Desktop for what only works in one place.

When none of those fits, make a **field** of your own: a number, a date, a choice from a list, a tick box, a rating, a link to an entry. This book has two. Level is a list (Start, Everyday, Later), shown on every card. Minutes to try is a number: how long the "Try it" at the end of a section takes. The novel has a Tension rating on each card.

All of them live in Publish › Labels, keywords and fields, where you can rename them, recolour them and choose which show on cards.

The Board's **Charts**, in the Tools menu, draws the whole project from these values. Some charts come with Shiro, such as Words, a bar for each section. Others are the project's own: this book has one called Minutes to try, a bar for each section. Charts opens on Ratings, a line for each number or rating field; in the novel, it draws tension rising and falling across the book.

**Try it:** open the Board, choose Tools, then Charts, and pick Minutes to try. Which chapter asks the most of you?`,
    }),
    'Manuscript/03 Planning/04 Collections.md': section({
      id: 'PRAC0304',
      synopsis: 'Lists of sections you pick, or searches that keep themselves up to date.',
      label: 'How-to',
      level: 'Later',
      minutes: 2,
      plotlines: [APP],
      beats: [
        'A collection is a list you pick, or a saved filter.',
        'Read these first, and Keyboard shortcuts.',
        'Open Keyboard shortcuts from the Filter menu.',
      ],
      body: `Sometimes you want to see a few sections together that do not sit together in the book: the ones you need to rewrite, the ones a reader liked, every section that mentions a shortcut.

A **collection** is that list. There are two kinds.

- A **manual** collection is a list you make by hand. Choose Add to collection on a card, and it is in. This book has one called Read these first, with the three sections to start with.
- A **smart** collection is a saved filter. Set the Board's Filter the way you want it, then choose Save these filters as a collection. It keeps itself up to date: a section that gets the keyword tomorrow is in it tomorrow. This book has one called Keyboard shortcuts, which holds every section with the keyword Keyboard.

Open a collection from the Board's Filter menu and the Board shows only its cards. A section can be in any number of collections, and deleting a collection deletes nothing else.

Collections are for the questions you ask more than once. If you only ask once, the Filter is quicker.

**Try it:** open the Filter menu on the Board and choose the collection Keyboard shortcuts. Then add the keyword Keyboard to another card, and watch it join.`,
    }),

    // 4. The Notebook

    'Manuscript/04 The Notebook/.folder.json': json({
      id: 'f-notebook',
      summary:
        'Entries, links and mentions; sources and citations; whiteboards and maps; the style sheet.',
      target: 1000,
    }),
    'Manuscript/04 The Notebook/01 Entries, Links and Mentions.md': section({
      id: 'PRAC0401',
      synopsis: 'Pages for people, sources and ideas, linked wherever the text names them.',
      label: 'How-to',
      level: 'Everyday',
      minutes: 3,
      plotlines: [APP],
      keywords: ['Keyboard'],
      beat: 'Gathering',
      beats: [
        'Entries are pages with fields; names in the text link to them.',
        'Every person and work in this book has an entry.',
        'Link an entry from the text.',
      ],
      body: `A notebook is made of **entries**: one page each, with fields at the top and free notes below. Research has kinds of entry for non-fiction (sources, claims, people, organisations, ideas, events) and World has its own for fiction (characters, places, groups, lore and more).

Entries earn their keep through **mentions**. When your text names an entry, or one of its other names, Shiro links it. Hover the name to see the entry; click to open it. The entry, in turn, lists every section that names it.

Some links you make on purpose. Type \`[[\` in the text, start typing a name, and pick the entry. If nothing has that name yet, the link waits until something does. ⌘⇧K adds or edits a link on the selected words.

And some mentions slip through unlinked, such as a name typed in a hurry or with another spelling. An entry lists its **unlinked mentions**, and Link all links every one.

In this book, the people and organisations it names, such as [[Dorothea Brande]] or the [[Library of Congress]], each have an entry, and so do the words in its glossary: [[Scene|scene]], [[Synopsis|synopsis]], [[Point of view|point of view]].

Notes are the other half of a notebook. A note in Notes can be linked to a section, so it shows in that section's side panel when you are there. This book has two, one about its reading list and one for the next edition.

**Try it:** at the end of this paragraph, type \`[[\` and link the entry for [[Plain text|plain text]].`,
    }),
    'Manuscript/04 The Notebook/02 Sources and Citations.md': section({
      id: 'PRAC0402',
      synopsis: 'Sources that format themselves, citations, footnotes, claims and an index.',
      label: 'How-to',
      level: 'Later',
      minutes: 5,
      plotlines: [APP, CRAFT],
      keywords: ['Keyboard'],
      beats: [
        'A source keeps its citation; the text cites it by key.',
        'This book cites Trollope and the EPUB standard, with a bibliography.',
        'Cite a source with ⌘⇧C.',
      ],
      body: `Non-fiction asks to be trusted, and trust is a matter of being able to check. Research keeps what that takes.

A **source** is an entry for a book, an article, a web page or a document. Add one by its DOI, its ISBN or its address, and Shiro fills in what it can; or type the details yourself. Each source has a **citation key**, a short name such as trollope1883.

To **cite** it, put the caret where the citation goes and press ⌘⇧C. In the file, a citation is the key with an @ in square brackets, the way Pandoc reads it, so other tools understand it too. On the page it shows in the citation style the project uses: this book's is Chicago author-date, and APA, MLA, Harvard and Chicago notes are there too. When you export, the citations are formatted and the bibliography is made from the sources you cited. Fix a source once, and every citation of it is fixed.

A **footnote** is ⌘⌥F. Where footnotes print (at the foot of the page, after each chapter or at the end of the book) is a setting of the export, not of the text.[^1]

A **claim** is a sentence you mean to check, with the sources it rests on and a verdict. This book has one, about how fast Trollope wrote, marked verified.

For print, select a word and choose **Index** to mark it for the index at the back. %%index: Index%%People, organisations and ideas can be indexed wherever they are named, with no marking at all.

[^1]: This one prints at the foot of the page.

**Try it:** put the caret at the end of this sentence, press ⌘⇧C and cite *An Autobiography*.`,
    }),
    'Manuscript/04 The Notebook/03 Whiteboards and Maps.md': section({
      id: 'PRAC0403',
      synopsis: 'Boards of cards and arrows, mind maps, maps and family trees.',
      label: 'How-to',
      level: 'Later',
      minutes: 4,
      plotlines: [APP],
      beats: [
        'Whiteboards and mind maps are pages of the notebook to think on.',
        "This book's plan is a whiteboard and a mind map.",
        'Open the whiteboard The Plan.',
      ],
      body: `Some thinking does not fit in lines. The notebook has pages for that.

A **whiteboard** is a free canvas of cards: a section, a note, an entry, a picture or a few words of your own, joined by arrows and gathered into groups. A section's card follows the section when you rename or move it. A whiteboard is saved as an open format called JSON Canvas, so other apps that read it, such as Obsidian, open the same board.

This book was planned on one. It is in Research, under Whiteboards, and it is called The Plan: the eight chapters as groups, a few sections as cards, a sketch for the cover, and arrows for what each chapter leans on.

A **mind map** is a page whose notes are a list: the heading in the middle, each indent a branch. Write the list and the map draws itself. This book has one, called What a Finished Book Needs. Because it is only a list, any text editor can read it.

Fiction has two more. A **map** is a picture of a place with entries pinned to it, zones drawn on it and routes between them; the novel has one of Port Sorrel and Heron Point. And the **relationship map** draws how the people in a book are related, as a web or as a family tree; the novel's shows the Kerhervés.

**Try it:** open Research, then Whiteboards, then The Plan, and move a card to where you think it belongs.`,
    }),
    'Manuscript/04 The Notebook/04 The Style Sheet.md': section({
      id: 'PRAC0404',
      synopsis: 'The words that must always be spelt one way.',
      label: 'Reference',
      level: 'Later',
      minutes: 2,
      plotlines: [APP, CRAFT],
      beats: [
        'The style sheet keeps the spellings and capitals the book has chosen.',
        "This book's: Shiro Cloud, ebook, organise.",
        'Add a word to the style sheet.',
      ],
      body: `Copy editors keep a **style sheet** for every book: a list of the decisions it has made, so they are made once. Is it *ebook* or *e-book*? *Organise* or *organize*? Is the café called The Anchor or the Anchor?

Shiro keeps one in the notebook, under Style sheet. Each word has a kind:

- **Fixed**, for a name that must never change, such as Shiro Cloud.
- **Spelling**, for the form the book prefers, such as ebook.
- **Capitals**, for how it is capitalised, such as EPUB.
- **Invented**, for a word the book made up, which the spellchecker should leave alone.

Each can have a note saying why. The spellchecker reads the list, so a word on it is never marked as a mistake, and a project can also keep words in its own dictionary when you choose Add to dictionary on a word the spellchecker underlines.

This book's style sheet is short, as a guide's should be. It spells *ebook* as one word, keeps *Shiro Cloud* as a name, and follows British spelling, as the project is set to: *organise*, *colour*. The novel's is longer, because novels invent more: its people, its café, its boats.

A style sheet is also a kindness to whoever reads the book after you: an editor, a translator, a co-author. They will find the decisions written down instead of guessing.

**Try it:** open Research, then Style sheet, and add a word you always misspell.`,
    }),

    // 5. Every day

    'Manuscript/05 Every Day/.folder.json': json({
      id: 'f-every-day',
      summary: 'Saving and versions, alternatives, the stash and the Inbox, search, goals, focus.',
      target: 1250,
    }),
    'Manuscript/05 Every Day/01 Nothing Gets Lost.md': section({
      id: 'PRAC0501',
      synopsis: 'Saving, versions, project history, the trash and backups.',
      label: 'Explainer',
      level: 'Everyday',
      minutes: 2,
      plotlines: [APP],
      keywords: ['Keyboard', 'Shiro Cloud', 'Desktop'],
      beat: 'The daily work',
      beats: [
        'Shiro saves as you type and keeps versions; nothing is lost by trying.',
        "This book's first section has a named version.",
        'Name a version with ⌘⌥S.',
      ],
      body: `Writers lose work in three ways: the computer fails, they change something they wish they had not, or they delete something and regret it.

For the first, there is where your project lives. A project on Shiro Cloud is saved as you type, with a copy on each device you use, so a lost laptop costs you nothing: sign in somewhere else and it is there. A project in the desktop app is a folder of plain files on your disk, and Shiro also keeps zipped backups of it, which You › Backups can send to another drive. And Export on Home gives you any project as plain files, for a copy of your own.

For the second, there is **History**. Shiro takes a snapshot of a section before its first change of the day, after each half hour of writing, and before a large change. Open History in the side panel to see them, compare any two, and bring back a paragraph or the whole section. Before something drastic, press ⌘⌥S, **Take a snapshot**, and give it a name you will find again. Snapshots you name are always kept.%%index: History%%

**Project history**, ⌘⌥Z, lists every change across the project, and undoes any one of them without touching what came after.

For the third, there is the **trash**. A deleted section, chapter, note or entry waits in Publish › Trash for thirty days.

So be bold. Cut the chapter. Rewrite the ending. The old one is still there.

**Try it:** open History for the section "What This Book Is". There is a snapshot named "Longer opening": compare it with the text as it is now.`,
    }),
    'Manuscript/05 Every Day/02 Alternatives, the Stash and the Inbox.md': section({
      id: 'PRAC0502',
      synopsis:
        'Other takes of a section, cut passages kept for later, and things caught on the way.',
      label: 'How-to',
      level: 'Everyday',
      minutes: 4,
      plotlines: [APP, CRAFT],
      keywords: ['Keyboard'],
      beats: [
        'Three places for what is not in the book yet.',
        'A parked take, a stashed paragraph and an Inbox item in this book.',
        'Cut a sentence to the stash.',
      ],
      body: `Three places hold what is not in the book, or not yet.

**Alternatives** are other takes of the same section, all kept. One is in the book: it is the one that is exported and counted. The others are parked beside it, each with a name and a note on what it tries. Choose New alternative in the side panel, start from a copy or from an empty page, and write. Compare two takes side by side, use another one in the book, or settle on one when you have decided. This book's first section has two takes: Full, which is in the book, and Short, for readers in a hurry. The novel parks an alternative take of one of its scenes.

The **stash** is for passages you cut but cannot quite let go of. Select them and press ⌘⌥X, Cut to the stash. They wait in the side panel, with the section they came from and the day. Drag one back into the text, or put it at the caret. This book's stash has the paragraph that used to explain where a project lives, before it moved to the section above.

The **Inbox** is for what you catch before it has a place: a line on the bus, a link, a photo of a page. Open it from ⌘K, Open the Inbox, type and press Enter. When you are ready, move each item where it belongs: to a note, an entry, a source. This book's Inbox has one idea still waiting: a page of shortcuts.

**Try it:** select a sentence of this section, press ⌘⌥X, then find it in the stash and put it back.`,
    }),
    'Manuscript/05 Every Day/03 One Search.md': section({
      id: 'PRAC0503',
      synopsis: 'Everything is one ⌘K away.',
      label: 'Reference',
      level: 'Start',
      minutes: 1,
      plotlines: [APP],
      keywords: ['Keyboard'],
      beats: [
        '⌘K finds any section, entry, comment or command.',
        'Signs narrow the search: >, @, # and !.',
        'Press ⌘K and type version.',
      ],
      body: `Shiro has a lot in it, and nobody remembers where all of it lives. You do not need to.

**⌘K** opens one search box for everything. Before you type, it shows what you opened recently and the commands you use most. Type a few letters of a section's title and it is there. Type a person's name and you get their entry and the sections that name them. Type what you want to do, such as *export*, *focus* or *new chapter*, and the command is there with its shortcut beside it, so next time you can skip the search. Type a question, and the help pages that answer it are listed too.

A sign at the start narrows it down:

- **>** shows only commands, grouped by what they do.
- **@** searches the entries of Research or World.
- **#** searches the text of your sections and notes.
- **!** searches comments.

When the search finds words in your text, its last row offers to find and replace them across the project.

On a section or an entry, ⌘↩ opens it beside the one you are in, so you can read a source while you write.

**Try it:** press ⌘K, type *version*, and see what you can do.`,
    }),
    'Manuscript/05 Every Day/04 Goals and Sprints.md': section({
      id: 'PRAC0504',
      synopsis: 'A target, a deadline, a pace, and a timer for the day.',
      label: 'How-to',
      level: 'Everyday',
      minutes: 25,
      plotlines: [APP, CRAFT],
      beats: [
        'A target and a deadline give a pace; a sprint gives a session.',
        "Trollope's diary and his watch.",
        'Run a sprint and leave a note for next time.',
      ],
      body: `Books are finished by people who write a little most days. That is old advice. In 1883, the novelist [[Anthony Trollope]] described keeping a diary for each book, with the pages he had written entered day by day, and his pages a week "about 40". His page was 250 words, and he had every word counted [see @trollope1883, chap. 7].[^2] Later in the same book he says he wrote with his watch in front of him, asking 250 words of himself every quarter of an hour, for three hours a day [@trollope1883, chap. 15].

Shiro can keep that diary for you.

In Publish › **Goals**, give the project a **target** in words, and a **deadline** if it has one. With both, Shiro works out how many words a day it takes, and shows a forecast: at your pace, when you will finish. Set a daily goal too, if you like, and You › Progress keeps the days.

A **sprint** is Trollope's watch. Start one from the timer at the top right of Write, or with ⌘K, Writing sprint. Choose 25 minutes, Pomodoro rounds with breaks, or your own length, and a word target if you like. Write without stopping. When it ends, you see what it added.

At the end of a sprint, Shiro asks for a **note for next time**: where you stopped, and what comes next. It shows the next time you open the section. Ernest Hemingway advised stopping while you still know what happens next, so the next day starts easily [@hemingway1935]. The note is how you keep that.

[^2]: He had promised his publishers a set number of words for each book, and says he never sent one a word short.

**Try it:** start a 25-minute sprint on a section of your own, and leave a note at the end.`,
    }),
    'Manuscript/05 Every Day/05 Focus and Nooks.md': section({
      id: 'PRAC0505',
      synopsis: 'The page and nothing else, in a place of your choosing.',
      label: 'How-to',
      level: 'Everyday',
      minutes: 5,
      plotlines: [APP, CRAFT],
      keywords: ['Keyboard'],
      beats: [
        'Focus mode leaves the page alone, in a nook.',
        'Brande on writing first thing.',
        'Press ⌘⇧F and choose a nook.',
      ],
      body: `In 1934, [[Dorothea Brande]] told new writers to get up a little earlier and write before doing anything else: before talking, before reading, while the mind is still quiet [@brande1934]. Few of us can arrange our mornings that way. A quiet screen is easier.

**⌘⇧F** is focus mode. The outline, the side panel, the lenses and every button go, and the page stays. It is the same text as in Write, saved as you type. Esc brings everything back.

The page sits in a **nook**: a place to write in, with a backdrop and its own sound. Choose one from the backdrop and sound menu in focus mode, where More nooks finds others. The same menu sets the music and the sound of your keys, or silence. The plain page has no backdrop and no sound, if you would rather have neither.

Two themes dress the whole app: **Paper**, light, and **Ink**, dark. ⌥⌘L switches between them, or Shiro can follow your computer. **Display**, ⌘⌥D, sets the font, the size and the spacing of the page, and You holds the rest of the settings.

None of this writes the book. All of it makes the hour you sit down to write a little easier to start.

**Try it:** press ⌘⇧F, choose a nook, and write three sentences of anything. Then press Esc.`,
    }),

    // 6. Revising

    'Manuscript/06 Revising/.folder.json': json({
      id: 'f-revising',
      summary: 'Comments and tasks, revision passes, markers and highlights, find and replace.',
      target: 950,
    }),
    'Manuscript/06 Revising/01 Comments and Tasks.md': section({
      id: 'PRAC0601',
      synopsis: 'Notes in the margin, from you and your readers, and the ones that become tasks.',
      label: 'How-to',
      level: 'Everyday',
      minutes: 3,
      plotlines: [APP, CRAFT],
      keywords: ['Keyboard'],
      beat: 'Revision',
      beats: [
        'Comments sit on exact words; a comment can become a task.',
        "This book's readers left notes, all resolved but one task.",
        'Comment on a sentence and make it a task.',
      ],
      body: `A **comment** sits in the margin, on the exact words it is about. Select a passage and choose Comment, or press ⌘⌥M. Comments are for notes to yourself, and for the people who read the book before it is out: co-authors, an editor, beta readers.

A comment can be answered, and then **resolved** when it is dealt with. Resolved comments are not deleted: switch the list from Open to Resolved to see them, and reopen one if it comes back.

Any comment can also become a **task**: choose Make task, and it goes on the **Worklist**, with a due day and a revision pass if you like. The Worklist is in the side panel, beside the current pass. A task is done when its comment is resolved.

This book has been read. Two readers, Margot Lane and Tom Okafor, left notes in its margins: on the order of its first chapter, on the search, on the sprint. Each was answered and resolved. An editor, Sam Ito, left one note that is still open, as a task: a shortcut to check on Windows before the next edition, in the section on find and replace.

The novel's margins hold its readers' notes too, all resolved.

Comments travel with the project, but they never go into an export: what readers see is only the text.

**Try it:** open Comments in the side panel and switch to Resolved. Then open the one task on the Worklist and see where it leads.`,
    }),
    'Manuscript/06 Revising/02 Revision Passes.md': section({
      id: 'PRAC0602',
      synopsis: 'One read through the book for one kind of problem, with a checklist.',
      label: 'How-to',
      level: 'Later',
      minutes: 5,
      plotlines: [APP, CRAFT],
      keywords: ['Keyboard'],
      beats: [
        'A pass is one read for one problem, with a checklist and a colour.',
        'This book had a clarity pass and a fact check.',
        'Open the passes and read the clarity checklist.',
      ],
      body: `Editors do not fix everything at once. They read a book several times, looking for one kind of problem each time: first the structure, then each scene, then the sentences, then the typos. Each read is a **pass**.

Shiro keeps passes in the side panel, under Pass and worklist. A pass has a name, a colour and a checklist, and covers the whole book, some chapters, or the sections with a given status. Start one, and Shiro keeps a copy of each section first, so you can compare afterwards. Then go section by section: tick the checklist, mark the section done, go to the next.

While a pass is running, what you change takes its colour, so you can see later what the pass did. The colours stay out of your exported text.

Shiro offers passes for each kind of book. Non-fiction has an argument pass, a clarity pass and a fact check among them; fiction has character, dialogue and tension passes; every book has line and proof passes. You can adjust any of them, or make your own.

This book had two. The **clarity pass** asked of every section: are terms defined before they are used, is there one idea per paragraph, does the example come right after the idea? The **fact check** asked: does every date have a source, does every quote match its source word for word? Both are done, and every section shows it.

The way you work changes with the job, too: **Write** as usual, **Suggest** changes that wait to be accepted, **Revise** in the pass's colour, or **Read** with no typing at all. ⌘⇧M steps through them.

**Try it:** open Pass and worklist in the side panel and read the clarity pass's checklist.`,
    }),
    'Manuscript/06 Revising/03 Markers and Highlights.md': section({
      id: 'PRAC0603',
      synopsis:
        'Placeholders, highlights in colours that mean something, and the list of what is left.',
      label: 'How-to',
      level: 'Everyday',
      minutes: 2,
      plotlines: [APP, CRAFT],
      beats: [
        'Markers flag spots to come back to: placeholders and highlights.',
        'This book named its colours, and has none left.',
        "Highlight a word and read its colour's name.",
      ],
      body: `Writers have always left themselves notes in the text. Journalists type two capital letters, T and K, for "to come", where a fact is still missing, because the pair almost never appears in English, so it is easy to find again.

Shiro reads that pair as a **marker**. Type it where something is missing, or write a note inside it, between double square brackets after the pair and a colon, to say what. Either way the spot is flagged.

A **highlight** is a marker in colour: yellow, green, blue, red or purple. A colour means what you decide, and you can name it, so a highlight says why it is there. This book's colour key: yellow is *check a shortcut*, green is *keep for the next edition*, blue is *needs a source*, red is *cut*. The names show when you highlight.

Every marker in the project is listed in one place. Open ⌘K and choose Show the markers in the book, or open Markers in the side panel for the section you are in. Each opens its place in Write.

Before you send a book to Amazon, the checklist in Publish › Amazon KDP says whether any marker is still in the text. A finished book should have none, and this one has none left: every placeholder and highlight it once had was dealt with in the passes.

**Try it:** highlight a word in this section, and see the name of its colour.`,
    }),
    'Manuscript/06 Revising/04 Find and Replace.md': section({
      id: 'PRAC0604',
      synopsis: 'Finding words in a section or across the project, and changing them.',
      label: 'Reference',
      level: 'Everyday',
      minutes: 2,
      plotlines: [APP],
      keywords: ['Keyboard'],
      status: 'Revised',
      beats: [
        'Find in a section, or find and replace in the whole project.',
        'Match case, whole words and patterns.',
        'Find every "colour" in this book.',
      ],
      body: `**⌘F** opens the find bar over the section you are in. Type, and every match lights up; ⌘G goes to the next one, and ⌘⇧G to the one before.

The find bar has three switches, for the times a plain search finds too much:

- **Match case** tells capitals from small letters: Rose, not rose.
- **Whole words** finds only whole words: art, not party.
- **Regular expression** looks for a pattern, such as colou?r, which finds both spellings.

**⌘⇧H** opens the replace row in the section (Ctrl+Shift+H on Windows and Linux). **⌘⌥H** finds and replaces across the whole project, with the same switches.

Before a large replace, such as a renamed person or a changed spelling, take a snapshot of the sections it touches with ⌘⌥S. Then a mistake costs you nothing.

A tip from the style sheet: if you change your mind on a spelling, change it in the style sheet first, so the spellchecker agrees with you, and then replace it everywhere.

**Try it:** press ⌘⌥H, find *colour* with Whole words on, and see how many times this book uses it.`,
    }),

    // 7. Finishing

    'Manuscript/07 Finishing/.folder.json': json({
      id: 'f-finishing',
      summary: 'The details a finished book needs, its editions and export, and its readers.',
      target: 750,
    }),
    'Manuscript/07 Finishing/01 The Book Around the Text.md': section({
      id: 'PRAC0701',
      synopsis: 'Title, subtitle, pen name, blurb, cover, and front and back matter.',
      label: 'How-to',
      level: 'Later',
      minutes: 5,
      plotlines: [APP, CRAFT],
      beat: 'The finished thing',
      beats: [
        'A book is more than its text: details, cover, front and back matter.',
        "This book's details are all filled in, under the pen name Shiro.",
        'Open Publish › Details.',
      ],
      body: `A finished book is more than its text. Around it go a title page, a copyright page, perhaps a dedication and an epigraph, a table of contents, and at the back an author's note and the other books by the same writer. Publish keeps all of it.

**Details** holds the title and subtitle, the description that goes on the back cover and in the stores, keywords, the genre, the copyright year, the ISBN when you have one, the dedication and the epigraph. This book's are filled in: its dedication is *For everyone with a book in a drawer*, and its epigraph is a line of Trollope's.

The author of a book is always a **pen name**, even when it is your own name. A pen name keeps a bio, a list of books written elsewhere, links and a photo, and every book by that pen name takes them from it, so you write your bio once. This book is by Shiro, a pen name.

**Cover** takes a JPEG or a PNG, and says whether it is large enough for the stores. Shiro keeps the file in the project, so it travels with it. This book's cover is in place, and the sketch it started from is still on its whiteboard, The Plan.

The **front and back matter** is chosen for each edition when you export: title page, copyright, dedication, epigraph and contents at the front; also by, reading order, about the author and a newsletter at the back. The text of each comes from Details and the pen name, so you never type it twice.

**Try it:** open Publish › Details and read the description. Would you buy this book?`,
    }),
    'Manuscript/07 Finishing/02 Editions and Export.md': section({
      id: 'PRAC0702',
      synopsis: 'Editions, styles and formats, and the files that come out.',
      label: 'How-to',
      level: 'Later',
      minutes: 5,
      plotlines: [APP, CRAFT],
      beats: [
        'An edition is one thing you ship, with its own settings and style.',
        'This book has two: an ebook and a paperback.',
        'Export the ebook.',
      ],
      body: `What you ship is an **edition**: an ebook, a paperback, a large-print edition, a manuscript for an agent. Each starts from a template, keeps its own settings, and wears an **export style** that sets its fonts, how chapters open, and the ornament between scenes.

This book has two editions, an Ebook and a Paperback, both in the Modern style. The paperback is set for a 5 by 8 inch [[Trim size|trim size]], prints its footnotes at the foot of the page, and ends with a bibliography and an index of the terms marked in the text.

Export makes the files:

- **EPUB** for ebook stores and readers. It is a standard of the [[World Wide Web Consortium|W3C]], the body that looks after the web's own standards [@w3c2023].
- **PDF** for print, and for readers who want one.
- **Word** for an editor or an agent, with suggestions as tracked changes if you like.
- **Markdown**, **HTML** and plain text, to keep or to use elsewhere.

Libraries that keep books for the long run prefer open formats: the Library of Congress lists EPUB 3 and PDF/A among its preferred formats for digital books [@loc2025]. And your manuscript itself is plain Markdown, the format the CommonMark specification describes, with a few additions [@commonmark2024], so it will open in whatever anyone uses in fifty years.

Before each export, Shiro takes a snapshot named Before export, and Publish lists what might need a look first. None of it stops you. Export all, in the list of editions, makes every edition at once, in one zip.

**Try it:** open Publish, choose Export, pick the Ebook edition and press Preview.`,
    }),
    'Manuscript/07 Finishing/03 Readers.md': section({
      id: 'PRAC0703',
      synopsis: 'Sending the book to readers before it is out, and giving copies after.',
      label: 'Explainer',
      level: 'Later',
      minutes: 2,
      plotlines: [APP, CRAFT],
      keywords: ['Shiro Cloud'],
      beats: [
        'Readers comment before release; copies go out after.',
        "This book's readers' notes are in its margins.",
        'Open Publish › Readers.',
      ],
      body: `A book is not finished until someone else has read it.

Before it is out, the readers you choose can read it and comment. In Publish, under Readers, **Feedback** makes a review or a beta read: pick the chapters, invite the readers, and send them a link. They read in the browser, with no account, and leave comments, reactions and answers to a question at the end of a chapter. Their comments come back into your margins, on the exact passage. You can release the book a few chapters at a time and see who has opened what.

After it is out, **Copies to give** sends the finished book: an EPUB and a PDF to download or send to a Kindle, with a watermark for each reader and the limits you set. A reader list keeps the people who asked to hear about your next book.

Both need a Shiro Cloud plan, because the pages your readers open are hosted on Shiro Cloud.

You do not need them to see what readers give back. This book's margins hold its readers' notes, from Margot Lane and Tom Okafor, kept as resolved comments after each was dealt with. The novel's do too.

Choose readers who read the kind of book you wrote, ask them a question or two, and read every note twice before you change anything.

**Try it:** open Publish › Readers and look at what a round would ask of you.`,
    }),

    // 8. Where next

    'Manuscript/08 Where Next/.folder.json': json({
      id: 'f-where-next',
      summary: 'Your own project, templates, and letting this one go.',
      target: 550,
    }),
    'Manuscript/08 Where Next/01 Your Own Project.md': section({
      id: 'PRAC0801',
      synopsis: 'Close this one and start yours.',
      label: 'How-to',
      level: 'Start',
      minutes: 3,
      plotlines: [APP, CRAFT],
      keywords: ['Keyboard'],
      beat: 'Next steps',
      beats: [
        'Start your own project from Home.',
        'Fiction or non-fiction sets the lenses and the words.',
        'Make a new project.',
      ],
      body: `That is the tour. The rest you will find as you need it, through ⌘K, through the help pages, and through the occasional tip that appears when something new becomes useful.

When you are ready, go back to Home, the heron at the top left, and choose **New project**, or press ⌘N. Give it a title and say what kind of book it is: that sets the words the app uses. A novel gets World and scenes; non-fiction and memoir get Research and sections. You can change all of it later.

Start from a blank page if you like to find the shape as you go. Or start from a **template**, which sets up a structure, a few chapters and questions to think the book through. The next section is about them.

Then write. Not the whole thing, and not well: a page. The Board, the passes, the editions will all be there when the page has turned into a book.

**Try it:** go to Home and make a project for the book you have been meaning to write. Give it a title, even a bad one.`,
    }),
    'Manuscript/08 Where Next/02 Templates.md': section({
      id: 'PRAC0802',
      synopsis: 'Starting points for a project, a section, a note or an entry.',
      label: 'Reference',
      level: 'Later',
      minutes: 3,
      plotlines: [APP],
      beats: [
        'A template makes something once: a project, a section, a note, an entry.',
        "This book's How-to section template.",
        'Make a new section from it.',
      ],
      body: `A **template** makes something once, and then lets go of it: nothing links what it made back to it.

A **project template** sets up a whole project for its kind of book: a structure and its beats, an outline of chapters, notes with questions to answer, labels and fields. Shiro has templates for novels in many genres, for memoir and for how-to books. You can also save any project of your own as a template, to start the next one the same way.

A **section template**, a **note template** or an **entry template** is a single page with what every new one should hold. A paragraph in a quote is a prompt: it asks a question, and disappears once you have answered it. A project's own templates live in its Templates folder, and Publish › Templates chooses which one New section, New note and New entry start from.

This book has one, called How-to section. It is the shape every section here follows: the point, an example, and something to try. When you make a new section from it, the prompts ask for each.

The novel's templates are for scenes and characters, and ask other questions: what does this person want, what stands in the way?

**Try it:** add a section to the last chapter from the How-to section template, answer its prompts, then delete it.`,
    }),
    'Manuscript/08 Where Next/03 Letting This One Go.md': section({
      id: 'PRAC0803',
      synopsis: 'This project is yours to keep, change or delete.',
      label: 'Explainer',
      level: 'Start',
      minutes: 1,
      plotlines: [APP, CRAFT],
      beats: [
        'This project is yours: keep it, change it, or delete it.',
        'Everything here can be copied into your own work.',
        'Star the sections you will want again.',
      ],
      body: `This guide will stay on your shelf until you delete it. Delete it from Home whenever you like, and the novel with it. Nothing you write depends on them.

Before you do, take what is useful. Copy the structure, the fields or the style sheet into your own project. Keep the section on shortcuts open beside your page for a week. Star the sections you will want again: a star puts them in your starred list, so they are one click away from anywhere in the project. This book has three starred already.

And if you ever wonder how something was done here, the answer is in the project itself: in its details, its side panels, its Publish settings, its files. A Shiro project is plain text in folders, so you can read every part of it in any other app.

Whatever you keep or delete, the habits are the part worth taking: a little most days, a snapshot named before anything drastic, a pass for one problem at a time.

That is all. Go and write the book.`,
    }),

    // Versions, alternatives, comments, stash and the other files of a finished project.

    '.shiro/snapshots/PRAC0101/2026-11-03T09-14-00-000Z Longer opening.md': `---\n${fm({
      id: 'PRAC0101',
      type: 'scene',
      status: 'First draft',
      synopsis: 'A guide to the app you are reading it in, and a finished project made with it.',
    })}\n---\n\n${OPENING_BEFORE}\n`,
    '.shiro/snapshots/PRAC0101/pinned.json': json(['2026-11-03T09-14-00-000Z Longer opening.md']),
    '.shiro/alternatives/PRAC0101/01JC8Q0F2A3B4C5D6E7G8H9J0K.md': entry(
      fm({ name: 'Full', origin: 'typed', at: '2026-11-04T10:02:00.000Z', book: true }),
    ),
    '.shiro/alternatives/PRAC0101/01JC8Q0F2A3B4C5D6E7G8H9J1M.md': entry(
      fm({
        name: 'Short',
        note: 'For readers in a hurry: the same promise in a third of the words.',
        origin: 'copied',
        at: '2026-11-04T10:05:00.000Z',
        synopsis: 'The guide and its promise, in three short paragraphs.',
      }),
      OPENING_SHORT,
    ),
    '.shiro/comments.json': json([
      {
        id: 'c-practical-01',
        doc: 'PRAC0102',
        quote: 'Read it in any order.',
        text: 'I was glad to be told this early. I skipped straight to the chapter on revising and came back.',
        author: 'Margot Lane',
        source: 'writer',
        at: '2026-11-05T19:12:00.000Z',
        resolved: true,
        replies: [
          {
            author: 'Tom Okafor',
            text: 'Same. Maybe say which chapters to read first?',
            at: '2026-11-05T21:40:00.000Z',
          },
        ],
      },
      {
        id: 'c-practical-02',
        doc: 'PRAC0201',
        quote: 'Drag a card to move a section; the text moves with it.',
        text: 'This should come after what a card shows, not before. I wanted to know what I was looking at first.',
        author: 'Margot Lane',
        source: 'writer',
        at: '2026-11-05T19:30:00.000Z',
        resolved: true,
      },
      {
        id: 'c-practical-03',
        doc: 'PRAC0503',
        quote: 'A sign at the start narrows it down',
        text: 'This is the section I will come back to. Could the signs be a list?',
        author: 'Tom Okafor',
        source: 'writer',
        at: '2026-11-06T08:05:00.000Z',
        resolved: true,
      },
      {
        id: 'c-practical-04',
        doc: 'PRAC0504',
        quote: 'Write without stopping.',
        text: 'Tried a sprint while reading this. 312 words in 25 minutes, which is more than all of last week.',
        author: 'Tom Okafor',
        source: 'writer',
        at: '2026-11-06T08:50:00.000Z',
        resolved: true,
      },
      {
        id: 'c-practical-05',
        doc: 'PRAC0604',
        quote: 'Ctrl+Shift+H on Windows and Linux',
        text: 'Check this one on a Windows machine before the next edition, and keep it in step with You › Shortcuts.',
        author: 'Sam Ito',
        source: 'writer',
        at: '2026-11-09T11:20:00.000Z',
        task: {},
      },
    ]),
    '.shiro/stash.json': json([
      {
        id: 'stash-practical-01',
        text: 'A project on Shiro Cloud lives on Shiro’s servers, with a copy on each device you use, and goes on working without a connection. A project in the desktop app can also be a folder on your own disk, which you can back up however you like.',
        from: 'PRAC0101',
        title: 'What This Book Is',
        at: '2026-11-04T10:20:00.000Z',
      },
    ]),
    '.shiro/bookmarks.json': json([
      { kind: 'doc', id: 'PRAC0503' },
      { kind: 'doc', id: 'PRAC0501' },
      { kind: 'entry', id: 'PRACR024' },
    ]),
    '.shiro/collections.json': json([
      {
        id: 'read-these-first',
        name: 'Read these first',
        kind: 'manual',
        ids: ['PRAC0101', 'PRAC0102', 'PRAC0503'],
      },
      {
        id: 'keyboard-shortcuts',
        name: 'Keyboard shortcuts',
        kind: 'smart',
        filter: { keyword: ['Keyboard'] },
      },
    ]),
    '.shiro/views/minutes.json': json({
      v: 1,
      id: 'minutes',
      name: 'Minutes to try',
      type: 'bar',
      x: 'scenes',
      series: [{ name: 'Minutes', query: 'scenes show first minutes' }],
    }),
    '.shiro/editions.json': json({
      editions: [
        { id: 'ebook', kind: 'book', from: 'ebook', name: 'Ebook' },
        { id: 'paperback', kind: 'book', from: 'kdp-paperback', name: 'Paperback' },
      ],
    }),
    '.shiro/compile/ebook.json': json({ style: 'modern', notes: 'chapter', bibliography: true }),
    '.shiro/compile/paperback.json': json({
      style: 'modern',
      trim: '5x8',
      notes: 'footnotes',
      bibliography: true,
      index: true,
      indexEntries: true,
    }),
    '.shiro/dictionary.txt': 'Aubry\nBrande\nCommonMark\nHaddad\nKerhervé\nOkafor\n',

    'Inbox/2026-11-07 0815 A page of shortcuts.md': entry(
      fm({ id: 'PRACI001', at: '2026-11-07T08:15:00.000Z', source: 'desktop', kind: 'text' }),
      'A page of shortcuts as an appendix, for the next edition? One table, Mac and Windows side by side.',
    ),

    'Templates/How-to Section.md': entry(
      fm({
        template: 'scene',
        name: 'How-to section',
        description:
          'The shape of every section of this guide: the point, an example, something to try.',
      }),
      `> What should the reader know after this section, in one sentence?

> Where can they see it at work, in this book or in the novel?

**Try it:**

> One small thing the reader can do now, in a few minutes.`,
    ),

    'Notes/Reading List.md': entry(
      fm({ id: 'PRACN001', type: 'note', links: ['PRAC0504', 'PRAC0505', 'PRACR001'] }),
      `Books on the habit of writing, for a later edition.

- Trollope, *An Autobiography*: the diary and the watch. Chapters 7 and 15.
- Brande, *Becoming a Writer*: writing first thing in the morning.
- Hemingway's letter in *Esquire*, October 1935: stop while you know what comes next.`,
    ),
    'Notes/For the Next Edition.md': entry(
      fm({ id: 'PRACN002', type: 'note', links: ['PRAC0604', 'PRAC0503'] }),
      `- A page of shortcuts, Mac and Windows side by side (see the Inbox).
- Sam's task on find and replace.
- A section on co-writing a cloud project, once the guide grows.`,
    ),

    // Research: the works cited, the people and bodies named, a glossary, a claim, events.

    'Research/Sources/An Autobiography.md': entry(
      `
id: PRACR001
type: source
key: trollope1883
source_type: book
csl:
  type: book
  author: [{ family: Trollope, given: Anthony }]
  title: An Autobiography
  publisher: William Blackwood and Sons
  publisher-place: Edinburgh and London
  issued: { date-parts: [[1883]] }
  URL: https://www.gutenberg.org/ebooks/5978
verified: true
highlights:
  - text: "The average number has been about 40."
    locator: chap. 7
    usedIn: Goals and Sprints
    color: quote
    note: Pages a week, each of 250 words.
  - text: "to write with my watch before me, and to require from myself 250 words every quarter of an hour."
    locator: chap. 15
    usedIn: Goals and Sprints
    color: quote
`,
      'Published the year after his death. Chapter 7 describes the diary of pages; chapter 15 the watch and the three hours a day. Read in the Project Gutenberg text.',
    ),
    'Research/Sources/Becoming a Writer.md': entry(
      `
id: PRACR002
type: source
key: brande1934
source_type: book
csl:
  type: book
  author: [{ family: Brande, given: Dorothea }]
  title: Becoming a Writer
  publisher: Harcourt, Brace and Company
  publisher-place: New York
  issued: { date-parts: [[1934]] }
verified: true
`,
      'On writing first thing in the morning, before the day starts talking.',
    ),
    'Research/Sources/Monologue to the Maestro.md': entry(
      `
id: PRACR003
type: source
key: hemingway1935
source_type: article
csl:
  type: article-magazine
  author: [{ family: Hemingway, given: Ernest }]
  title: "Monologue to the Maestro: A High Seas Letter"
  container-title: Esquire
  issued: { date-parts: [[1935, 10]] }
verified: true
`,
      'The advice to stop for the day while you still know what happens next.',
    ),
    'Research/Sources/EPUB 3.3.md': entry(
      `
id: PRACR004
type: source
key: w3c2023
source_type: web
csl:
  type: webpage
  author: [{ family: Garrish, given: Matt }, { family: Cramer, given: Dave }, { family: Herman, given: Ivan }]
  title: EPUB 3.3
  container-title: W3C Recommendation
  publisher: World Wide Web Consortium
  issued: { date-parts: [[2023, 5, 25]] }
  URL: https://www.w3.org/TR/epub-33/
verified: true
`,
      'The standard behind ebook files. First a W3C Recommendation on 25 May 2023.',
    ),
    'Research/Sources/CommonMark Spec.md': entry(
      `
id: PRACR005
type: source
key: commonmark2024
source_type: web
csl:
  type: webpage
  author: [{ family: MacFarlane, given: John }]
  title: CommonMark Spec, version 0.31.2
  issued: { date-parts: [[2024, 1, 28]] }
  URL: https://spec.commonmark.org/0.31.2/
verified: true
`,
      'The plain text format a Shiro project is written in.',
    ),
    'Research/Sources/Recommended Formats Statement.md': entry(
      `
id: PRACR006
type: source
key: loc2025
source_type: web
csl:
  type: webpage
  author: [{ literal: Library of Congress }]
  title: Recommended Formats Statement 2025-2026
  issued: { date-parts: [[2025]] }
  URL: https://www.loc.gov/preservation/resources/rfs/
verified: true
`,
      'Under textual works in digital form, the preferred formats include EPUB 3 and PDF/A.',
    ),

    'Research/People/Anthony Trollope.md': entry(
      `
id: PRACR010
type: person
aliases: [Trollope]
role: Novelist, and a Post Office official for most of his writing life
index: Trollope, Anthony
`,
      'English novelist (1815 to 1882), author of the Barsetshire novels. He wrote before going to work, kept a diary of pages for each book, and told the world so in *An Autobiography*.',
    ),
    'Research/People/Dorothea Brande.md': entry(
      `
id: PRACR011
type: person
aliases: [Brande]
role: Writer, editor and teacher of writing
index: Brande, Dorothea
`,
      'American writer and editor (1893 to 1948), author of *Becoming a Writer*.',
    ),
    'Research/People/Ernest Hemingway.md': entry(
      `
id: PRACR012
type: person
aliases: [Hemingway]
role: Novelist and journalist
index: Hemingway, Ernest
`,
      'American novelist (1899 to 1961). His letter "Monologue to the Maestro" gives advice to a young writer.',
    ),
    'Research/Organisations/World Wide Web Consortium.md': entry(
      `
id: PRACR015
type: organisation
aliases: [W3C]
`,
      'The body that looks after the standards of the web, and since 2017 of EPUB too.',
    ),
    'Research/Organisations/Library of Congress.md': entry(
      `
id: PRACR016
type: organisation
`,
      'The national library of the United States. Its Recommended Formats Statement says which file formats it prefers to keep for the long run.',
    ),

    'Research/Ideas/Scene.md': entry(
      `
id: PRACR020
type: idea
aliases: [scenes, section, sections]
definition: The smallest part of a book with a file of its own. In non-fiction Shiro calls it a section.
`,
    ),
    'Research/Ideas/Synopsis.md': entry(
      `
id: PRACR021
type: idea
aliases: [description]
definition: A line or two on what a scene or section does. It shows on its card on the Board.
`,
    ),
    'Research/Ideas/Point of view.md': entry(
      `
id: PRACR022
type: idea
aliases: [POV]
definition: Whose eyes a scene is told through. Fiction only; the companion novel has four.
`,
    ),
    'Research/Ideas/Front matter.md': entry(
      `
id: PRACR023
type: idea
definition: Two things by one name. In a printed book, the pages before the text, from the title page to the contents. In a Markdown file, the details at the top between two lines of dashes, such as a section's status.
`,
    ),
    'Research/Ideas/Plain text.md': entry(
      `
id: PRACR024
type: idea
aliases: [Markdown]
definition: Text with no hidden formatting, readable in any editor. Shiro writes Markdown, plain text where a star or two marks italics and bold.
`,
    ),
    'Research/Ideas/EPUB.md': entry(
      `
id: PRACR025
type: idea
aliases: [ebook file]
definition: The open file format of ebooks, read by every ebook store and reader app. Its text reflows to fit the screen.
`,
    ),
    'Research/Ideas/Trim size.md': entry(
      `
id: PRACR026
type: idea
definition: The size of a printed page once cut, such as 5 by 8 inches. It sets how many words fit on a page.
`,
    ),
    'Research/Ideas/TK.md': entry(
      `
id: PRACR027
type: idea
definition: Editors' shorthand for "to come", typed where something is still missing. Shiro lists every TK left in the text.
`,
    ),
    'Research/Claims/Trollope wrote 250 words every quarter of an hour.md': entry(
      `
id: PRACR030
type: claim
statement: Trollope asked of himself 250 words every quarter of an hour, writing with his watch in front of him.
sources: [trollope1883]
verdict: verified
`,
      'In his own words, chapter 15 of *An Autobiography*. The same chapter says three hours a day was enough.',
    ),
    'Research/Events/An Autobiography is published.md': entry(
      `
id: PRACR040
type: event
date: 1883
consequences: Readers learn how Trollope worked, and some think less of him for it.
`,
    ),
    'Research/Events/EPUB 3.3 becomes a W3C Recommendation.md': entry(
      `
id: PRACR041
type: event
date: 2023-05-25
consequences: The ebook format becomes a web standard like any other.
`,
    ),

    'Research/style-sheet.md': entry(
      `
words:
  - { word: CommonMark, kind: capitals, note: One word, capital C and M. }
  - { word: ebook, kind: spelling, note: One word, no hyphen. }
  - { word: EPUB, kind: capitals }
  - { word: organise, kind: spelling, note: British spelling throughout. }
  - { word: Shiro, kind: fixed }
  - { word: Shiro Cloud, kind: fixed }
`,
      'Preferred spellings, capitals and names that must never change. The spellchecker reads this list.',
    ),

    'Research/Mind maps/What a Finished Book Needs.md': entry(
      `
id: PRACR050
type: mindmap
`,
      `# A finished book

- The text
  - Chapters and sections
  - Notes and [[TK]] dealt with
- Around the text
  - [[Front matter]]
    - Title page
    - Dedication and epigraph
    - Contents
  - Back matter
    - About the author
    - Bibliography and index
- The files
  - [[EPUB]] for ebooks
  - PDF for print, at a [[Trim size|trim size]]
  - [[Plain text]] to keep
- Readers`,
    ),
    'Research/Whiteboards/The Plan.md': entry(
      `
id: PRACR051
type: whiteboard
canvas: The Plan.canvas
`,
      'How the guide was planned: the chapters as groups, what each leans on, and the cover sketch.',
    ),
    'Research/Whiteboards/The Plan.canvas': `${JSON.stringify(
      {
        nodes: [
          {
            id: 'g-start',
            type: 'group',
            x: 0,
            y: 0,
            width: 560,
            height: 360,
            label: 'Getting started',
          },
          {
            id: 'n-promise',
            type: 'file',
            file: 'Manuscript/01 Start Here/01 What This Book Is.md',
            shiroId: 'PRAC0101',
            x: 30,
            y: 50,
            width: 240,
            height: 120,
          },
          {
            id: 'n-lenses',
            type: 'text',
            text: '**The lenses**\nBoard, Write, Research, Publish. Name them once, lean on them after.',
            x: 300,
            y: 50,
            width: 230,
            height: 120,
            color: '4',
          },
          {
            id: 'n-novel',
            type: 'text',
            text: 'Point to the novel for everything fiction has and a guide does not.',
            x: 30,
            y: 200,
            width: 500,
            height: 120,
          },
          {
            id: 'g-work',
            type: 'group',
            x: 640,
            y: 0,
            width: 560,
            height: 360,
            label: 'The work',
          },
          {
            id: 'n-planning',
            type: 'text',
            text: '**Planning**\nStructures, plotlines, fields, collections.',
            x: 670,
            y: 50,
            width: 230,
            height: 120,
            color: '5',
          },
          {
            id: 'n-notebook',
            type: 'text',
            text: '**The notebook**\nEntries, sources, whiteboards, the style sheet.',
            x: 940,
            y: 50,
            width: 230,
            height: 120,
            color: '5',
          },
          {
            id: 'n-daily',
            type: 'file',
            file: 'Manuscript/05 Every Day/04 Goals and Sprints.md',
            shiroId: 'PRAC0504',
            x: 670,
            y: 200,
            width: 240,
            height: 120,
          },
          {
            id: 'n-source',
            type: 'file',
            file: 'Research/Sources/An Autobiography.md',
            shiroId: 'PRACR001',
            x: 940,
            y: 200,
            width: 230,
            height: 120,
          },
          {
            id: 'g-finish',
            type: 'group',
            x: 1280,
            y: 0,
            width: 560,
            height: 520,
            label: 'Finishing',
          },
          {
            id: 'n-revise',
            type: 'text',
            text: '**Revising**\nComments, passes, markers, find and replace.',
            x: 1310,
            y: 50,
            width: 230,
            height: 120,
            color: '2',
          },
          {
            id: 'n-cover',
            type: 'file',
            file: 'assets/cover.svg',
            x: 1570,
            y: 50,
            width: 240,
            height: 384,
          },
          {
            id: 'n-publish',
            type: 'text',
            text: '**Publish**\nDetails, editions, readers. End on the reader, not the file.',
            x: 1310,
            y: 200,
            width: 230,
            height: 120,
            color: '2',
          },
        ],
        edges: [
          {
            id: 'e1',
            fromNode: 'n-promise',
            fromSide: 'right',
            toNode: 'n-lenses',
            toSide: 'left',
          },
          {
            id: 'e2',
            fromNode: 'n-lenses',
            fromSide: 'right',
            toNode: 'n-planning',
            toSide: 'left',
            label: 'leans on',
          },
          { id: 'e3', fromNode: 'n-source', fromSide: 'left', toNode: 'n-daily', toSide: 'right' },
          {
            id: 'e4',
            fromNode: 'n-notebook',
            fromSide: 'right',
            toNode: 'n-revise',
            toSide: 'left',
          },
          {
            id: 'e5',
            fromNode: 'n-revise',
            fromSide: 'bottom',
            toNode: 'n-publish',
            toSide: 'top',
          },
        ],
      },
      null,
      '\t',
    )}\n`,

    // A typographic cover, 1600 by 2560. SVG only: Publish takes JPEG or PNG covers, so it is the
    // sketch on the whiteboard, not the book's cover.
    'assets/cover.svg': `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="2560" viewBox="0 0 1600 2560">
  <rect width="1600" height="2560" fill="rgb(242,237,226)"/>
  <rect x="80" y="80" width="1440" height="2400" fill="none" stroke="rgb(52,58,64)" stroke-width="4"/>
  <g fill="none" stroke="rgb(52,58,64)" stroke-width="10" stroke-linecap="round" stroke-linejoin="round">
    <path d="M760 1380 C 760 1260, 860 1220, 900 1150 C 930 1100, 900 1060, 860 1070"/>
    <path d="M860 1070 L 780 1095"/>
    <path d="M760 1380 C 720 1470, 640 1520, 560 1530 C 700 1560, 820 1520, 880 1420 C 920 1350, 860 1300, 800 1330"/>
    <path d="M780 1520 L 770 1760 M 810 1515 L 830 1760"/>
  </g>
  <path d="M440 1800 C 620 1770, 980 1770, 1160 1800" fill="none" stroke="rgb(120,140,150)" stroke-width="6" stroke-linecap="round"/>
  <path d="M520 1850 C 680 1830, 920 1830, 1080 1850" fill="none" stroke="rgb(120,140,150)" stroke-width="4" stroke-linecap="round"/>
  <text x="800" y="560" text-anchor="middle" font-family="Georgia, 'Times New Roman', serif" font-size="230" letter-spacing="12" fill="rgb(52,58,64)">Shiro</text>
  <line x1="620" y1="660" x2="980" y2="660" stroke="rgb(176,74,52)" stroke-width="6"/>
  <text x="800" y="800" text-anchor="middle" font-family="Georgia, 'Times New Roman', serif" font-size="96" font-style="italic" fill="rgb(52,58,64)">A Practical Guide</text>
  <text x="800" y="2180" text-anchor="middle" font-family="Georgia, 'Times New Roman', serif" font-size="56" fill="rgb(90,96,102)">From the first note to the finished book</text>
  <text x="800" y="2340" text-anchor="middle" font-family="Georgia, 'Times New Roman', serif" font-size="64" letter-spacing="20" fill="rgb(52,58,64)">SHIRO</text>
</svg>
`,
  }
}
