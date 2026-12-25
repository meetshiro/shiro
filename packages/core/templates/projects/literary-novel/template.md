---
template: book
name: 'Literary fiction'
description: 'Three acts as a loose frame, no scene structure, and room for interior life.'
genre: literary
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
