---
template: book
name: 'Littérature générale'
description: 'Trois actes comme cadre souple, sans structure de scène, et de la place pour la vie intérieure.'
genre: literary
start: chapters
subtemplates:
  scenes: [scene-from-memory, reflection, letter]
defaults:
  scene: null
ask:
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
