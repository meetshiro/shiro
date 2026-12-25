---
template: scene
name: 'Die Anschuldigung'
description: 'Jemand wird beschuldigt, und es sieht nach dem Ende des Falls aus.'
for: [mystery, cozy-mystery]
synopsis: 'Warum scheint es richtig, {{accused}} zu beschuldigen?'
plotlines: [Die Ermittlung]
ask:
  - id: accused
    question: 'Wer wird beschuldigt?'
    into: var.accused
    choices:
      - {
          id: suspect-1,
          label: 'Verdächtiger 1',
          description: 'Die falsche Antwort, und eine überzeugende.',
          value: '{{cast.suspect-1}}',
        }
      - {
          id: suspect-2,
          label: 'Verdächtiger 2',
          description: 'Die falsche Antwort, und eine überzeugende.',
          value: '{{cast.suspect-2}}',
        }
      - {
          id: culprit,
          label: 'Der Täter, zu früh',
          description: 'Die richtige Antwort, ohne Beweis, und sie fällt in sich zusammen.',
          value: '{{cast.culprit}}',
        }
---

> Wer beschuldigt {{accused}}, und auf welche Beweise hin?

> Was lässt es wie das Ende des Falls aussehen, auch für den Leser?

> Was bemerkt {{cast.detective}}, das nicht passt?

> Was kostet es {{accused}}, selbst wenn alles in sich zusammenfällt?
