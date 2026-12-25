---
template: book
name: 'Cozy mystery'
description: 'An amateur sleuth, a town and its regulars meant to come back in every book, and a crime solved without gore.'
genre: cozy-mystery
start: beats
subtemplates:
  chapters: [reveal-chapter]
  scenes: [the-body, questioning, the-clue, the-red-herring, the-accusation, the-reveal]
  entries: [detective, suspect, victim, witness, clue]
  notes: [the-town, the-crime, crime-timeline, loose-ends]
defaults:
  scene: null
  entry:
    secret: clue
  role:
    lead: detective
steps:
  - id: town
    title: 'The town'
    description: 'The place readers will come back to, book after book.'
    tip: 'The town is the series. Give it a few regulars with habits the reader can count on, and one quarrel nobody has settled.'
  - id: sleuth
    title: 'The sleuth'
    description: 'An amateur with a day job, and a reason to meddle.'
    tip: 'The day job is the sleuth’s method: a baker hears everything at the counter, a librarian knows who borrowed what.'
  - id: crime
    title: 'The crime'
    description: 'What really happened, written before the clues. It happens off the page.'
    tip: 'Kill someone the town has opinions about. The crime shocks; the body is not described.'
  - id: life
    title: 'Life beyond the case'
    description: 'What runs under the mystery, and comes back in the next book.'
    tip: 'Let the life of the town carry the clues: the festival, the recipe contest, the gossip at the shop.'
ask:
  - id: town
    step: town
    type: text
    question: 'The town in a line'
    why: 'It goes on the note The town, the place every book of the series comes home to.'
    placeholder: 'A seaside village where the bakery is the only place open after six.'
    into: note.the-town
  - id: detective
    step: sleuth
    type: name
    question: 'The sleuth'
    called: 'the sleuth'
    placeholder: 'Maggie Trewin'
    into: cast.detective
  - id: day-job
    step: sleuth
    type: text
    question: 'Their day job'
    placeholder: 'Runs the bakery on the harbour, and knows everyone’s order.'
    into: cast.detective.role
  - id: best-friend
    step: sleuth
    type: name
    question: 'Their best friend'
    called: 'the best friend'
    why: 'The one who helps, worries, and asks the questions the sleuth cannot.'
    placeholder: 'Dot'
    into: cast.best-friend
  - id: crime
    step: crime
    type: text
    question: 'What happened, in a line'
    why: 'It goes on the note The crime as it happened, the truth every clue is measured against.'
    placeholder: 'The new parish councillor was poisoned at the harvest supper by the woman he jilted.'
    into: note.the-crime
  - id: victim
    step: crime
    type: name
    question: 'The victim'
    called: 'the victim'
    placeholder: 'Councillor Pengelly'
    into: cast.victim
  - id: culprit
    step: crime
    type: name
    question: 'The culprit'
    called: 'the culprit'
    placeholder: 'Lorna Vosper'
    into: cast.culprit
  - id: suspect-1
    step: crime
    type: name
    question: 'The one the police suspect'
    called: 'the suspect'
    why: 'Someone the sleuth is sure is innocent: the reason an amateur gets involved.'
    placeholder: 'Ben Hosking'
    into: cast.suspect-1
  - id: romance
    step: life
    question: 'A romance on the side?'
    why: 'Many cozy series run a slow romance across the books. It adds its cards on the town’s lane.'
    choices:
      - { id: none, label: 'No romance', description: 'The sleuth, the friends and the town.' }
      - id: slow
        label: 'A slow romance'
        description: 'A spark in this book, not yet settled at the end.'
        cast:
          - { name: 'Love interest', template: love-interest, slot: cast.love-interest }
        beats:
          - {
              id: the-spark,
              name: 'A spark',
              at: 28,
              lane: town,
              pov: cast.detective,
              text: '{{cast.detective}} and {{cast.love-interest}}, at odds over the case, and noticing each other.',
              trap: 'A romance that stops the mystery. Let them meet over a clue.',
            }
          - {
              id: closer,
              name: 'Closer',
              at: 70,
              lane: town,
              pov: cast.detective,
              text: 'A moment of closeness, interrupted by the case.',
              trap: 'Settling it now. The series needs the question open.',
            }
  - id: love-interest
    step: life
    type: name
    question: 'The love interest'
    called: 'the love interest'
    placeholder: 'Sam Penrose'
    into: cast.love-interest
---
