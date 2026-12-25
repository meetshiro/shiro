---
template: entry
name: '恋敵'
description: '主人公の一方に想いを寄せるもう1人の人物。選べば無難な相手。'
kind: character
for: [romance, romantasy]
relation:
  label: '求婚者'
  ask: '誰に想いを寄せていますか？'
  prompts:
    role: 'いつから{{to}}に想いを寄せていますか？'
    wrong: '優しい人なのに、なぜ{{to}}にはふさわしくないのですか？'
fields:
  role: '誰に、いつから想いを寄せていますか？'
  offers: 'もう一方の主人公にはない、何を差し出せますか？'
  wrong: '優しい人なのに、なぜふさわしくないのですか？'
---
