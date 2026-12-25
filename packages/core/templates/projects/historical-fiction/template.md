---
template: book
name: 'Historical fiction'
description: 'A story in a real period: sources beside the World, real people and invented ones, and what they couldn’t know.'
genre: historical
start: chapters
subtemplates:
  scenes: [the-real-event, the-document, letter]
  entries: [real-person]
  notes: [period, research-log]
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
