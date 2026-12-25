---
template: scene
name: 'The price of magic'
description: 'Magic is used, and its price is paid where the reader can see it.'
for: [fantasy]
synopsis: 'What does the magic cost {{payer}} this time?'
label: Magic
ask:
  - id: payer
    question: 'Who pays the price?'
    into: var.payer
    choices:
      - { id: lead, label: 'The hero', value: '{{cast.lead}}' }
      - {
          id: close,
          label: 'Someone close',
          description: 'A friend, a companion, someone the hero loves.',
          value: 'someone close to {{cast.lead}}',
        }
      - {
          id: world,
          label: 'The world',
          description: 'The land, the crops, the light: a toll on everyone.',
          value: 'the world around them',
        }
---

> What is the magic asked to do here, and why is there no other way?

> What price does {{payer}} pay, and is it ever paid back?

> How does the reader see it paid: on a body, in the world, in a face?

> What will this use make harder later in the book?
