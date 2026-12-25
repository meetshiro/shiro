---
template: book
name: '回想録'
description: '1つの変化を軸に語る人生。人物、場所、出来事、そしてそれを裏づける出典とともに。'
genre: memoir
start: chapters
subtemplates:
  scenes: [scene-from-memory, reflection, letter]
defaults:
  scene: null
ask:
  - id: timeline
    question: '時間軸'
    choices:
      - id: one
        label: '1つ'
      - id: dual
        label: '過去と現在'
        alternate: ['過去', '現在']
        labels:
          - { name: '過去', color: indigo }
          - { name: '現在', color: ochre }
---
