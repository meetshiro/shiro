---
trope: forced-proximity
name: 'Forced Proximity'
for: [romance, romantasy]
description: 'Eingeschneit, aneinandergekettet, in einem Raum, den keiner verlassen kann.'
expect: 'Einen Ort, dem sie nicht entkommen, kein Versteck für ihre Gefühle und kleine häusliche Vertrautheiten.'
fresh: 'Lass den gemeinsamen Ort etwas über beide erzählen.'
cast:
  - { name: 'Der gemeinsame Ort', template: place, kind: place, slot: cast.shared-place }
beats:
  - {
      id: stuck-together,
      name: 'Aneinander festsitzen',
      at: 20,
      lane: romance,
      text: 'Die Tür fällt zu, die Straße ist gesperrt, der Mietvertrag unterschrieben: Sie sitzen fest.',
      promise: true,
    }
  - {
      id: close-quarters,
      name: 'Auf engem Raum',
      at: 35,
      lane: romance,
      text: 'So dicht aufeinander zu leben zeigt ihnen, wer der andere zu Hause ist.',
    }
group: closeness
pairs: [grumpy-sunshine, enemies-to-lovers, only-one-bed]
---
