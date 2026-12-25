---
template: book
name: 'Literarischer Roman'
description: 'Drei Akte als lockerer Rahmen, keine Szenenstruktur, und Raum für das Innenleben.'
genre: literary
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
