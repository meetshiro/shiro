---
trope: forced-proximity
name: 'Forced proximity'
for: [romance, romantasy]
description: 'Snowed in, stuck together, sharing a space neither can leave.'
expect: 'A place they cannot escape, nowhere to hide their feelings, and small domestic intimacies.'
fresh: 'Make the shared place say something about both of them.'
cast:
  - { name: 'The shared place', template: place, kind: place, slot: cast.shared-place }
beats:
  - {
      id: stuck-together,
      name: 'Stuck together',
      at: 20,
      lane: romance,
      text: 'The door closes, the road is cut, the lease is signed: they are stuck.',
      promise: true,
    }
  - {
      id: close-quarters,
      name: 'Close quarters',
      at: 35,
      lane: romance,
      text: 'Living on top of each other shows them who the other is at home.',
    }
group: closeness
pairs: [grumpy-sunshine, enemies-to-lovers, only-one-bed]
---
