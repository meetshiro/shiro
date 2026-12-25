---
template: book
name: 'Roman'
description: 'Das 15-Beat-Sheet mit Ziel, Konflikt und Ergebnis in jeder Szene, eine Hauptfigur und ein Antagonist.'
fiction: true
structure: save-the-cat
scene_structure: goal-conflict-outcome
target: 90000
start: chapters
ask:
  - id: pov
    question: 'Erzählperspektiven'
    choices:
      - id: one
        label: 'Eine'
      - id: two
        label: 'Hauptfigur und Antagonist'
        pov: [cast.lead, cast.antagonist]
      - id: several
        label: 'Mehrere'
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
