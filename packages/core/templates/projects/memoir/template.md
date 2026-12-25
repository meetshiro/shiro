---
template: book
name: 'Memoir'
description: 'A life told around one change, with People, Places, Events and the Sources it rests on.'
genre: memoir
start: chapters
subtemplates:
  scenes: [scene-from-memory, reflection, letter]
defaults:
  scene: null
ask:
  - id: timeline
    question: 'Timeline'
    choices:
      - id: one
        label: 'One'
      - id: dual
        label: 'Then and now'
        alternate: ['Then', 'Now']
        labels:
          - { name: 'Then', color: indigo }
          - { name: 'Now', color: ochre }
---
