---
trope: single-parent
name: 'Single Parent'
for: [romance]
description: 'Sich verlieben, wenn jemand anderes an erster Stelle steht.'
expect: 'Ein Kind mit eigener Stimme, einen Elternteil, der kein Risiko eingehen darf, und eine Familie, die Gestalt annimmt.'
fresh: 'Gib dem Kind einen eigenen Bogen.'
cast:
  - {
      name: 'Das Kind',
      template: the-child,
      slot: cast.child,
      relations: [{ to: cast.lead-1, kind: 'Kind von' }],
    }
beats:
  - {
      id: meeting-the-child,
      name: 'Die Begegnung mit dem Kind',
      at: 28,
      lane: romance,
      text: 'Die andere Hauptfigur lernt das Kind kennen, und es läuft anders, als irgendwer geplant hat.',
      promise: true,
    }
group: past
pairs: [second-chance, grumpy-sunshine, slow-burn]
---
