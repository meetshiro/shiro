---
template: chapter
name: 'État de l’art'
description: 'Ce que sait le champ, ce qui y fait débat, et le manque que cette thèse comble.'
for: [academic]
ask:
  - { id: title, question: 'Titre du chapitre', type: text, into: title, default: 'État de l’art' }
scenes:
  - { title: 'État du champ', template: section-with-sources, label: État de l’art }
  - {
      title: 'Débats',
      template: section-with-sources,
      label: État de l’art,
      synopsis: 'Sur quoi les principaux auteurs divergent-ils ?',
    }
  - {
      title: 'Le manque',
      label: État de l’art,
      synopsis: 'Quelle question reste à poser, ou à résoudre, que cette thèse traitera ?',
    }
---

> Quels champs de recherche cette revue couvre-t-elle, et lesquels écarte-t-elle à dessein ?

> Comment conduit-elle le lecteur jusqu’à la question de recherche ?
