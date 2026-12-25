---
trope: fake-dating
name: 'Fake Dating'
for: [romance, romantasy]
description: 'Sie geben vor, ein Paar zu sein, bis sie es nicht mehr müssen.'
expect: 'Laut ausgesprochene Bedingungen, eine Regel, die gebrochen wird, und ein Publikum, das getäuscht werden muss.'
fresh: 'Gib beiden einen echten Grund für die Lüge, und lass das Publikum für die äußere Handlung zählen.'
cast:
  - {
      name: 'Das Publikum',
      template: the-audience,
      slot: cast.audience,
      relations:
        [{ to: cast.lead-1, kind: 'getäuscht von' }, { to: cast.lead-2, kind: 'getäuscht von' }],
    }
notes:
  - { title: 'Die Regeln', template: the-rules, slot: note.the-rules }
beats:
  - {
      id: the-deal,
      name: 'Der Deal',
      at: 14,
      lane: romance,
      text: 'Sie verabreden, so zu tun als ob, jeder aus einem Grund, den er nicht ganz ausspricht.',
      expect: 'Laut ausgesprochene Bedingungen, und eine Regel, die gebrochen wird.',
      trap: 'Ein Deal, auf den sich kein vernünftiger Mensch einlassen würde.',
      pivot: 'Lass jemand anderen ihn für sie vorschlagen.',
      promise: true,
    }
  - {
      id: forgetting-its-fake,
      name: 'Vergessen, dass es nur gespielt ist',
      at: 45,
      lane: romance,
      text: 'Ein zärtlicher Moment, ohne dass jemand zusieht.',
      promise: true,
    }
  - {
      id: deal-revealed,
      name: 'Der Deal fliegt auf',
      at: 76,
      lane: romance,
      text: 'Das Publikum erfährt die Wahrheit, im schlimmsten Moment.',
    }
group: secret
pairs: [grumpy-sunshine, workplace, forced-proximity]
clashes:
  - {
      with: marriage-of-convenience,
      why: 'Zwei Abmachungen auf einmal: Die zweite verwischt die Regeln der ersten.',
    }
  - {
      with: secret-identity,
      why: 'Zwei Lügen auf einmal: Die Leser könnten beiden Hauptfiguren nicht mehr trauen.',
    }
---
