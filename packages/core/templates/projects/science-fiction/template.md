---
template: book
name: 'Science fiction'
description: 'One what-if and its consequences, a technology with its limits, and the society it shapes.'
genre: science-fiction
start: beats
subtemplates:
  chapters: [part-opener]
  scenes: [the-everyday-future, first-contact, the-cost-of-technology, the-discovery, the-battle]
  entries: [technology, faction]
  notes: [what-if]
defaults:
  scene: null
  entry:
    faction: faction
    technology: technology
steps:
  - id: what-if
    title: 'The what-if'
    description: 'The one change this world is built on.'
    tip: 'Change one thing and follow it all the way. Readers forgive an impossible premise; they do not forgive a consequence the book forgot.'
  - id: technology
    title: 'The technology and its cost'
    description: 'What makes the what-if possible, what it cannot do, and who pays for it.'
    tip: 'Treat the technology as a character with rules. Show it working in an ordinary moment before it works in an extraordinary one, and let its cost fall on someone the reader meets.'
  - id: world
    title: 'The world it changes'
    description: 'Who runs this world, who profits from the change, and who is left out.'
    tip: 'A technology changes who holds power before it changes anything else. Ask who would fight to keep it, and who would risk everything to stop it.'
  - id: lead
    title: 'The lead'
    description: 'Who lives inside the change, and why it is theirs to face.'
    tip: 'Put the lead close to the technology: someone who builds it, sells it, polices it or is paid for by it. A lead who only watches becomes a tour guide.'
  - id: shape
    title: 'Points of view and length'
    tip: 'The book comes in two parts, before and after the midpoint, where the lead stops reacting to the world and starts acting on it.'
ask:
  - id: what-if
    step: what-if
    type: text
    question: 'What is different about this world, in a line'
    why: 'It goes on the What if note: the change every chapter has to follow through.'
    placeholder: 'Memories can be copied and sold, and the poor sell theirs to eat.'
    into: note.what-if
  - id: technology
    step: technology
    type: name
    question: 'The technology'
    called: 'the technology'
    placeholder: 'The Lethe tap'
    into: cast.technology
  - id: does
    step: technology
    type: text
    question: 'What it does'
    why: 'It goes on the technology’s entry, beside its limits and its cost: the rules the book keeps.'
    placeholder: 'A needle behind the ear copies a memory, and wipes the original.'
    into: cast.technology.rule
  - id: costs
    step: technology
    type: text
    question: 'Who pays for it'
    placeholder: 'The sellers: each sale leaves a gap they cannot name.'
    into: cast.technology.costs
  - id: society
    step: world
    type: name
    question: 'Who holds power'
    called: 'those in power'
    placeholder: 'The Exchange'
    into: cast.society
  - id: keeps
    step: world
    type: text
    question: 'What they want to keep'
    placeholder: 'A city that has forgotten every riot by morning.'
    into: cast.society.purpose
  - id: contact
    step: world
    question: 'Someone, or something, not human?'
    why: 'A first contact is a promise: the reader will wait for the meeting. It adds the card where it falls.'
    choices:
      - { id: none, label: 'No', description: 'The story is ours alone.' }
      - id: alien
        label: 'An alien'
        description: 'A mind from elsewhere, with its own reasons.'
        beats:
          - {
              id: first-contact,
              name: 'First contact',
              at: 30,
              lane: plot,
              pov: cast.lead,
              template: first-contact,
              answers: { other: alien },
              promise: true,
              text: '{{cast.lead}} meets the alien, and neither side understands what it has found.',
              expect: 'A meeting that changes what being human means in this book.',
              trap: 'An alien that is a human in a costume. Give it wants the reader cannot guess.',
            }
      - id: machine
        label: 'A machine mind'
        description: 'Something people built, that no longer does only what it was built for.'
        beats:
          - {
              id: first-contact,
              name: 'First contact',
              at: 30,
              lane: plot,
              pov: cast.lead,
              template: first-contact,
              answers: { other: machine },
              promise: true,
              text: '{{cast.lead}} meets the machine as someone, not something, for the first time.',
              expect: 'A meeting that changes what being human means in this book.',
              trap: 'A machine that is a human with a metal voice. Give it wants the reader cannot guess.',
            }
  - id: lead
    step: lead
    type: name
    question: 'The lead'
    called: 'the lead'
    placeholder: 'Ines Varga'
    into: cast.lead
  - id: wants
    step: lead
    type: text
    question: 'What they want at the start'
    placeholder: 'To buy back the one memory of her mother she sold at sixteen.'
    into: cast.lead.wants
  - id: antagonist
    step: lead
    type: name
    question: 'Who stands against them'
    called: 'the antagonist'
    placeholder: 'Director Osei'
    into: cast.antagonist
  - id: believes
    step: lead
    type: text
    question: 'Why they are sure they are right'
    placeholder: 'Forgetting is mercy. A city that remembers burns.'
    into: cast.antagonist.believes
  - id: pov
    step: shape
    question: 'Points of view'
    why: 'With the antagonist’s point of view the reader sees the world from the top, and why it must not change.'
    choices:
      - id: one
        label: 'One'
        description: 'The lead’s, all the way.'
      - id: two
        label: 'Lead and antagonist'
        pov: [cast.lead, cast.antagonist]
        beats:
          - {
              id: the-view-from-above,
              name: 'The view from above',
              at: 20,
              lane: world,
              pov: cast.antagonist,
              text: 'The world as those who run it see it, and why it has to stay as it is.',
              trap: 'An antagonist who knows they are wrong. They believe they are keeping people safe.',
            }
          - {
              id: the-antagonist-moves,
              name: '{{cast.antagonist}} moves',
              at: 70,
              lane: plot,
              pov: cast.antagonist,
              text: 'The antagonist decides {{cast.lead}} has to be stopped, and has the means to do it.',
            }
      - id: several
        label: 'Several'
        description: 'Lives at different heights of the same world.'
  - id: languages
    step: shape
    question: 'Invented languages'
    choices:
      - id: none
        label: 'Not for now'
      - id: some
        label: 'Some of their own'
        extensions: [languages]
---
