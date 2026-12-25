---
template: scene
name: 'Questioning'
description: 'The detective questions a suspect or a witness, and someone lies.'
for: [mystery, cozy-mystery]
synopsis: 'What does {{cast.detective}} need from {{questioned}}?'
pov: cast.detective
plotlines: [The investigation]
ask:
  - id: who
    question: 'Who is questioned?'
    into: var.questioned
    choices:
      - { id: suspect-1, label: 'Suspect 1', value: '{{cast.suspect-1}}' }
      - { id: suspect-2, label: 'Suspect 2', value: '{{cast.suspect-2}}' }
      - { id: suspect-3, label: 'Suspect 3', value: '{{cast.suspect-3}}' }
      - { id: suspect-4, label: 'Suspect 4', value: '{{cast.suspect-4}}' }
      - {
          id: culprit,
          label: 'The culprit',
          description: 'Questioned like the others, and lying well.',
          value: '{{cast.culprit}}',
        }
      - { id: witness, label: 'A witness', value: 'the witness' }
---

> What does {{questioned}} want the detective to believe?

> What is the lie, and what small true detail will give it away later?

> What does {{questioned}} let slip about someone else?

> What does {{cast.detective}} not ask, and why?
