---
template: book
name: 'Mémoires'
description: 'Une vie racontée autour d’un changement, avec Personnes, Lieux, Événements et les Sources sur lesquelles elle repose.'
genre: memoir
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
