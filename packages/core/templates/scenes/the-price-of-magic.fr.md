---
template: scene
name: 'Le prix de la magie'
description: 'La magie sert, et son prix est payé sous les yeux du lecteur.'
for: [fantasy]
synopsis: 'Quel prix paie {{payer}} cette fois ?'
label: Magie
ask:
  - id: payer
    question: 'Qui paie le prix ?'
    into: var.payer
    choices:
      - { id: lead, label: 'Le héros', value: '{{cast.lead}}' }
      - {
          id: close,
          label: 'Un proche',
          description: 'Un ami, un compagnon, quelqu’un que le héros aime.',
          value: 'un proche de {{cast.lead}}',
        }
      - {
          id: world,
          label: 'Le monde',
          description: 'La terre, les récoltes, la lumière : un tribut sur tous.',
          value: 'le monde alentour',
        }
---

> Que demande-t-on à la magie ici, et pourquoi n’y a-t-il pas d’autre moyen ?

> Quel prix paie {{payer}}, et ce prix se rattrape-t-il un jour ?

> Comment le lecteur le voit-il payé : sur un corps, dans le monde, sur un visage ?

> Qu’est-ce que cet usage rendra plus difficile plus loin dans le livre ?
