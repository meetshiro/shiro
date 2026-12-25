// The non-fiction sample put on a new writer's shelf by the first run: a short field guide to
// Shiro and to how AI works, written to be worth reading, and laid out as a real non-fiction book
// (chapters, sections, Research with sources, ideas and citations) so it shows Shiro as it explains
// it. English only for now.

const json = (v: unknown) => `${JSON.stringify(v, null, 2)}\n`
const entry = (front: string, body = '') => `---\n${front.trim()}\n---\n\n${body.trim()}\n`

const section = (id: string, synopsis: string, body: string, status = 'Final') =>
  `---\nid: ${id}\ntype: scene\nstatus: ${status}\nsynopsis: ${JSON.stringify(synopsis)}\n---\n\n${body.trim()}\n`

export function guideVault(): Record<string, string> {
  return {
    '.shiro/project.json': json({
      id: '01JSAMPLEFIELDGUIDE000001',
      title: 'A Field Guide to Shiro',
      format: 'prose',
      fiction: false,
      genre: null,
      shape: 'book',
      extensions: ['people', 'timeline', 'sources', 'ideas'],
      language: 'en',
      spelling: 'en-GB',
      schema: 1,
      prefixes: true,
      citations: { style: 'chicago-author-date' },
      createdAt: '2026-11-01T09:00:00.000Z',
    }),

    // 1. Start here

    'Manuscript/01 Start Here/01 What This Book Is.md': section(
      'GUIDE0101',
      'A real book about the app, open in the app.',
      `This is a short book about Shiro, and about the artificial intelligence that some of Shiro can use. It is also a real book, open in Shiro, made of the same parts as yours: chapters, sections, notes, sources. Whatever you do to it, you cannot break anything. Change it, cut it, add to it, delete it. You can always open a fresh copy from the New menu.

Read it in any order. If you only have five minutes, read this chapter and the one called "What AI is, and isn't". If you never plan to use AI, skip chapters four and five: Shiro is a complete writing app without them, and you can switch every AI feature off in You, under Shiro AI.

Three ideas run through everything that follows.

**Your book is yours, wherever you write it.** In a browser, your book lives in Shiro Cloud: it is saved as you type, it opens on any device you sign in on, and a copy stays in the browser so you can keep writing without a connection. Whenever you like, Export on Home downloads it as plain text files you can open in any other app and read in twenty years. In the desktop app, a book can also be a folder of those same files on your own disk. Nothing is locked inside Shiro.

**Nothing happens behind your back.** Your text goes to Shiro Cloud to be kept and synced, and nowhere else, unless you ask an AI model something. When it does, Shiro says so.

**The writer decides.** Shiro can suggest, check, find and summarise. It never decides what goes into your book. Even in its most independent mode, every change can be undone.`,
    ),
    'Manuscript/01 Start Here/02 How to Read It.md': section(
      'GUIDE0102',
      'Try things here, where nothing can go wrong.',
      `Each section of this book is short, and most end with something to try. Try it here, in this book. That is what it is for.

Some things worth knowing before you start:

- The four words along the top of the window are the **lenses**: Board, Write, Research and Publish. Each one is a different way of looking at the same book. The next chapter walks through them.
- **⌘K** (Ctrl+K on Windows and Linux) opens one search for everything: sections, notes, commands and help. If you forget where something lives, start there.
- This book's **Research** holds the sources it cites and a small glossary of AI words, under Ideas. When a word like *token* or *context window* appears, its definition is one click away.

**Try it:** press ⌘K and type *board*.`,
    ),

    // 2. The four lenses

    'Manuscript/02 The Four Lenses/01 Board.md': section(
      'GUIDE0201',
      'The whole book at a glance, as cards.',
      `The Board shows your book as cards, one per scene or section, arranged by chapter. It is where you plan, and where you go when you have lost the shape of the thing.

Drag a card to move a scene; the text moves with it. Double-click a card to open it in Write. Each card can carry a short description, a status (To do, First draft, Final), labels and, in fiction, who is in the scene and where it happens.

The Board has other views for other questions. List shows every scene as a row, with its details in columns. Timeline lays scenes out in story time, which is useful when a book jumps around. Charts draws the whole book at once: who is in each scene, whose point of view it is, and who knows what.

None of this is required. Some writers plan every scene before they write a word; others never open the Board until the second draft. Shiro works either way.

**Try it:** switch to the Board and drag the card "How to Read It" above "What This Book Is". Then switch back to Write. The order has changed there too.`,
    ),
    'Manuscript/02 The Four Lenses/02 Write.md': section(
      'GUIDE0202',
      'Where the book is: one section at a time, or the whole thing.',
      `Write is where you spend most of your time. It shows your book as one long document, or one scene at a time; the choice sits at the top of the outline on the left.

The outline lists your chapters and scenes. Click to jump; drag to reorder. The drawer on the right holds what belongs to the scene you are in: its details, notes, comments and history.

Shiro saves as you type. There is no Save button, because there is nothing to forget. Each scene also keeps its earlier versions, so a bad afternoon can be undone.

Some things you will use often:

- **Find**, with ⌘F, searches the scene or the whole book and can replace across it.
- **Focus mode**, with ⌘⇧F, hides everything but the page. Nooks give it a place: a pond, a train at night, a room with rain on the window.
- **Writing sprints**, from the timer at the top right, give you a set time and count your words.
- **Comments** sit in the margin, for notes to yourself or to the people you share with.

**Try it:** select a sentence in this section and look at what appears.`,
    ),
    'Manuscript/02 The Four Lenses/03 Research and World.md': section(
      'GUIDE0203',
      'The notebook beside the book: people, places, sources, ideas.',
      `Every book has a notebook. In a novel it is called **World**: characters, places, groups, the rules of magic, the timeline of what happened before page one. In non-fiction, like this book, it is called **Research**: sources, claims to check, people, organisations and ideas.

Each entry is a page with fields on top and free notes below. Mention an entry's name in your text and Shiro links it: hover the name to see the entry, click to open it.

Research can do some things for you. Give it a source, and it keeps the citation in the style you choose, so the bibliography writes itself on export. Highlight a passage in a PDF and the quote is kept with its page number. Mark a sentence as a claim, and Shiro remembers to ask whether you have checked it.

World does the equivalent for fiction. It keeps track of who appears where, notices when a character's eyes change colour between chapters, and can draw the relationships between people as a map.

**Try it:** open Research, then Ideas, and read the entry for *Context window*. You will need it in chapter four.`,
    ),
    'Manuscript/02 The Four Lenses/04 Publish.md': section(
      'GUIDE0204',
      'From manuscript to EPUB, PDF and Word.',
      `Publish is where the book leaves Shiro.

It holds the things a finished book needs and a draft does not: the cover, the title page, the blurb, front and back matter, your pen name. It holds the book's goals too: how many words, by when, and how you are doing.

Export makes the files. An EPUB for ebook stores, a PDF for print or for readers, a Word file for an editor or an agent who wants one. Styles decide how they look, from the font to where chapters start. You can export one chapter or the whole book, and export again as often as you like; your manuscript is never changed by exporting it.

Publish is also where you send the book to readers. Beta rounds give a few chosen people a copy, collect their notes in the margin, and gather them into a list of things to fix.

**Try it:** open Publish and look at the preview. This book, with its five chapters, is ready to export as it is.`,
    ),

    // 3. Every day

    'Manuscript/03 Every Day/01 Nothing Gets Lost.md': section(
      'GUIDE0301',
      'Saving, history, snapshots and the trash.',
      `Writers lose work in three ways: the computer fails, they change something they wish they had not, or they delete something on purpose and regret it.

For the first, there is Shiro Cloud. A book you write in a browser is saved to Shiro's servers as you type, with copies, so a lost laptop or a spilled coffee costs you nothing: sign in somewhere else and the book is there. And Export on Home downloads any book as plain text files, for a copy of your own. In the desktop app, a book kept on your disk is a folder you can back up however you like, and Shiro can keep its own backups in a folder you choose.

For the second, there is **History**. Every scene remembers its earlier text: a day of it on a free account, three months on a Cloud plan. Open History in the drawer to see it on a timeline, compare any two points, and bring back a paragraph or the whole thing. Before you try something drastic, take a **snapshot**: a named point you can find again easily, like "before I killed the brother".

For the third, there is the **trash**. A deleted scene, chapter, note or entry waits in the book's trash, under Publish, for thirty days before it is gone. A cloud book deleted from Home waits the same thirty days in Recently deleted, at the foot of Home.

In practice, this means you can be bold. Cut the chapter. Rewrite the ending. The old one is still there.`,
    ),
    'Manuscript/03 Every Day/02 One Search.md': section(
      'GUIDE0302',
      'Everything is one ⌘K away.',
      `Shiro has a lot of features, and nobody remembers where all of them live. You do not need to.

⌘K opens one search box for everything. Type a few letters of a scene's title and it is there. Type a character's name and you get their entry and the scenes they appear in. Type what you want to do, like *export* or *focus* or *new chapter*, and the command is there with its shortcut, so next time you can skip the search. Type a question, and the help pages that answer it show up too.

A few characters narrow things down. Start with **>** to see only commands, **@** for World and Research entries, **#** for the text of your scenes, **!** for comments. Start with **?** to ask Shiro a question about your book, if you use AI.

**Try it:** press ⌘K, type *snapshot*, and see what you can do.`,
    ),

    // 4. What AI is, and isn't

    "Manuscript/04 What AI Is, and Isn't/01 What a Model Is.md": section(
      'GUIDE0401',
      'A machine that has read a great deal and guesses the next word.',
      `Most of what people now call AI, when they talk about writing, is a **large language model**: an LLM. It is worth understanding what one is, even roughly, because it explains both what these tools are good at and how they fail.

A language model is a program that has been shown an enormous amount of text: books, articles, websites, code, conversations. From that text it has learned one skill, which sounds almost too simple: given some words, predict the word that comes next.

That is all it does. It reads what you wrote, and what Shiro adds to explain the task, and it guesses the next word. Then it adds that word to the text and guesses the next one, and the next, until it decides it is done. Every reply you have ever seen from a chatbot was written this way, one small piece at a time.

What makes this surprising is how far the skill goes. To predict the next word in a mystery novel well, you need to have learned something about how mysteries work. To predict the next line of a legal letter, something about the law. Models trained on enough text, with enough computing power, turn out to have absorbed grammar, style, facts, and a fair imitation of reasoning [@brown2020]. The architecture that made this possible, called the transformer, was described in 2017 [@vaswani2017] and is still the basis of nearly every model you can use today.

After that first training, models are usually trained again to follow instructions and to be helpful, using examples written and rated by people [@ouyang2022]. This is why they answer questions instead of just continuing your sentence.

Two consequences matter for writers. First, a model has no memory of you. It knows only what is in front of it at the moment you ask. Second, it does not look things up unless it has been given a tool to do so. It produces what is likely, which is usually, but not always, what is true.`,
    ),
    "Manuscript/04 What AI Is, and Isn't/02 Tokens and Context.md": section(
      'GUIDE0402',
      'Why a model can read your chapter but not always your book.',
      `Models do not read words exactly. They read **tokens**: common words are one token, rarer words are split into pieces, and spaces and punctuation count too [@sennrich2016]. In English, a token is on average about three quarters of a word. A 90,000-word novel is roughly 120,000 tokens.

Every model has a **context window**: the most tokens it can take in at once, your text and its answer together. Small models running on a laptop may manage a few thousand tokens, a chapter or so. The largest hosted models today take in hundreds of thousands, which is more than most novels.

This explains a lot of behaviour that otherwise seems mysterious. If you ask a model with a small window about chapter one while you are writing chapter thirty, it simply cannot see chapter one. It is not being careless; the text is not there.

Shiro deals with this for you. When you ask about your book, it chooses what to send: the scene you are in, the World or Research entries it mentions, summaries of the rest. For questions about the whole book, it first finds the passages that matter, using a search that compares meaning rather than exact words, and sends those. This is also why Shiro asks you, the first time, whether it may read your book to build that search.

Tokens are also how hosted models are priced. Every request is counted in tokens sent and tokens received. Shiro shows what each request cost in Requests, in Settings, so there are no surprises.`,
    ),
    "Manuscript/04 What AI Is, and Isn't/03 Making Things Up.md": section(
      'GUIDE0403',
      'Fluent is not the same as true.',
      `A language model always produces something likely. It does not know the difference between likely and true, because it was never trained on that difference, only on what text tends to look like.

So models sometimes invent things: a quotation nobody said, a book that does not exist, a date off by a decade, a character in your novel who was never in your novel. Researchers call this **hallucination** [@ji2023]. The invented answer is usually fluent and confident, which is exactly what makes it dangerous.

There are good ways to work with this:

- **Give the model the facts.** A model answering from your own text, which Shiro sends with the question, is far more reliable than one answering from memory.
- **Ask it to point.** Shiro asks models to say which scene or source an answer comes from, and shows the link. Click it.
- **Check what matters.** For a novel, a wrong eye colour costs little. For a claim in a non-fiction book, check the source yourself. Research's claims exist for exactly this.
- **Use it for questions, not answers.** Models are very good at spotting what is unclear, inconsistent or missing. Asking "what would a reader not understand here?" plays to their strengths.

None of this makes AI useless. It makes it a tool that needs a writer, which is what it should be.`,
    ),
    "Manuscript/04 What AI Is, and Isn't/04 Choosing a Model.md": section(
      'GUIDE0404',
      'Hosted or on your computer, large or small.',
      `There is no single best model. There are trade-offs.

**Hosted models** run on the servers of companies like Anthropic, OpenAI or Google. They are the largest and most capable, with the biggest context windows. Your request is sent to them over the internet and the answer comes back. You can use them through a Shiro Cloud plan, which needs no setup, or with your own key from the provider, which you pay for directly.

**Local models** run on your own computer, in Shiro's desktop app. Your text never leaves it, they work offline, and they cost nothing per request. They are smaller, so they are slower on long tasks and weaker at subtle ones, and they need a reasonably recent machine. The desktop app can download one for you, or use one you already run.

Within each family, larger models are more capable and more expensive; smaller ones are faster and cheaper, and often good enough for simple jobs like naming a chapter or checking commas.

Settings › Models offers a few ready ways of working, such as Balanced or Private, that pick the models for you. Or choose Custom and give each kind of task its own: a large one for feedback on a chapter, a small one for quick jobs, a local one for anything you would rather keep at home.`,
    ),

    // 5. AI in Shiro

    'Manuscript/05 AI in Shiro/01 Ask Shiro.md': section(
      'GUIDE0501',
      'A conversation beside the page, and the three modes.',
      `Ask Shiro is the panel with the heron, at the side of the window or in the corner. It is a conversation about your book. Ask it what a scene is doing, where the middle sags, whether a character's motive is clear, what to call chapter nine. Select a passage first and the question is about that passage.

How far Shiro goes on its own is up to you, and you choose it from the pill under the conversation:

- **Manual**: Shiro proposes; you apply each change yourself. Nothing in your text moves until you say so.
- **Auto**: changes land at once, with Undo, and you see them happen in the page.
- **Max**: for long tasks, like checking a whole book for continuity, Shiro plans the work, shows you the plan, and then does it in steps, with checkpoints you can go back to.

Whatever the mode, Shiro writes your prose only if you ask it to. Many writers never do; they use it as a reader, a researcher and a second pair of eyes. Every request and its cost is kept in Requests, in Settings, so you can always see what was asked and what was sent.

**Try it:** select the last paragraph of this section and ask Shiro whether it is clear.`,
    ),
    'Manuscript/05 AI in Shiro/02 Your Text, Your Call.md': section(
      'GUIDE0502',
      'What is sent, where it goes, and how to switch it all off.',
      `When you ask a hosted model something, Shiro sends the request to that model's provider: the question, and the parts of your book it needs to answer. Nothing else, and nothing in the background.

Shiro's own team never sees your requests, your cloud books or your chats unless you turn on *Help improve Shiro* in your account, which is off by default; turning it off deletes the requests kept and closes your books to the team. An encrypted book is never opened. If you use your own key, the provider's own terms apply, so it is worth reading them.

You can draw the line wherever you like:

- **Turn AI off** entirely, with the Use AI switch in You, under Shiro AI. It is also in Privacy. No AI code runs and nothing is sent, in any book. Every AI button disappears.
- **Turn it off for one book**, from that book's settings in Publish, and keep it on for others.
- **Use only local models**, in the desktop app, so nothing ever leaves your computer.

Each book also keeps a record of which passages were written with AI help, so you always know, and can say, what is yours.`,
    ),
    'Manuscript/05 AI in Shiro/03 The Advanced Side.md': section(
      'GUIDE0503',
      'For later, if ever: the advanced side of Shiro.',
      `Shiro has a second layer for people who want to go further. You do not need any of it to write a book.

**Agents.** Shiro can let AI tools, like Claude or Gemini, work with your book directly, through an open standard called the Model Context Protocol. Anything you can do in Shiro, your agent can do too, with your permission for each kind of change.

**Plugins** add features: new kinds of World entry, new Board views, new exports. They run in a sandbox and ask for what they need.

**Actions and skills** let you save a request you make often, such as "check this chapter against my style sheet", and run it with one click or a shortcut.

**Model per task**, and in the desktop app **local models and model servers**, let you choose exactly which model does what.

All of it is in Settings, beside everything else, whenever you want it.`,
    ),

    // 6. Where next

    'Manuscript/06 Where Next/01 Your Own Book.md': section(
      'GUIDE0601',
      'Close this one and start yours.',
      `That is the tour. The rest you will find as you need it, through ⌘K, through the help pages, and through the occasional tip that appears when something new becomes useful.

When you are ready, go back to Home and choose New project. Start from a blank page, or from a template if you want a structure to lean on: a three-act novel, a romance, a memoir, a how-to book. Or open the other sample on your shelf, *The Margin*, a short novel about a writer, an assistant and a lighthouse, to see what a book in progress looks like on the Board and in World.

This book will stay on your shelf until you delete it. Delete it whenever you like. You can always open a fresh copy from the New menu.

Good luck with the book.`,
    ),

    'Notes/Ideas.md': `A section on co-writing and sharing a cloud book, once this guide grows.

Maybe a page of shortcuts as an appendix.
`,

    // Research: the sources cited, and a small glossary under Ideas.

    'Research/Sources/Attention Is All You Need.md': entry(
      `
id: GUIDER001
type: source
key: vaswani2017
source_type: paper
csl:
  type: paper-conference
  author: [{ family: Vaswani, given: Ashish }, { literal: et al. }]
  title: Attention Is All You Need
  container-title: Advances in Neural Information Processing Systems 30
  issued: { date-parts: [[2017]] }
verified: true
`,
      'The paper that introduced the transformer architecture used by nearly every current language model.',
    ),
    'Research/Sources/Language Models are Few-Shot Learners.md': entry(
      `
id: GUIDER002
type: source
key: brown2020
source_type: paper
csl:
  type: paper-conference
  author: [{ family: Brown, given: Tom B. }, { literal: et al. }]
  title: Language Models are Few-Shot Learners
  container-title: Advances in Neural Information Processing Systems 33
  issued: { date-parts: [[2020]] }
verified: true
`,
      'GPT-3. Showed how much a large enough model can do from a few examples in the prompt.',
    ),
    'Research/Sources/Training language models to follow instructions.md': entry(
      `
id: GUIDER003
type: source
key: ouyang2022
source_type: paper
csl:
  type: paper-conference
  author: [{ family: Ouyang, given: Long }, { literal: et al. }]
  title: Training language models to follow instructions with human feedback
  container-title: Advances in Neural Information Processing Systems 35
  issued: { date-parts: [[2022]] }
verified: true
`,
      'Why chat models answer questions instead of continuing your sentence.',
    ),
    'Research/Sources/Subword Units.md': entry(
      `
id: GUIDER004
type: source
key: sennrich2016
source_type: paper
csl:
  type: paper-conference
  author: [{ family: Sennrich, given: Rico }, { family: Haddow, given: Barry }, { family: Birch, given: Alexandra }]
  title: Neural Machine Translation of Rare Words with Subword Units
  container-title: Proceedings of the 54th Annual Meeting of the Association for Computational Linguistics
  issued: { date-parts: [[2016]] }
verified: true
`,
      'Where splitting rare words into pieces, the idea behind tokens, comes from.',
    ),
    'Research/Sources/Survey of Hallucination.md': entry(
      `
id: GUIDER005
type: source
key: ji2023
source_type: article
csl:
  type: article-journal
  author: [{ family: Ji, given: Ziwei }, { literal: et al. }]
  title: Survey of Hallucination in Natural Language Generation
  container-title: ACM Computing Surveys
  volume: 55
  issue: 12
  issued: { date-parts: [[2023]] }
verified: true
`,
    ),
    'Research/Claims/A token is about three quarters of a word.md': entry(
      `
id: GUIDER010
type: claim
statement: In English, a token is on average about three quarters of a word.
sources: [sennrich2016]
verdict: verified
`,
      'A rule of thumb that varies by model and by language. French text uses more tokens per word.',
    ),
    'Research/Ideas/Language model.md': entry(
      `
id: GUIDER020
type: idea
aliases: [LLM, large language model]
definition: A program trained on a great deal of text to predict the next token, used to write, answer and summarise.
`,
    ),
    'Research/Ideas/Token.md': entry(
      `
id: GUIDER021
type: idea
aliases: [tokens]
definition: The unit a model reads and writes in. A common word is one token; rarer words are split into pieces.
`,
    ),
    'Research/Ideas/Context window.md': entry(
      `
id: GUIDER022
type: idea
definition: The most tokens a model can take in at once, the question and the answer together. What is outside it, the model cannot see.
`,
    ),
    'Research/Ideas/Hallucination.md': entry(
      `
id: GUIDER023
type: idea
definition: A fluent, confident answer that is not true, such as an invented quotation or source.
`,
    ),
    'Research/Ideas/Local model.md': entry(
      `
id: GUIDER024
type: idea
definition: A language model that runs on your own computer. Private and free per request, smaller and slower than hosted models.
`,
    ),
    'Research/Ideas/Agent.md': entry(
      `
id: GUIDER025
type: idea
aliases: [agents, MCP]
definition: An AI tool that can take actions, not just answer, such as editing a book through Shiro's tools with your permission.
`,
    ),
    'Research/Events/The transformer is published.md': entry(
      `
id: GUIDER030
type: event
date: 2017
consequences: The architecture behind nearly every language model in use today.
`,
    ),
  }
}
