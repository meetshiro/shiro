---
template: scene
name: '魔法の代償'
description: '魔法が使われ、その代償が読者の目に見える形で支払われる。'
for: [fantasy]
synopsis: '今回、魔法は{{payer}}に何を支払わせますか？'
label: '魔法'
ask:
  - id: payer
    question: '代償を払うのは誰ですか？'
    into: var.payer
    choices:
      - { id: lead, label: '主人公', value: '{{cast.lead}}' }
      - {
          id: close,
          label: '身近な誰か',
          description: '友人、仲間、主人公が愛する誰か。',
          value: '{{cast.lead}}の身近な誰か',
        }
      - {
          id: world,
          label: '世界',
          description: '土地、作物、光。すべての人が払う代償。',
          value: '周りの世界',
        }
---

> ここで魔法は何をするよう求められていて、なぜほかに方法がないのですか？

> {{payer}}はどんな代償を払い、それはいつか取り戻せるのですか？

> 代償が支払われるのを、読者はどこで目にしますか。体に、世界に、それとも誰かの顔に？

> 今回の使用は、作品の後半で何を難しくしますか？
