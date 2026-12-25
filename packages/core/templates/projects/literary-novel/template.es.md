---
template: book
name: 'Novela literaria'
description: 'Tres actos como marco flexible, sin estructura de escena, y espacio para la vida interior.'
genre: literary
start: chapters
subtemplates:
  scenes: [scene-from-memory, reflection, letter]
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
