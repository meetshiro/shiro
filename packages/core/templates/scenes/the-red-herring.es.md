---
template: scene
name: 'La pista falsa'
description: 'Un rastro falso que el lector puede creerse, y que el final explica.'
for: [mystery, cozy-mystery]
synopsis: '¿Por qué todo apunta a {{framed}}?'
label: Pista falsa
plotlines: [La investigación]
ask:
  - id: framed
    question: '¿A quién apunta?'
    into: var.framed
    choices:
      - { id: suspect-1, label: 'Sospechoso 1', value: '{{cast.suspect-1}}' }
      - { id: suspect-2, label: 'Sospechoso 2', value: '{{cast.suspect-2}}' }
      - { id: suspect-3, label: 'Sospechoso 3', value: '{{cast.suspect-3}}' }
      - { id: suspect-4, label: 'Sospechoso 4', value: '{{cast.suspect-4}}' }
---

> ¿Por qué creería un lector atento que {{framed}} lo hizo?

> ¿Quién dejó el rastro: el culpable, el azar, o un secreto que guarda {{framed}}?

> ¿Qué pista verdadera oculta, o le aparta al detective?

> ¿Qué descartará a {{framed}}, y en qué capítulo?
