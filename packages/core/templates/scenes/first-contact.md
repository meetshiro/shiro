---
template: scene
name: 'First contact'
description: 'The first meeting with a mind that is not human, and what each side gets wrong.'
for: [science-fiction]
synopsis: 'What does each side want from this first meeting with {{other}}?'
pov: cast.lead
label: Main plot
plotlines: [The plot]
ask:
  - id: other
    question: 'Who, or what, is met?'
    into: var.other
    choices:
      - { id: alien, label: 'An alien', value: 'the alien' }
      - { id: machine, label: 'A machine mind', value: 'the machine' }
      - {
          id: strangers,
          label: 'Other humans',
          description: 'A people cut off long enough to have become strangers.',
          value: 'the strangers',
        }
---

> How does {{cast.lead}} first know that {{other}} is someone, not something?

> What is the first exchange: a sign, a gift, a threat?

> What does each side get wrong about the other?

> What does {{cast.lead}} decide not to tell anyone afterwards?
