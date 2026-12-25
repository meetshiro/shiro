---
template: scene
name: '真相の解明'
description: '探偵が、読者がすでに目にした手がかりをもとに犯人を名指しする。'
for: [mystery, cozy-mystery]
synopsis: '{{cast.detective}}は、{{cast.culprit}}が犯人だとどう証明しますか？'
pov: cast.detective
label: '手がかりの回収'
plotlines: ['捜査']
values:
  reveal: true
field_defs:
  - {
      key: reveal,
      name: '真相解明',
      type: checkbox,
      card: true,
      help: 'シーンが犯人を名指しし、手がかりがどうつながるかを示すときにチェックします。',
    }
---

> その場に誰がいて、なぜ{{cast.detective}}は彼らをそこに集めたいのですか？

> 謎解きはどの手がかりを挙げ、読者はそれぞれをどこで目にしましたか？

> すべてを覆すただひとつの細部、読者が手にしていながら見逃したものは何ですか？

> 逃げ道がなくなったとき、{{cast.culprit}}はどうしますか？
