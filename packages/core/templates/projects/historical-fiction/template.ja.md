---
template: book
name: '歴史小説'
description: '実在の時代を舞台にした物語。世界観と並ぶ出典、実在の人物と創作の人物、そして彼らが知り得なかったこと。'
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
