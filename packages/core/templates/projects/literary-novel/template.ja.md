---
template: book
name: '純文学'
description: '三幕構成はゆるやかな枠組みにとどめ、シーンの型は決めず、内面を描く余白を残します。'
genre: literary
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
