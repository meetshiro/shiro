---
template: chapter
name: '研究方法'
description: '研究をどのように行ったか。ほかの人が同じ研究を再現できるように。'
for: [academic]
ask:
  - { id: title, question: '章のタイトル', type: text, into: title, default: '研究方法' }
scenes:
  - {
      title: 'アプローチ',
      template: section-with-sources,
      label: 研究方法,
      synopsis: '本論文はどのアプローチをとり、なぜほかではなくそれを選んだのですか？',
    }
  - {
      title: 'データと資料',
      label: 研究方法,
      synopsis: '何を調査し、それをどう選び、どう収集しましたか？',
    }
  - {
      title: '分析',
      label: 研究方法,
      synopsis: '資料をどのように分析しましたか？手順を一つずつ示すと？',
    }
  - {
      title: '限界と倫理',
      label: 研究方法,
      synopsis: 'この方法では何が捉えられず、どんな承認が必要でしたか？',
    }
---

> ここに書かれた内容から、ほかの研究者が同じ研究を再現できますか？

> 審査員が真っ先に疑問を呈する方法上の選択はどれで、それはどこで正当化されていますか？
