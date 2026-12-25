---
template: scene
name: 'L’interrogatoire'
description: 'L’enquêteur interroge un suspect ou un témoin, et quelqu’un ment.'
for: [mystery, cozy-mystery]
synopsis: 'Qu’est-ce que {{cast.detective}} attend de {{questioned}} ?'
pov: cast.detective
plotlines: [L’enquête]
ask:
  - id: who
    question: 'Qui est interrogé ?'
    into: var.questioned
    choices:
      - { id: suspect-1, label: 'Suspect 1', value: '{{cast.suspect-1}}' }
      - { id: suspect-2, label: 'Suspect 2', value: '{{cast.suspect-2}}' }
      - { id: suspect-3, label: 'Suspect 3', value: '{{cast.suspect-3}}' }
      - { id: suspect-4, label: 'Suspect 4', value: '{{cast.suspect-4}}' }
      - {
          id: culprit,
          label: 'Le coupable',
          description: 'Un interrogatoire comme les autres, et un mensonge bien mené.',
          value: '{{cast.culprit}}',
        }
      - { id: witness, label: 'Un témoin', value: 'le témoin' }
---

> Que veut {{questioned}} faire croire à l’enquêteur ?

> Quel est le mensonge, et quel petit détail vrai le trahira plus tard ?

> Que laisse échapper {{questioned}} sur quelqu’un d’autre ?

> Quelle question {{cast.detective}} évite de poser, et pourquoi ?
