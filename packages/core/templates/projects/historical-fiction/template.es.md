---
template: book
name: 'Novela histórica'
description: 'Una historia en una época real: fuentes junto al Mundo, personas reales e inventadas, y lo que no podían saber.'
genre: historical
start: chapters
subtemplates:
  scenes: [the-real-event, the-document, letter]
  entries: [real-person]
  notes: [period, research-log]
defaults:
  scene: null
ask:
  - id: timeline
    question: 'Línea temporal'
    choices:
      - id: one
        label: 'Una'
      - id: dual
        label: 'Antes y ahora'
        alternate: ['Antes', 'Ahora']
        labels:
          - { name: 'Antes', color: indigo }
          - { name: 'Ahora', color: ochre }
---
