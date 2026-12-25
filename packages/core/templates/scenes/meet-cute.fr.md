---
template: scene
name: 'La rencontre'
description: 'La première rencontre d’une histoire d’amour.'
for: [romance, romantasy]
synopsis: 'Où se rencontrent {{cast.lead-1}} et {{cast.lead-2}}, et qu’est-ce qui tourne mal ?'
plotlines: ['L’histoire d’amour']
values: { tension: 2, heat: 1 }
field_defs:
  - {
      key: tension,
      name: 'Tension',
      type: rating,
      help: 'À quel point la scène est tendue, de 1 (calme) à 5 (on retient son souffle).',
    }
  - {
      key: heat,
      name: 'Sensualité',
      type: rating,
      help: 'À quel point la scène est sensuelle, de 1 (un regard) à 5 (tout est sur la page).',
    }
---

> Où sont-ils, et pourquoi tous les deux ?

> Quelle première impression donne chacun, et à quel point est-elle fausse ?

> Quelle étincelle, et quelle friction ?

> Que pense chacun en repartant ?
