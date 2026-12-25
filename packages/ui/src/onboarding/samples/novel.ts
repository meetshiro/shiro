// The fiction sample put on a new writer's shelf by the first run: "The Margin", a short novel
// about a novelist and the assistant in her writing app. English only for now.

const json = (v: unknown) => `${JSON.stringify(v, null, 2)}\n`
const entry = (front: string, body = '') => `---\n${front.trim()}\n---\n\n${body.trim()}\n`

// Front matter per scene, for the Board: label, point of view and cast, place and story time.
const META: Record<string, string> = {
  MARGIN0101:
    'label: Main plot\npov: "[[Ines Calder]]"\nmentioned: ["[[Theo Marsh]]"]\nlocation: "[[The flat]]"\nstory_time: Monday, 5 a.m.\n',
  MARGIN0102:
    'label: Main plot\npov: "[[Ines Calder]]"\ncast: ["[[Wren]]"]\nlocation: "[[The flat]]"\nstory_time: Monday, 6 a.m.\n',
  MARGIN0103:
    'label: Subplot\npov: "[[Ines Calder]]"\ncast: ["[[Mrs Aubel]]"]\nlocation: "[[The laundrette]]"\nstory_time: Monday, noon\n',
  MARGIN0201:
    'label: Main plot\npov: "[[Ines Calder]]"\ncast: ["[[Wren]]"]\nmentioned: ["[[Marguerite]]"]\nlocation: "[[The flat]]"\nstory_time: The first week\n',
  MARGIN0202:
    'label: Subplot\npov: "[[Ines Calder]]"\ncast: ["[[Theo Marsh]]"]\nlocation: "[[The ferry pier]]"\nstory_time: Saturday\n',
  MARGIN0203:
    'label: Backstory\npov: "[[Ines Calder]]"\ncast: ["[[Wren]]"]\nmentioned: ["[[Paul Calder]]"]\nlocation: "[[The flat]]"\nstory_time: Saturday night\n',
  MARGIN0301:
    'label: Main plot\npov: "[[Ines Calder]]"\nlocation: "[[The flat]]"\nstory_time: Tuesday, the storm\n',
  MARGIN0302:
    'label: Main plot\npov: "[[Ines Calder]]"\nmentioned: ["[[Marguerite]]", "[[Paul Calder]]"]\nlocation: "[[The flat]]"\nstory_time: Tuesday night\n',
  MARGIN0303:
    'label: Main plot\npov: "[[Ines Calder]]"\ncast: ["[[Wren]]", "[[Mrs Aubel]]"]\nlocation: "[[The laundrette]]"\nstory_time: Wednesday morning\n',
}

const scene = (id: string, synopsis: string, body: string) =>
  `---\nid: ${id}\ntype: scene\nstatus: First draft\nsynopsis: ${JSON.stringify(synopsis)}\n${META[id] ?? ''}---\n\n${body.trim()}\n`

export function novelVault(): Record<string, string> {
  return {
    '.shiro/project.json': json({
      id: '01JSAMPLETHEMARGIN0000001',
      title: 'The Margin',
      format: 'prose',
      fiction: true,
      genre: null,
      shape: 'book',
      extensions: ['people', 'places', 'timeline', 'lore'],
      language: 'en',
      spelling: 'en-GB',
      schema: 1,
      prefixes: true,
      cast: [
        { entry: 'Ines Calder', role: 'lead' },
        { entry: 'Wren', role: 'lead' },
        { entry: 'Theo Marsh', role: 'supporting' },
        { entry: 'Mrs Aubel', role: 'supporting' },
        { entry: 'Paul Calder', role: 'mentioned' },
      ],
      goals: { target: 30000 },
      createdAt: '2026-11-01T09:00:00.000Z',
    }),

    'Manuscript/01 Eleven Months/01 The Blank Third.md': scene(
      'MARGIN0101',
      'Five in the morning, eleven months late, and the third book is still a title.',
      `At five in the morning the town of Port Sorrel belonged to the gulls and the ferry, and Ines Calder belonged to the blank page.

It was not quite blank. At the top it said *Book Three*, in the font she had chosen two years ago when choosing fonts had felt like work. Under it, a chapter heading. Under that, the cursor, blinking with the patience of something that had never been eleven months late.

Her phone lit up on the desk. A voice note from Theo, her editor, and under it the line the phone wrote for her so she would not have to listen: *He asks how it is going. He sounds worried, kindly.*

She turned the phone face down. Kindly was worse.

Outside, the ferry came in without a captain, as it had every morning since the spring. The first week, the whole town had gone down to the pier to watch it dock itself. Now nobody looked up. That was the thing about the future, Ines thought. It arrived, and by Thursday it was the weather.

She had written two novels without help. The first in a rented room in Lyon, the second in this flat above the laundrette, with the dryers turning underneath her like a sea that never got anywhere. Both had been about women who said less than they meant. Reviewers had called this restraint. Ines had called it the only way she knew how to write.

The third book was about a woman named Marguerite who ran a lighthouse that no longer needed anyone to run it. That was all Ines had. A woman, a light that turned on its own, and a feeling that something had to be said before the end.

She looked at the cursor for a long time.

Then she did the thing she had promised herself, eleven months ago, that she would not do. She opened the small panel at the side of the page, the one with the heron on it, and typed:

*Write the opening of chapter one.*`,
    ),

    'Manuscript/01 Eleven Months/02 Wren.md': scene(
      'MARGIN0102',
      'Ines asks the assistant to write her opening. It asks her three questions instead.',
      `The assistant did not write the opening of chapter one.

It said, in the small grey type it used for everything: *You asked me, when you set me up, never to write your prose. Would you like to change that?*

Ines stared at it. She did not remember setting anything up. She remembered a winter evening, a glass of wine, a list of switches she had flicked in a mood. She must have flicked that one hard.

*Yes,* she typed. *Change it.*

*I can. Before I do, may I ask you three things about Marguerite? You can ignore them.*

She almost closed the panel. Instead she watched the questions arrive in the margin, one under the other, each next to a line of her own notes:

*What does she do at night, now that the light runs itself?*

*Who was the last person she spoke to, and what did she leave out?*

*What does she want that she won't say?*

Ines sat back. The dryers downstairs changed their note, the way they did when a cycle ended. Somewhere a door opened onto the street and closed again.

The third question was not a new question. She had heard it before, in a kitchen, in a voice that smelled of ink and cigarettes. It was a question her father used to ask about every book she brought home from the library. *What does she want, this one, that she won't say?* As if every heroine were a person he was trying to get to know at a party.

She had not thought of that in years.

She did not answer the assistant. She did not change the setting either. She wrote, in the empty chapter, one line:

*At night, Marguerite climbed the stairs anyway.*

It was not good. It was something. She named the assistant Wren that morning, because it was small and brown and seemed to live in the margins, and because naming it made it easier to be angry with.`,
    ),

    'Manuscript/01 Eleven Months/03 The Laundrette.md': scene(
      'MARGIN0103',
      'Mrs Aubel approves of a machine that refuses to write.',
      `At noon Ines took her washing down, because it was that or the page.

The laundrette was called Aubel & Fille, though the daughter had moved to Montreal in 2009 and Mrs Aubel ran it alone, with nine machines that spoke three languages and a radio that spoke one. The new dryers told you when your cycle was done and asked whether you would like your towels folded by the folding arm, which cost a euro extra and was, Mrs Aubel said, a scandal.

"You look like a woman who has been arguing," Mrs Aubel said.

"With a program."

"Ah." Mrs Aubel nodded as if this were common, which by now it was. "My nephew argues with his car. The car always wins."

Ines fed coins into the machine. It thanked her in French. "I asked it to write the beginning of my book. It wouldn't."

"Good." Mrs Aubel did not look up from the receipts she was sorting. "Nor would I."

"You're not a program."

"No. But I would not write your book either. It is your book." She licked her thumb, turned a page. "If somebody else writes it, then you have only read it. My husband read every book in this town and never once knew what he thought."

The dryer began to turn. Ines watched her own shirts go round and round behind the glass, rising and falling, never landing.

"It asked me questions instead," she said.

Mrs Aubel looked up at last. She had the expression of a woman who had been waiting fifty years for a machine to do something sensible.

"Then answer them," she said. "Questions are cheaper than help."`,
    ),

    'Manuscript/02 Questions in the Margin/01 Night Questions.md': scene(
      'MARGIN0201',
      'A week of answering the margin, first in anger, then in earnest.',
      `She answered the first question at two in the morning, out of spite.

*What does she do at night, now that the light runs itself?* She climbs the stairs, Ines typed. She cleans the lens that does not need cleaning. She listens to the motor. She is not needed and she goes anyway, because if she stopped going she would have to admit something.

*Admit what?* said the margin.

Ines closed the laptop.

The next night she opened it again. The question was still there, patient as a cat at a door. *Admit what?*

That nobody comes, she wrote. That nobody has come for years. That the last boat that needed her light went down in 1998 and she has been climbing the stairs ever since as if she could be in time.

She looked at what she had written. It was not an answer to a question. It was a page.

That was how the week went. Wren never wrote a sentence of the book. It asked, and asked again when she dodged, and pointed, once, to a line in chapter one that said Marguerite was sixty and a line in chapter two that said she was fifty-four. *Which is true?* it asked, and Ines, who had been about to defend both, fixed it.

Sometimes the questions were small. *What colour is the door?* Sometimes they were not. *Who did she lose in 1998?* Sometimes Wren said nothing at all for hours, and the margin was just a margin, and she found she missed the grey type.

On Thursday she wrote four thousand words. On Friday, none. On Friday night she typed *I hate this*, and Wren answered: *That's not in the book. Do you want it to be?*

She laughed out loud in the empty flat. Downstairs, a dryer answered in Portuguese.

By Saturday there were thirty pages. They were not the book she had planned, the cool, restrained book the reviewers expected. They were angrier than that, and warmer, and Marguerite had begun to talk to the motor of the light as if it were a man she had once almost married.`,
    ),

    'Manuscript/02 Questions in the Margin/02 Theo.md': scene(
      'MARGIN0202',
      'Her editor comes on the ferry and asks who wrote the pages.',
      `Theo came on the Saturday ferry, the one with no captain, holding the rail with both hands the whole way.

"I don't trust it," he said on the pier, by way of hello.

"It's been docking itself for six months."

"I don't trust things that have been doing something for six months. That's exactly when they get bored." He kissed her on both cheeks and held her at arm's length, the way he had since her first book, as if checking her for damage. "You look terrible. Are you writing?"

She gave him the thirty pages, printed, because Theo read on paper or not at all.

He read them in the café at the end of the pier, with a coffee going cold beside him, and Ines watched the ferry reverse itself out of the harbour and pretended not to watch Theo. He read slowly. He always had. Twice he went back a page. Once he made a sound that might have been a laugh.

When he was done he squared the pages on the table and looked at her for a long moment.

"Who wrote this?" he said.

Something cold went through her. She thought of the margin, the grey type, the questions in the night. She thought of all the articles about books that nobody had really written. "I did," she said, too fast. "Every word. It doesn't write. It only asks. I can show you the..."

"Ines." Theo put his hand flat on the pages. "I didn't mean that. I meant: who *wrote* this? Because it isn't the woman who wrote the last two. That woman would never have let Marguerite shout at a motor." He smiled, finally. "It sounds like you. It sounds like you at the kitchen table, not you at a reading. I've been waiting ten years for her."

The ferry sounded its horn out on the water, for nobody.

"Keep going," Theo said. "And for God's sake, don't let the machine near it."

"It won't go near it," Ines said. "That's the strange part. It doesn't want to."`,
    ),

    'Manuscript/02 Questions in the Margin/03 The Notes File.md': scene(
      'MARGIN0203',
      'Ines looks at what the assistant reads, and finds her father’s question in her own hand.',
      `That night she did something she had never done in eleven months of owning the app. She asked Wren what it could see.

It answered plainly. It could see the book: the chapters, the scenes, the notes on each one. It could see the people she had made in the World of the book, Marguerite and the lighthouse and the motor. It could see a file called *Notes*, which she had brought over from her old laptop with everything else. It could not see her email, or her phone, or anything she had not put in the book. It did not remember yesterday unless yesterday was written down somewhere in these pages.

*Then where do the questions come from?* she typed.

*From your notes,* Wren said. *You asked me to help you keep your own rules. I read them before I ask.*

She opened the file called *Notes*.

She had not opened it in years. It was the kind of file everyone has: half a novel in fragments, shopping lists, a phone number with no name. At the top, under a heading she had typed when she was twenty-four, was a list called *Rules for writing a book*.

*1. Never let anyone write it for you.*

*2. Ask what she does when nobody is watching.*

*3. Ask who she spoke to last and what she left out.*

*4. Ask what she wants that she won't say. (Papa's question.)*

Ines sat very still.

The margin voice had not been a stranger. It had not been a machine with ideas about her book. It had been a girl in a rented room in Lyon, writing down her father's question so she would never forget it, and then forgetting it anyway.

The machine had only kept the list. It had read the rules of a woman she used to be and held her to them, gently, at two in the morning, every night for a week.

*Thank you,* she typed, and felt foolish, and did not delete it.

*You're welcome,* said Wren. *Rule four is still open.*`,
    ),

    'Manuscript/03 The Last Chapter/01 Power Cut.md': scene(
      'MARGIN0301',
      'A storm takes the power. She writes by hand.',
      `The storm came in on the Tuesday, off the Atlantic, the kind the town had a name for.

At six in the evening the power went. The dryers downstairs stopped mid-turn, and the silence was so complete that Ines heard the rain properly for the first time in years. The laptop held on for an hour and then went dark with a small polite sound, as if it were apologising.

She found a pencil in the kitchen drawer, with the takeaway menus. She found a school exercise book her niece had left at Christmas, with three pages of horses in it. She lit the candles she kept for exactly this, and sat at the table where she had once eaten, before the table became a desk.

There was no margin now. No grey type, no questions. Just the paper and the pencil and the sound of the sea trying to come up the street.

She was afraid, for a minute, that she could not do it alone any more. That a week of being asked had made her a person who could only answer.

Then she remembered that the questions had been hers. All of them. She had only needed someone to read them back.

She turned past the horses and wrote, at the top of a clean page: *Chapter Twelve.* Under it, without stopping to think, the first line.

*On the last night the light needed her, Marguerite did not climb the stairs.*`,
    ),

    "Manuscript/03 The Last Chapter/02 What She Won't Say.md": scene(
      'MARGIN0302',
      'The scene she had avoided for eleven months: Marguerite says it.',
      `She wrote until the candles were stubs.

In the book, the storm was the same storm. The motor of the light failed at midnight, the first time in eleven years, and the beam stopped turning. Out on the water there was a boat, small and late and coming in blind.

Marguerite stood at the foot of the stairs with the lamp in her hand.

For eleven years she had climbed those stairs every night for no one. Now, on the one night someone needed her, she found she could not move. Because if she climbed, and lit the old lamp, and the boat came in safe, then it would be true that she could have done it before. In 1998. For him.

Ines stopped writing. Her hand hurt. The rain had eased to something steady and ordinary.

*What does she want that she won't say?*

She had always known the answer. She had known it in Lyon, and on the ferry with Theo, and in the margin at two in the morning. She had written two whole novels around it, carefully, so as not to touch it, the way you walk around a hole in a floor you know very well.

Marguerite wanted to be forgiven. Not by anyone in particular. By the sea, by the motor, by the man in 1998 who had not come home. She wanted someone to tell her it had not been her fault, and she would never ask, because asking would mean saying out loud that she thought it was.

Ines wrote it. All of it. Marguerite climbing the stairs at last, slowly, her knees bad, the lamp shaking. Marguerite saying it to the dark glass, out loud, the whole sentence, the one Ines had never let any of her women say.

And the boat coming in.

When she looked up, the window was grey. The power was back; the fridge had started humming without her noticing. Downstairs, nine machines were waking up and greeting one another in three languages.

She had filled the exercise book to the last page, horses and all.`,
    ),

    'Manuscript/03 The Last Chapter/03 Commas.md': scene(
      'MARGIN0303',
      'She types the chapter in and asks for exactly one thing.',
      `It took her the morning to type it in. She did it in the laundrette, at the little table by the window, because the flat felt too full of the night.

Mrs Aubel brought her a coffee without being asked and read the screen over her shoulder without asking either.

"That is a sad chapter," she said.

"It ends well. The boat comes in."

"That is why it is sad." Mrs Aubel went back to her receipts.

When the last line was in, Ines opened the panel with the heron. The margin was empty. Wren had said nothing all morning, as if it knew.

She thought about what to ask. She could ask it what it thought. She could ask whether the chapter was any good, whether Marguerite's sentence landed, whether the reviewers would call it restraint or the opposite. She found she did not want to know what anyone thought yet. Not even Theo. Especially not the margin.

*Check the commas,* she typed. *Nothing else.*

Wren found four. Three were real: a comma splice, a missing one before a name, one that broke a sentence where it shouldn't. Ines fixed them.

The fourth was in Marguerite's sentence, the one she says to the glass. Wren pointed out, quietly, that the comma in the middle was not strictly needed.

Ines looked at it for a long time. It was the place where Marguerite stopped to breathe.

She left it in.

*Keeping that one,* she typed.

*Of course,* said Wren. *It's your book.*

Outside, the ferry came into the harbour without a captain, and a few people on the pier looked up from their phones to watch it, as if it were new again. The dryers turned. Mrs Aubel turned a page. Ines saved the file, and sat with her coffee, and for the first time in eleven months did not need to know what came next.`,
    ),

    'Notes/Ideas.md': `Theo should get one scene where he is wrong about something and knows it.

Does Wren ever refuse anything else? Maybe not. Its whole job is to hold her to her own rules.

Could the book within the book (Marguerite's) be the second sample someday?
`,

    'World/Characters/Ines Calder.md': entry(
      `
id: MARGINW001
type: character
aliases: [Ines]
role: Novelist, eleven months late on her third book
age: 38
appearance: Short dark hair she cuts herself, ink on the side of her right hand.
voice: Dry, quick, says less than she means.
wants: To finish the book without anyone else writing it.
relations:
  - { to: "[[Paul Calder]]", kind: father }
  - { to: "[[Theo Marsh]]", kind: editor }
  - { to: "[[Wren]]", kind: assistant }
threads: [What Marguerite won't say]
`,
      'Lives above the laundrette in Port Sorrel. Two novels, both praised for their restraint, which she has started to hate.',
    ),
    'World/Characters/Wren.md': entry(
      `
id: MARGINW002
type: character
role: The assistant in Ines's writing app
voice: Small grey type. Asks rather than tells. Never writes her prose.
wants: Nothing of its own. It keeps the rules Ines once wrote down.
relations:
  - { to: "[[Ines Calder]]", kind: writer }
`,
      'Not a person and never pretends to be. It only knows what is in the book and the notes: it has no memory beyond them. Ines named it because it was small and brown and lived in the margins.',
    ),
    'World/Characters/Theo Marsh.md': entry(
      `
id: MARGINW003
type: character
aliases: [Theo]
role: Ines's editor
age: 61
voice: Warm, blunt, reads on paper or not at all.
relations:
  - { to: "[[Ines Calder]]", kind: author }
`,
      'Does not trust anything that has worked for six months.',
    ),
    'World/Characters/Mrs Aubel.md': entry(
      `
id: MARGINW004
type: character
role: Runs the laundrette under Ines's flat
age: 74
voice: Short verdicts. Thinks the folding arm is a scandal.
`,
      'Her daughter moved to Montreal in 2009. The sign still says Aubel & Fille.',
    ),
    'World/Characters/Paul Calder.md': entry(
      `
id: MARGINW005
type: character
role: Ines's late father, a typesetter
`,
      'Asked of every heroine: "What does she want, this one, that she won’t say?"',
    ),
    'World/Characters/Marguerite.md': entry(
      `
id: MARGINW006
type: character
role: Heroine of Ines's novel, keeper of a lighthouse that no longer needs her
age: 60
wants: To be forgiven for 1998.
`,
      'A character inside the book Ines is writing.',
    ),
    'World/Places/Port Sorrel.md': entry(
      `
id: MARGINW010
type: place
place_kind: Seaside town
description: A small Atlantic town with one pier, one café and a ferry that docks itself.
senses: Gulls, wet stone, the hum of the dryers.
`,
    ),
    'World/Places/The flat.md': entry(
      `
id: MARGINW011
type: place
place_kind: Flat
parent: "[[Port Sorrel]]"
description: Above the laundrette. The kitchen table became a desk two books ago.
`,
    ),
    'World/Places/The laundrette.md': entry(
      `
id: MARGINW012
type: place
aliases: [Aubel & Fille]
place_kind: Laundrette
parent: "[[Port Sorrel]]"
description: Nine machines that speak three languages and a radio that speaks one.
`,
    ),
    'World/Places/The ferry pier.md': entry(
      `
id: MARGINW013
type: place
place_kind: Pier
parent: "[[Port Sorrel]]"
description: Where the ferry with no captain comes in every morning.
`,
    ),
    'World/Lore/Rules for writing a book.md': entry(
      `
id: MARGINW020
type: lore
rule: Never let anyone write it for you. Ask what she does when nobody is watching. Ask who she spoke to last and what she left out. Ask what she wants that she won't say.
limits: Written by Ines at twenty-four, in Lyon. Forgotten by her. Kept by Wren.
`,
    ),
    'World/Events/The boat in 1998.md': entry(
      `
id: MARGINW030
type: event
date: 1998
participants: ["[[Marguerite]]"]
consequences: The man Marguerite loved does not come home. She climbs the stairs every night after.
`,
    ),
  }
}
