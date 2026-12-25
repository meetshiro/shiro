---
template: scene
name: '事情聴取'
description: '探偵が容疑者や目撃者に話を聞き、誰かが嘘をつく。'
for: [mystery, cozy-mystery]
synopsis: '{{cast.detective}}は{{questioned}}から何を聞き出す必要がありますか？'
pov: cast.detective
plotlines: [捜査]
ask:
  - id: who
    question: '話を聞く相手は誰ですか？'
    into: var.questioned
    choices:
      - { id: suspect-1, label: '容疑者1', value: '{{cast.suspect-1}}' }
      - { id: suspect-2, label: '容疑者2', value: '{{cast.suspect-2}}' }
      - { id: suspect-3, label: '容疑者3', value: '{{cast.suspect-3}}' }
      - { id: suspect-4, label: '容疑者4', value: '{{cast.suspect-4}}' }
      - {
          id: culprit,
          label: '犯人',
          description: 'ほかの者と同じように聴取され、巧みに嘘をつく。',
          value: '{{cast.culprit}}',
        }
      - { id: witness, label: '目撃者', value: '目撃者' }
---

> {{questioned}}は探偵に何を信じさせたいのですか？

> 嘘は何で、後でそれを暴くことになる小さな本当の細部は何ですか？

> {{questioned}}は、ほかの誰かについて何をうっかり漏らしますか？

> {{cast.detective}}が尋ねないことは何で、それはなぜですか？
