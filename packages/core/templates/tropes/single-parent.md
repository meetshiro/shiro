---
trope: single-parent
name: 'Single parent'
for: [romance]
description: 'Falling in love when someone else comes first.'
expect: 'A child with a voice, a parent who cannot risk it, and a family taking shape.'
fresh: 'Give the child an arc of their own.'
cast:
  - {
      name: 'The child',
      template: the-child,
      slot: cast.child,
      relations: [{ to: cast.lead-1, kind: 'child of' }],
    }
beats:
  - {
      id: meeting-the-child,
      name: 'Meeting the child',
      at: 28,
      lane: romance,
      text: 'The other lead meets the child, and it goes how no one planned.',
      promise: true,
    }
group: past
pairs: [second-chance, grumpy-sunshine, slow-burn]
---
