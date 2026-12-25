---
template: scene
name: 'Le prix de la technologie'
description: 'La technologie fonctionne, et le lecteur voit qui en paie le prix.'
for: [science-fiction]
synopsis: 'Que coûte la technologie à {{payer}}, et qui voit la facture ?'
label: Univers
plotlines: [Le monde]
ask:
  - id: payer
    question: 'Qui paie ?'
    into: var.payer
    choices:
      - { id: users, label: 'Ceux qui s’en servent', value: 'ceux qui s’en servent' }
      - {
          id: makers,
          label: 'Ceux qui la font tourner',
          description: 'Les ouvriers, les mineurs, les esprits dans la machine.',
          value: 'ceux qui la font tourner',
        }
      - {
          id: left-out,
          label: 'Ceux qu’elle laisse dehors',
          description: 'Tous ceux qui n’ont pas les moyens d’y accéder, ou pas le droit.',
          value: 'ceux qu’elle laisse dehors',
        }
---

> Que fait la technologie ici, que rien d’autre ne pourrait faire ?

> Que coûte-t-elle à {{payer}}, et à quelle fréquence ?

> Qui en profite, et comment garde-t-on le prix hors de vue ?

> À quoi faudrait-il que {{cast.lead}} renonce pour vivre sans elle ?
