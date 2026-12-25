---
trope: fake-dating
name: 'Fake dating'
for: [romance, romantasy]
description: 'They pretend to be a couple, until they do not have to.'
expect: 'Terms said out loud, one rule that will be broken, and an audience to fool.'
fresh: 'Give both a real need for the lie, and make the audience matter to the outside plot.'
cast:
  - {
      name: 'The audience',
      template: the-audience,
      slot: cast.audience,
      relations: [{ to: cast.lead-1, kind: 'fooled by' }, { to: cast.lead-2, kind: 'fooled by' }],
    }
notes:
  - { title: 'The rules', template: the-rules, slot: note.the-rules }
beats:
  - {
      id: the-deal,
      name: 'The deal',
      at: 14,
      lane: romance,
      text: 'They agree to pretend, each for a reason they do not fully say.',
      expect: 'Terms spoken out loud, and one rule that will be broken.',
      trap: 'A deal no sane person would take.',
      pivot: 'Let someone else propose it for them.',
      promise: true,
    }
  - {
      id: forgetting-its-fake,
      name: 'Forgetting it’s fake',
      at: 45,
      lane: romance,
      text: 'A tender moment with no audience watching.',
      promise: true,
    }
  - {
      id: deal-revealed,
      name: 'The deal comes out',
      at: 76,
      lane: romance,
      text: 'The audience learns the truth, at the worst moment.',
    }
group: secret
pairs: [grumpy-sunshine, workplace, forced-proximity]
clashes:
  - {
      with: marriage-of-convenience,
      why: 'Two arrangements at once: the second blurs the rules of the first.',
    }
  - { with: secret-identity, why: 'Two lies at once: readers may stop trusting either lead.' }
---
