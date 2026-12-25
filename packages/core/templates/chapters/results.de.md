---
template: chapter
name: 'Ergebnisse'
description: 'Was die Forschung gefunden hat, dargestellt, bevor es gedeutet wird.'
for: [academic]
ask:
  - { id: title, question: 'Kapiteltitel', type: text, into: title, default: 'Ergebnisse' }
scenes:
  - {
      title: 'Überblick',
      label: Ergebnisse,
      synopsis: 'Was sind die wichtigsten Ergebnisse, in der Reihenfolge, in der dieses Kapitel sie darstellt?',
    }
  - {
      title: 'Erstes Ergebnis',
      label: Ergebnisse,
      synopsis: 'Was zeigen die Belege, mit der Abbildung oder dem Zitat, das es zeigt?',
    }
  - {
      title: 'Zweites Ergebnis',
      label: Ergebnisse,
      synopsis: 'Was zeigt der nächste Beleg, und was fügt er dem ersten hinzu?',
    }
  - {
      title: 'Zusammenfassung',
      label: Ergebnisse,
      synopsis: 'Welches Ergebnis beantwortet welchen Teil der Forschungsfrage?',
    }
---

> Welchen Teil der Forschungsfrage beantwortet dieses Kapitel?

> Ist hier schon etwas Deutung, die in die Diskussion gehört?
