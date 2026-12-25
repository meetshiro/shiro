---
template: scene
name: 'The reveal'
description: 'The detective names the culprit, with clues the reader has already seen.'
for: [mystery, cozy-mystery]
synopsis: 'How does {{cast.detective}} prove that {{cast.culprit}} did it?'
pov: cast.detective
label: Clue paid off
plotlines: [The investigation]
values:
  reveal: true
field_defs:
  - {
      key: reveal,
      name: 'Reveal',
      type: checkbox,
      card: true,
      help: 'Ticked when the scene names the culprit and shows how the clues add up.',
    }
---

> Who is there, and why does {{cast.detective}} want them there?

> Which clues does the solution cite, and where did the reader see each one?

> What is the one detail that turns it, the one the reader had and missed?

> What does {{cast.culprit}} do when there is no way out?
