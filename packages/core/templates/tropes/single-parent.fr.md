---
trope: single-parent
name: 'Parent solo'
for: [romance]
description: 'Tomber amoureux quand quelqu’un d’autre passe d’abord.'
expect: 'Un enfant qui a sa voix, un parent qui ne peut pas prendre de risque, et une famille qui se forme.'
fresh: 'Donnez à l’enfant son propre chemin.'
cast:
  - {
      name: 'L’enfant',
      template: the-child,
      slot: cast.child,
      relations: [{ to: cast.lead-1, kind: 'enfant de' }],
    }
beats:
  - {
      id: meeting-the-child,
      name: 'La rencontre avec l’enfant',
      at: 28,
      lane: romance,
      text: 'L’autre personnage rencontre l’enfant, et rien ne se passe comme prévu.',
      promise: true,
    }
group: past
pairs: [second-chance, grumpy-sunshine, slow-burn]
---
