---
template: book
name: 'Roman historique'
description: 'Une histoire dans une époque réelle : les sources à côté du Monde, personnages réels et inventés, et ce qu’ils ne pouvaient pas savoir.'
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
