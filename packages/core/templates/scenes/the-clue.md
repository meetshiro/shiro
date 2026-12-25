---
template: scene
name: 'The clue'
description: 'A true clue, put before the reader fairly and hidden in plain sight.'
for: [mystery, cozy-mystery]
synopsis: 'What does the reader see here that the solution will need?'
label: Clue planted
plotlines: [The investigation]
ask:
  - id: points-to
    question: 'What does it point to?'
    into: var.points_to
    choices:
      - { id: who, label: 'Who did it', value: '{{cast.culprit}}' }
      - { id: when, label: 'When it was done', value: 'the hour of the crime' }
      - { id: how, label: 'How it was done', value: 'how it was done' }
      - { id: why, label: 'Why it was done', value: 'the motive' }
---

> How does the reader see it without seeing that it matters?

> What louder thing in the scene draws the eye away from it?

> What does everyone take it to mean for now?

> What will it prove about {{points_to}} at the reveal?
