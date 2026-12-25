---
template: scene
name: 'テクノロジーの代償'
description: 'テクノロジーは機能し、読者はその代償を誰が払っているかを目にする。'
for: [science-fiction]
synopsis: 'テクノロジーは{{payer}}にどんな代償を払わせ、その請求書を目にするのは誰ですか？'
label: 世界観構築
plotlines: [世界]
ask:
  - id: payer
    question: '誰が払いますか？'
    into: var.payer
    choices:
      - { id: users, label: '使う人々', value: 'それを使う人々' }
      - {
          id: makers,
          label: '動かし続ける人々',
          description: '労働者、採掘者、機械の中の知性。',
          value: 'それを動かし続ける人々',
        }
      - {
          id: left-out,
          label: '取り残される人々',
          description: '手が届かない人、あるいは使うことを許されない人すべて。',
          value: 'そこから取り残される人々',
        }
---

> ここでそのテクノロジーは、ほかの何にもできないどんなことをしていますか？

> それは{{payer}}にどんな代償を払わせ、それはどれくらいの頻度ですか？

> 誰が利益を得ていて、その代償をどうやって人目から隠していますか？

> それなしで生きるには、{{cast.lead}}は何を手放さなければなりませんか？
