---
template: scene
name: 'The red herring'
description: 'A false trail the reader can believe, and that the end explains.'
for: [mystery, cozy-mystery]
synopsis: 'Why does it all point to {{framed}}?'
label: Red herring
plotlines: [The investigation]
ask:
  - id: framed
    question: 'Who does it point to?'
    into: var.framed
    choices:
      - { id: suspect-1, label: 'Suspect 1', value: '{{cast.suspect-1}}' }
      - { id: suspect-2, label: 'Suspect 2', value: '{{cast.suspect-2}}' }
      - { id: suspect-3, label: 'Suspect 3', value: '{{cast.suspect-3}}' }
      - { id: suspect-4, label: 'Suspect 4', value: '{{cast.suspect-4}}' }
---

> Why would a careful reader believe {{framed}} did it?

> Who laid the trail: the culprit, chance, or a secret {{framed}} is keeping?

> What true clue does it hide, or keep the detective from?

> What will clear {{framed}}, and in which chapter?
