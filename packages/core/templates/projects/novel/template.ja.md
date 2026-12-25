---
template: book
name: '長編小説'
description: '15ビートシートに沿い、すべてのシーンに目的・葛藤・結果を置く構成。主人公と敵対者付き。'
fiction: true
structure: save-the-cat
scene_structure: goal-conflict-outcome
target: 90000
start: chapters
ask:
  - id: pov
    question: '視点'
    choices:
      - id: one
        label: '1つ'
      - id: two
        label: '主人公と敵対者'
        pov: [cast.lead, cast.antagonist]
      - id: several
        label: '複数'
  - id: timeline
    question: 'タイムライン'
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
