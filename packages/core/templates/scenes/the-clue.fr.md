---
template: scene
name: 'L’indice'
description: 'Un vrai indice, montré loyalement au lecteur et caché en pleine vue.'
for: [mystery, cozy-mystery]
synopsis: 'Que voit ici le lecteur dont la solution aura besoin ?'
label: Indice posé
plotlines: [L’enquête]
ask:
  - id: points-to
    question: 'Vers quoi mène-t-il ?'
    into: var.points_to
    choices:
      - { id: who, label: 'Le coupable', value: '{{cast.culprit}}' }
      - { id: when, label: 'Le moment du crime', value: 'l’heure du crime' }
      - { id: how, label: 'La manière', value: 'la manière dont il a été commis' }
      - { id: why, label: 'Le mobile', value: 'le mobile' }
---

> Comment le lecteur le voit-il sans voir qu’il compte ?

> Quel élément plus voyant de la scène détourne le regard ?

> Que croit-on qu’il signifie, pour l’instant ?

> Que prouvera-t-il sur {{points_to}} au moment de la révélation ?
