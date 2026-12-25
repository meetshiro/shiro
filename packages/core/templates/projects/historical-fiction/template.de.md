---
template: book
name: 'Historischer Roman'
description: 'Eine Geschichte in einer realen Epoche: Quellen neben der Welt, reale und erfundene Menschen, und was sie nicht wissen konnten.'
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
