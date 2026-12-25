---
template: scene
name: 'The cost of the technology'
description: 'The technology works, and the reader sees who pays for it.'
for: [science-fiction]
synopsis: 'What does the technology cost {{payer}}, and who sees the bill?'
label: Worldbuilding
plotlines: [The world]
ask:
  - id: payer
    question: 'Who pays?'
    into: var.payer
    choices:
      - { id: users, label: 'Those who use it', value: 'those who use it' }
      - {
          id: makers,
          label: 'Those who make it run',
          description: 'The workers, the miners, the minds inside the machine.',
          value: 'those who make it run',
        }
      - {
          id: left-out,
          label: 'Those it leaves out',
          description: 'Everyone who cannot afford it, or is not allowed it.',
          value: 'those it leaves out',
        }
---

> What does the technology do here that nothing else could?

> What does it cost {{payer}}, and how often?

> Who profits, and how do they keep the cost out of sight?

> What would {{cast.lead}} have to give up to live without it?
