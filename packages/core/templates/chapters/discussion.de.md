---
template: chapter
name: 'Diskussion'
description: 'Was die Ergebnisse vor dem Hintergrund der Literatur bedeuten, und was sie nicht zeigen können.'
for: [academic]
ask:
  - { id: title, question: 'Kapiteltitel', type: text, into: title, default: 'Diskussion' }
scenes:
  - {
      title: 'Was die Ergebnisse bedeuten',
      template: section-with-sources,
      label: Diskussion,
      synopsis: 'Wie beantworten die Ergebnisse die Forschungsfrage?',
    }
  - {
      title: 'Im Licht der Literatur',
      template: section-with-sources,
      label: Diskussion,
      synopsis: 'Welche früheren Arbeiten bestätigen die Ergebnisse, und welche stellen sie in Frage?',
    }
  - {
      title: 'Grenzen',
      label: Diskussion,
      synopsis: 'Was können diese Ergebnisse nicht belegen, und warum?',
    }
  - {
      title: 'Folgerungen',
      label: Diskussion,
      synopsis: 'Was folgt daraus für die Forschung oder für die Praxis?',
    }
---

> Geht jede Behauptung hier auf ein Ergebnis zurück, und wird jedes Ergebnis diskutiert?

> Was würde Gutachter sagen lassen, dass die Arbeit zu weit geht?
