---
template: book
name: 'साहित्यिक कथा'
description: 'ढीले ढाँचे के रूप में तीन अंक, दृश्यों की कोई तय संरचना नहीं, और भीतरी जीवन के लिए जगह।'
genre: literary
start: chapters
subtemplates:
  scenes: [scene-from-memory, reflection, letter]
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
