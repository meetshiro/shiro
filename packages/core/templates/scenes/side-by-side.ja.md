---
template: scene
name: '肩を並べて'
description: '主人公たちが初めて共に戦い、読者は二人を一組として見る。'
for: [romantasy]
synopsis: '{{cast.lead-1}}と{{cast.lead-2}}が共に立ち向かう、どちらも一人では立ち向かえないものは何ですか？'
label: 'クエスト'
plotlines: ['クエスト', '恋愛']
values: { tension: 4 }
field_defs:
  - {
      key: tension,
      name: '緊張感',
      type: rating,
      help: 'シーンの張り詰め具合。1（穏やか）から5（息もできない）まで。',
    }
---

> 二人は何に立ち向かっていて、なぜどちらも一人では勝てないのですか？

> 二人の技、あるいは魔法は、言葉を交わさずにどこで噛み合いますか？

> 一方は相手のどんな行動を目にして、相手への見方を変えますか？

> その代償は何で、誰が払いますか？
