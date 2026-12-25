---
template: chapter
name: '考察'
description: '先行研究と照らし合わせて結果が何を意味するのか、そして何を示せないのか。'
for: [academic]
ask:
  - { id: title, question: '章のタイトル', type: text, into: title, default: '考察' }
scenes:
  - {
      title: '結果が意味するもの',
      template: section-with-sources,
      label: 考察,
      synopsis: 'これらの結果は、研究課題にどう答えていますか？',
    }
  - {
      title: '先行研究との比較',
      template: section-with-sources,
      label: 考察,
      synopsis: '結果はどの先行研究を裏づけ、どの先行研究に疑問を投げかけますか？',
    }
  - {
      title: '限界',
      label: 考察,
      synopsis: 'これらの結果から主張できないことは何で、それはなぜですか？',
    }
  - { title: '示唆', label: 考察, synopsis: '研究にとって、あるいは実践にとって、何が言えますか？' }
---

> ここでの主張はすべて結果に基づいていますか？また、すべての結果が考察されていますか？

> 審査員に「この論文は言い過ぎだ」と言わせるとしたら、何が原因になりますか？
