---
template: scene
name: 'The accusation'
description: 'Someone is accused, and it looks like the end of the case.'
for: [mystery, cozy-mystery]
synopsis: 'Why does accusing {{accused}} look right?'
plotlines: [The investigation]
ask:
  - id: accused
    question: 'Who is accused?'
    into: var.accused
    choices:
      - {
          id: suspect-1,
          label: 'Suspect 1',
          description: 'The wrong answer, and a convincing one.',
          value: '{{cast.suspect-1}}',
        }
      - {
          id: suspect-2,
          label: 'Suspect 2',
          description: 'The wrong answer, and a convincing one.',
          value: '{{cast.suspect-2}}',
        }
      - {
          id: culprit,
          label: 'The culprit, too soon',
          description: 'The right one, without the proof, and it falls apart.',
          value: '{{cast.culprit}}',
        }
---

> Who accuses {{accused}}, and on what evidence?

> What makes it look like the end of the case, to the reader too?

> What does {{cast.detective}} notice that does not fit?

> What does it cost {{accused}}, even once it falls apart?
