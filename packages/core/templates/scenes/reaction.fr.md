---
template: scene
name: 'Réaction'
description: 'La scène d’après un grand moment, du point de vue de l’autre.'
for: [romance, romantasy]
synopsis: 'Qu’éprouve l’autre devant ce qui vient d’arriver ?'
plotlines: ['L’histoire d’amour']
ask:
  - id: pov
    question: 'Quel point de vue ?'
    into: pov
    default: lead-2
    choices:
      - { id: lead-2, label: 'Protagoniste 2', value: cast.lead-2 }
      - { id: lead-1, label: 'Protagoniste 1', value: cast.lead-1 }
---

> Que repasse d’abord {{pov}} en pensée, et sur quoi porte l’erreur ?

> Quel sentiment {{pov}} refuse de s’avouer ?

> Quelle règle de sa vie ce moment a-t-il brisée ?

> Quelle décision {{pov}} prend maintenant, et en quoi est-ce la mauvaise idée ?
