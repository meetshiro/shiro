---
template: book
name: 'Mystery'
description: 'The crime written first, a detective, suspects with motive and alibi, and clues the reader sees before the reveal.'
genre: mystery
start: beats
subtemplates:
  chapters: [reveal-chapter]
  scenes: [the-body, questioning, the-clue, the-red-herring, the-accusation, the-reveal]
  entries: [detective, suspect, victim, witness, clue]
  notes: [the-crime, crime-timeline, loose-ends]
defaults:
  scene: null
  entry:
    secret: clue
  role:
    lead: detective
steps:
  - id: crime
    title: 'The crime as it happened'
    description: 'Write the solution first. The rest of the book hides it, then gives it back.'
    tip: 'Know who, how and why before the first clue. A mystery is written backwards: the reveal decides what goes in chapter one.'
  - id: detective
    title: 'The detective'
    description: 'Who works it out, and why this case is theirs.'
    tip: 'Give the detective a blind spot the culprit can use. The best detectives are wrong once, for a reason of their own.'
  - id: suspects
    title: 'The suspects'
    description: 'Everyone who could have done it, the culprit among them.'
    tip: 'Every suspect needs a motive, a chance and a secret that is not the crime. The secret is what makes them lie.'
  - id: clues
    title: 'Clues and red herrings'
    description: 'What the reader is shown, and what leads them astray.'
    tip: 'Fair play: every clue the reveal uses is on the page before it. Hide a clue next to something louder, never by leaving it out.'
  - id: shape
    title: 'Points of view and length'
    tip: 'Keep the reader as close to the solution as the detective, never closer. In the culprit’s chapters the reader knows who; keep back how, or why.'
ask:
  - id: crime
    step: crime
    type: text
    question: 'What happened, in a line'
    why: 'It goes on the note The crime as it happened, the truth every clue and every lie is measured against.'
    placeholder: 'The chemist poisoned her brother’s tea to stop him selling the farm.'
    into: note.the-crime
  - id: victim
    step: crime
    type: name
    question: 'The victim'
    called: 'the victim'
    placeholder: 'Arthur Penhale'
    into: cast.victim
  - id: culprit
    step: crime
    type: name
    question: 'The culprit'
    called: 'the culprit'
    placeholder: 'Ruth Penhale'
    into: cast.culprit
  - id: motive
    step: crime
    type: text
    question: 'Why they did it'
    placeholder: 'The farm was all she had left of their mother.'
    into: cast.culprit.motive
  - id: detective
    step: detective
    type: name
    question: 'The detective'
    called: 'the detective'
    placeholder: 'Inspector Hale'
    into: cast.detective
  - id: stake
    step: detective
    type: text
    question: 'Why this case matters to them'
    placeholder: 'She grew up two fields away, and knew the victim as a boy.'
    into: cast.detective.stake
  - id: method
    step: detective
    type: text
    question: 'How they find the truth'
    placeholder: 'She listens to gossip nobody else in the station would bother with.'
    into: cast.detective.method
  - id: suspects
    step: suspects
    question: 'Suspects'
    why: 'The culprit is one of them. Each suspect is questioned on the investigation’s lane.'
    choices:
      - id: three
        label: 'Three'
        description: 'A tight circle: the culprit and two others.'
      - id: five
        label: 'Five'
        description: 'A house party, a village, a train: more to hide among.'
        cast:
          - { name: 'Suspect 3', template: suspect, slot: cast.suspect-3 }
          - { name: 'Suspect 4', template: suspect, slot: cast.suspect-4 }
        beats:
          - {
              id: questioning-suspect-3,
              name: 'Questioning {{cast.suspect-3}}',
              at: 46,
              lane: investigation,
              template: questioning,
              answers: { who: suspect-3 },
              text: 'What {{cast.suspect-3}} hides, and why it looks like guilt.',
            }
          - {
              id: questioning-suspect-4,
              name: 'Questioning {{cast.suspect-4}}',
              at: 52,
              lane: investigation,
              template: questioning,
              answers: { who: suspect-4 },
              text: 'What {{cast.suspect-4}} hides, and why it looks like guilt.',
            }
  - id: suspect-1
    step: suspects
    type: name
    question: 'Suspect 1'
    called: 'the first suspect'
    placeholder: 'Dr Lewis'
    into: cast.suspect-1
  - id: suspect-2
    step: suspects
    type: name
    question: 'Suspect 2'
    called: 'the second suspect'
    placeholder: 'Jem Tull'
    into: cast.suspect-2
  - id: clue
    step: clues
    type: text
    question: 'The first clue'
    why: 'It goes on the clue’s entry, a Secret, so the book tracks who sees it and when.'
    placeholder: 'Two cups on the draining board, one of them rinsed.'
    into: cast.clue-1.statement
  - id: second-crime
    step: clues
    question: 'A second crime?'
    why: 'A second death in the middle breaks the detective’s first theory, and raises the stakes.'
    choices:
      - { id: none, label: 'One crime', description: 'The whole book on a single death.' }
      - id: second
        label: 'A second body'
        description: 'Someone who knew too much, halfway through.'
        beats:
          - {
              id: second-body,
              name: 'The second body',
              at: 50,
              lane: culprit,
              template: the-body,
              promise: true,
              text: 'The culprit kills again, to stay hidden, and the first theory dies with the victim.',
              expect: 'A death that changes what the first one meant.',
              trap: 'A second body for shock alone. It must point somewhere new.',
            }
  - id: pov
    step: shape
    question: 'Points of view'
    why: 'With the culprit’s point of view the reader knows who did it, and reads to see them caught.'
    choices:
      - id: one
        label: 'One'
        description: 'The detective’s, or a companion’s beside them.'
      - id: two
        label: 'Detective and culprit'
        pov: [cast.detective, cast.culprit]
        beats:
          - {
              id: culprit-after,
              name: '{{cast.culprit}}, after',
              at: 6,
              lane: culprit,
              pov: cast.culprit,
              text: 'Alone with what they did, the culprit counts what could give them away.',
              trap: 'Telling the reader everything. Keep back how, or why, for the reveal.',
            }
          - {
              id: culprit-watching,
              name: '{{cast.culprit}} watches the detective',
              at: 62,
              lane: culprit,
              pov: cast.culprit,
              text: 'The culprit sees the detective getting close, and decides what to do about it.',
            }
      - id: several
        label: 'Several'
---
