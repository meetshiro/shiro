---
template: book
name: 'Memorias'
description: 'Una vida contada en torno a un cambio, con Personas, Lugares, Sucesos y las Fuentes en que se apoya.'
genre: memoir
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
