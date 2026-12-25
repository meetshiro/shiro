---
template: scene
name: '反応'
description: '大きな出来事の後のシーンを、もう一人の主人公の視点で描く。'
for: [romance, romantasy]
synopsis: 'もう一人は、たった今起きたことをどう受け止めますか？'
plotlines: ['恋愛']
ask:
  - id: pov
    question: '誰の視点ですか？'
    into: pov
    default: lead-2
    choices:
      - { id: lead-2, label: '主人公2', value: cast.lead-2 }
      - { id: lead-1, label: '主人公1', value: cast.lead-1 }
---

> 最初に頭の中で繰り返すのは何で、それについて何を誤解していますか？

> 自分自身にさえ認めようとしない、どんな気持ちを抱きましたか？

> その瞬間は、その人物自身のどのルールを破りましたか？

> 今、何をすると決めますか？それはなぜ間違った選択なのですか？
