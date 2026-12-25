---
template: book
name: 'उपन्यास'
description: '15 बीट की शीट, हर दृश्य में लक्ष्य, टकराव और नतीजे के साथ, एक मुख्य पात्र और एक प्रतिपक्षी।'
fiction: true
structure: save-the-cat
scene_structure: goal-conflict-outcome
target: 90000
start: chapters
ask:
  - id: pov
    question: 'दृष्टिकोण'
    choices:
      - id: one
        label: 'एक'
      - id: two
        label: 'मुख्य पात्र और प्रतिपक्षी'
        pov: [cast.lead, cast.antagonist]
      - id: several
        label: 'कई'
  - id: timeline
    question: 'टाइमलाइन'
    choices:
      - id: one
        label: 'एक'
      - id: dual
        label: 'तब और अब'
        alternate: ['तब', 'अब']
        labels:
          - { name: 'तब', color: indigo }
          - { name: 'अब', color: ochre }
---
