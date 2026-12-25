---
template: scene
name: '手がかり'
description: '本物の手がかりを読者に公正に示し、堂々と目の前に隠す。'
for: [mystery, cozy-mystery]
synopsis: '解決に必要になるもので、読者がここで目にするものは何ですか？'
label: 手がかりの設置
plotlines: [捜査]
ask:
  - id: points-to
    question: 'それは何を指し示していますか？'
    into: var.points_to
    choices:
      - { id: who, label: '誰がやったか', value: '{{cast.culprit}}' }
      - { id: when, label: 'いつ行われたか', value: '犯行の時刻' }
      - { id: how, label: 'どのように行われたか', value: '犯行の手口' }
      - { id: why, label: 'なぜ行われたか', value: '動機' }
---

> 読者は、それが重要だとは気づかずに、どうやってそれを目にしますか？

> シーンの中でもっと目立つ何が、そこから視線をそらしますか？

> 今のところ、皆はそれをどういう意味だと考えていますか？

> 真相が明かされるとき、それは{{points_to}}について何を証明しますか？
