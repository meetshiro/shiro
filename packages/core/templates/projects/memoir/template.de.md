---
template: book
name: 'Memoir'
description: 'Ein Leben, erzählt um eine Veränderung herum, mit Personen, Orten, Ereignissen und den Quellen, auf die es sich stützt.'
genre: memoir
start: chapters
subtemplates:
  scenes: [scene-from-memory, reflection, letter]
defaults:
  scene: null
ask:
  - id: timeline
    question: 'Zeitebenen'
    choices:
      - id: one
        label: 'Eine'
      - id: dual
        label: 'Damals und heute'
        alternate: ['Damals', 'Heute']
        labels:
          - { name: 'Damals', color: indigo }
          - { name: 'Heute', color: ochre }
---
