---
template: scene
name: 'ファーストコンタクト'
description: '人間ではない知性との最初の出会いと、双方が互いについて誤解すること。'
for: [science-fiction]
synopsis: '{{other}}とのこの最初の出会いで、それぞれは何を求めていますか？'
pov: cast.lead
label: メインプロット
plotlines: [プロット]
ask:
  - id: other
    question: '出会うのは誰、あるいは何ですか？'
    into: var.other
    choices:
      - { id: alien, label: '異星人', value: '異星人' }
      - { id: machine, label: '機械の知性', value: '機械の知性' }
      - {
          id: strangers,
          label: 'ほかの人間たち',
          description: '長く隔絶されるうちに、見知らぬ者となった人々。',
          value: '見知らぬ人々',
        }
---

> {{cast.lead}}は、{{other}}が「何か」ではなく「誰か」だと、最初にどうやって知りますか？

> 最初のやりとりは何ですか？合図、贈り物、それとも脅し？

> 双方は相手について何を誤解していますか？

> {{cast.lead}}がその後、誰にも話さないと決めることは何ですか？
