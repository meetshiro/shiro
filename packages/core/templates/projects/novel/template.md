---
template: book
name: 'Novel'
description: 'A 15-beat sheet with goal, conflict and outcome in every scene, a lead and an antagonist.'
fiction: true
structure: save-the-cat
scene_structure: goal-conflict-outcome
target: 90000
start: chapters
ask:
  - id: pov
    question: 'Points of view'
    choices:
      - id: one
        label: 'One'
      - id: two
        label: 'Lead and antagonist'
        pov: [cast.lead, cast.antagonist]
      - id: several
        label: 'Several'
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
