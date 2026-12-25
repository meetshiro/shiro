---
template: chapter
name: 'Methode'
description: 'Wie die Forschung durchgeführt wurde, so dass jemand anderes sie wiederholen könnte.'
for: [academic]
ask:
  - { id: title, question: 'Kapiteltitel', type: text, into: title, default: 'Methode' }
scenes:
  - {
      title: 'Ansatz',
      template: section-with-sources,
      label: Methode,
      synopsis: 'Welchen Ansatz verfolgt diese Arbeit, und warum diesen und keinen anderen?',
    }
  - {
      title: 'Daten und Quellen',
      label: Methode,
      synopsis: 'Was wurde untersucht, wie wurde es ausgewählt, und wie wurde es erhoben?',
    }
  - {
      title: 'Analyse',
      label: Methode,
      synopsis: 'Wie wurde das Material analysiert, Schritt für Schritt?',
    }
  - {
      title: 'Grenzen und Ethik',
      label: Methode,
      synopsis: 'Was konnte diese Methode nicht erfassen, und welche Genehmigung war nötig?',
    }
---

> Könnte eine andere Forscherin das anhand dessen, was hier steht, wiederholen?

> Welche methodische Entscheidung werden die Gutachter zuerst hinterfragen, und wo wird sie begründet?
