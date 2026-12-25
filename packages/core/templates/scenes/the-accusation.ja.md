---
template: scene
name: '告発'
description: '誰かが告発され、事件はそれで終わったかに見える。'
for: [mystery, cozy-mystery]
synopsis: 'なぜ{{accused}}を告発するのが正しく見えるのですか？'
plotlines: [捜査]
ask:
  - id: accused
    question: '告発されるのは誰ですか？'
    into: var.accused
    choices:
      - {
          id: suspect-1,
          label: '容疑者1',
          description: '間違った答え、しかも説得力のある答え。',
          value: '{{cast.suspect-1}}',
        }
      - {
          id: suspect-2,
          label: '容疑者2',
          description: '間違った答え、しかも説得力のある答え。',
          value: '{{cast.suspect-2}}',
        }
      - {
          id: culprit,
          label: '犯人（早すぎる）',
          description: '正しい相手だが証拠がなく、告発は崩れる。',
          value: '{{cast.culprit}}',
        }
---

> 誰が{{accused}}を告発し、その根拠となる証拠は何ですか？

> 読者にとっても事件の終わりに見えるのは、なぜですか？

> {{cast.detective}}が気づく、辻褄の合わない点は何ですか？

> 告発が崩れた後でさえ、それは{{accused}}に何を失わせますか？
