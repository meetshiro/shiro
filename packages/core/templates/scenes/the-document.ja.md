---
template: scene
name: '文書'
description: '当時の文書を通して語るシーン。新聞、記録、日記、告知など。'
for: [historical]
synopsis: 'この文書は何を語り、物語が知っていて文書が知らないことは何ですか？'
ask:
  - id: document
    question: 'どんな種類の文書ですか？'
    into: var.document
    choices:
      - { id: newspaper, label: '新聞記事', value: 'この記事' }
      - { id: record, label: '公的な記録', value: 'この記録' }
      - { id: diary, label: '日記や日誌', value: 'この日記' }
      - { id: notice, label: '告知、ポスター、名簿', value: 'この告知' }
---

> {{document}}を書いたのは誰で、いつ、どんな読み手に向けて書いたのですか？

> 今日の読者がつまずきそうな、当時のどんな言葉や書式を使っていますか？

> 物語は知っていて、文書が書き漏らしていること、あるいは誤っていることは何ですか？

> それは実在のものですか、引用ですか、それとも創作ですか？作品のどこでそれを明かしますか？
