---
template: chapter
name: '結果'
description: '研究で明らかになったことを、解釈する前に示す。'
for: [academic]
ask:
  - { id: title, question: '章のタイトル', type: text, into: title, default: '結果' }
scenes:
  - { title: '概要', label: 結果, synopsis: '主な結果は何ですか？この章で示す順に挙げると？' }
  - {
      title: '第1の結果',
      label: 結果,
      synopsis: 'データは何を示していますか？それを示す図表や引用とともに。',
    }
  - {
      title: '第2の結果',
      label: 結果,
      synopsis: '次のデータは何を示し、第1の結果に何を加えますか？',
    }
  - { title: 'まとめ', label: 結果, synopsis: 'どの結果が、研究課題のどの部分に答えていますか？' }
---

> この章は、研究課題のどの部分に答えますか？

> すでに解釈になっていて、考察に回すべきものはありませんか？
