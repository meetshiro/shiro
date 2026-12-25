---
template: chapter
name: '先行研究'
description: 'この分野で何がわかっていて、どこで意見が分かれ、本論文がどの空白を埋めるのか。'
for: [academic]
ask:
  - { id: title, question: '章のタイトル', type: text, into: title, default: '先行研究' }
scenes:
  - { title: '研究の現状', template: section-with-sources, label: 先行研究 }
  - {
      title: '論争',
      template: section-with-sources,
      label: 先行研究,
      synopsis: '主要な研究者たちは、どこで、何について意見が分かれていますか？',
    }
  - {
      title: '研究の空白',
      label: 先行研究,
      synopsis: 'まだ誰も問うていない、あるいは答えていないことで、本論文が取り組むものは何ですか？',
    }
---

> このレビューはどの研究領域を扱い、どれを意図的に除外していますか？

> どのようにして読者を研究課題へ導きますか？
