---
template: book
name: 'Novela'
description: 'La hoja de 15 puntos clave con objetivo, conflicto y resultado en cada escena, un protagonista y un antagonista.'
fiction: true
structure: save-the-cat
scene_structure: goal-conflict-outcome
target: 90000
start: chapters
ask:
  - id: pov
    question: 'Puntos de vista'
    choices:
      - id: one
        label: 'Uno'
      - id: two
        label: 'Protagonista y antagonista'
        pov: [cast.lead, cast.antagonist]
      - id: several
        label: 'Varios'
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
