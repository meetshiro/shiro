---
template: scene
name: 'Der Preis der Magie'
description: 'Magie wird gewirkt, und ihr Preis wird bezahlt, wo der Leser es sehen kann.'
for: [fantasy]
synopsis: 'Welchen Preis zahlt {{payer}} diesmal für die Magie?'
label: Magie
ask:
  - id: payer
    question: 'Wer zahlt den Preis?'
    into: var.payer
    choices:
      - { id: lead, label: 'Der Held', value: '{{cast.lead}}' }
      - {
          id: close,
          label: 'Jemand, der nahesteht',
          description: 'Ein Freund, ein Gefährte, jemand, den der Held liebt.',
          value: 'jemand, der {{cast.lead}} nahesteht,',
        }
      - {
          id: world,
          label: 'Die Welt',
          description: 'Das Land, die Ernte, das Licht: ein Tribut für alle.',
          value: 'die Welt ringsum',
        }
---

> Was soll die Magie hier bewirken, und warum gibt es keinen anderen Weg?

> Welchen Preis zahlt {{payer}}, und wird er je zurückgezahlt?

> Wie sieht der Leser, dass er bezahlt wird: an einem Körper, in der Welt, in einem Gesicht?

> Was wird dieser Einsatz später im Buch schwerer machen?
