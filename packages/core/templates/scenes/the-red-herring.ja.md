---
template: scene
name: 'レッドヘリング'
description: '読者が信じてしまえる偽の手がかり。そして結末がそれを説明する。'
for: [mystery, cozy-mystery]
synopsis: 'なぜすべてが{{framed}}を指し示しているのですか？'
label: 'レッドヘリング'
plotlines: ['捜査']
ask:
  - id: framed
    question: '誰を指し示していますか？'
    into: var.framed
    choices:
      - { id: suspect-1, label: '容疑者1', value: '{{cast.suspect-1}}' }
      - { id: suspect-2, label: '容疑者2', value: '{{cast.suspect-2}}' }
      - { id: suspect-3, label: '容疑者3', value: '{{cast.suspect-3}}' }
      - { id: suspect-4, label: '容疑者4', value: '{{cast.suspect-4}}' }
---

> 注意深い読者が{{framed}}を犯人だと信じるのは、なぜですか？

> その偽の手がかりを残したのは誰ですか。犯人、偶然、それとも{{framed}}が隠している秘密？

> それは本物のどの手がかりを覆い隠し、あるいは探偵から遠ざけていますか？

> 何が{{framed}}の疑いを晴らし、それはどの章でですか？
