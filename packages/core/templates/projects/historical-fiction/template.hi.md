---
template: book
name: 'ऐतिहासिक कथा'
description: 'एक वास्तविक कालखंड की कहानी: कथा-संसार के साथ स्रोत, असली और काल्पनिक लोग, और वह जो वे जान नहीं सकते थे।'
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
