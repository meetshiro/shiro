---
template: scene
name: 'Der Preis der Technologie'
description: 'Die Technologie funktioniert, und der Leser sieht, wer dafür bezahlt.'
for: [science-fiction]
synopsis: 'Welchen Preis zahlen {{payer}} für die Technologie, und wer sieht die Rechnung?'
label: Worldbuilding
plotlines: [Die Welt]
ask:
  - id: payer
    question: 'Wer zahlt?'
    into: var.payer
    choices:
      - { id: users, label: 'Die, die sie nutzen', value: 'die Nutzer' }
      - {
          id: makers,
          label: 'Die, die sie am Laufen halten',
          description: 'Die Arbeiter, die Bergleute, die Intelligenzen in der Maschine.',
          value: 'die, die die Technik am Laufen halten,',
        }
      - {
          id: left-out,
          label: 'Die, die sie ausschließt',
          description: 'Alle, die sie sich nicht leisten können oder nicht nutzen dürfen.',
          value: 'die, die von ihr ausgeschlossen sind,',
        }
---

> Was leistet die Technologie hier, das nichts anderes könnte?

> Welchen Preis zahlen {{payer}} dafür, und wie oft?

> Wer profitiert, und wie halten diese Leute die Kosten aus dem Blickfeld?

> Was müsste {{cast.lead}} aufgeben, um ohne sie zu leben?
