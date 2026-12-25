---
template: scene
name: 'Le premier contact'
description: 'La première rencontre avec un esprit qui n’est pas humain, et ce que chaque camp comprend de travers.'
for: [science-fiction]
synopsis: 'Que veut chaque camp de cette première rencontre avec {{other}} ?'
pov: cast.lead
label: Intrigue principale
plotlines: [L’intrigue]
ask:
  - id: other
    question: 'Qui, ou quoi, est rencontré ?'
    into: var.other
    choices:
      - { id: alien, label: 'Un extraterrestre', value: 'l’extraterrestre' }
      - { id: machine, label: 'Un esprit machine', value: 'la machine' }
      - {
          id: strangers,
          label: 'D’autres humains',
          description: 'Un peuple coupé du nôtre assez longtemps pour être devenu étranger.',
          value: 'les étrangers',
        }
---

> À quel signe {{cast.lead}} comprend que {{other}} est quelqu’un, et non quelque chose ?

> Quel est le premier échange : un signe, un cadeau, une menace ?

> Que comprend chaque camp de travers sur l’autre ?

> Qu’est-ce que {{cast.lead}} décide de ne dire à personne ensuite ?
