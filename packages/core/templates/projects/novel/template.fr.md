---
template: book
name: 'Roman'
description: 'Feuille de 15 temps, avec objectif, conflit et issue dans chaque scène, un protagoniste et un antagoniste.'
fiction: true
structure: save-the-cat
scene_structure: goal-conflict-outcome
target: 90000
start: chapters
ask:
  - id: pov
    question: 'Points de vue'
    choices:
      - id: one
        label: 'Un'
      - id: two
        label: 'Protagoniste et antagoniste'
        pov: [cast.lead, cast.antagonist]
      - id: several
        label: 'Plusieurs'
  - id: timeline
    question: 'Chronologie'
    choices:
      - id: one
        label: 'Une seule'
      - id: dual
        label: 'Hier et aujourd’hui'
        alternate: ['Hier', 'Aujourd’hui']
        labels:
          - { name: 'Hier', color: indigo }
          - { name: 'Aujourd’hui', color: ochre }
---
