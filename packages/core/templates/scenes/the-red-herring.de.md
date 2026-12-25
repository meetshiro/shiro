---
template: scene
name: 'Die falsche Fährte'
description: 'Eine falsche Spur, die der Leser glauben kann und die das Ende erklärt.'
for: [mystery, cozy-mystery]
synopsis: 'Warum deutet alles auf {{framed}}?'
label: Falsche Fährte
plotlines: [Die Ermittlung]
ask:
  - id: framed
    question: 'Auf wen deutet sie?'
    into: var.framed
    choices:
      - { id: suspect-1, label: 'Verdächtiger 1', value: '{{cast.suspect-1}}' }
      - { id: suspect-2, label: 'Verdächtiger 2', value: '{{cast.suspect-2}}' }
      - { id: suspect-3, label: 'Verdächtiger 3', value: '{{cast.suspect-3}}' }
      - { id: suspect-4, label: 'Verdächtiger 4', value: '{{cast.suspect-4}}' }
---

> Warum würde ein aufmerksamer Leser glauben, dass {{framed}} es war?

> Wer hat die Spur gelegt: der Täter, der Zufall, oder ein Geheimnis, das {{framed}} hütet?

> Welchen echten Hinweis verdeckt sie, oder hält sie von der Ermittlerin fern?

> Was wird {{framed}} entlasten, und in welchem Kapitel?
