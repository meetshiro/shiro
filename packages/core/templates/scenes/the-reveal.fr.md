---
template: scene
name: 'La révélation'
description: 'L’enquêteur nomme le coupable, avec des indices que le lecteur a déjà vus.'
for: [mystery, cozy-mystery]
synopsis: 'Comment {{cast.detective}} prouve que {{cast.culprit}} est coupable ?'
pov: cast.detective
label: Indice résolu
plotlines: [L’enquête]
values:
  reveal: true
field_defs:
  - {
      key: reveal,
      name: 'Révélation',
      type: checkbox,
      card: true,
      help: 'Coché quand la scène nomme le coupable et montre comment les indices s’assemblent.',
    }
---

> Qui est là, et pourquoi leur présence importe-t-elle à {{cast.detective}} ?

> Quels indices la solution cite-t-elle, et où le lecteur a-t-il vu chacun d’eux ?

> Quel est le détail qui fait tout basculer, celui que le lecteur avait sous les yeux ?

> Que fait {{cast.culprit}} quand il n’y a plus d’issue ?
