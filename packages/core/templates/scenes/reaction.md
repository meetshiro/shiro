---
template: scene
name: 'Reaction'
description: 'The scene after a big moment, in the other lead’s point of view.'
for: [romance, romantasy]
synopsis: 'How does the other one live what just happened?'
plotlines: ['The romance']
ask:
  - id: pov
    question: 'Whose point of view?'
    into: pov
    default: lead-2
    choices:
      - { id: lead-2, label: 'Lead two', value: cast.lead-2 }
      - { id: lead-1, label: 'Lead one', value: cast.lead-1 }
---

> What do they replay first, and what do they get wrong about it?

> What did they feel that they will not admit, even to themselves?

> Which rule of theirs did the moment break?

> What do they decide to do now, and how is it the wrong thing?
