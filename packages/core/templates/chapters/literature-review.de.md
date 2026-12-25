---
template: chapter
name: 'Forschungsstand'
description: 'Was das Fach weiß, wo es uneins ist, und die Lücke, die diese Arbeit schließt.'
for: [academic]
ask:
  - { id: title, question: 'Kapiteltitel', type: text, into: title, default: 'Forschungsstand' }
scenes:
  - { title: 'Stand der Forschung', template: section-with-sources, label: Forschungsstand }
  - {
      title: 'Debatten',
      template: section-with-sources,
      label: Forschungsstand,
      synopsis: 'Wo sind sich die wichtigsten Autoren uneinig, und worüber?',
    }
  - {
      title: 'Die Forschungslücke',
      label: Forschungsstand,
      synopsis: 'Was hat noch niemand gefragt oder beantwortet, das diese Arbeit angehen wird?',
    }
---

> Welche Forschungsbereiche deckt dieser Überblick ab, und welche lässt er bewusst weg?

> Wie führt er den Leser zur Forschungsfrage?
