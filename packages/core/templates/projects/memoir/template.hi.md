---
template: book
name: 'संस्मरण'
description: 'एक बदलाव के इर्द-गिर्द कही गई ज़िंदगी, लोगों, स्थानों, घटनाओं और उन स्रोतों के साथ जिन पर वह टिकी है।'
genre: memoir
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
