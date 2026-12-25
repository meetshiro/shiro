---
template: chapter
name: 'Résultats'
description: 'Ce que la recherche a trouvé, montré avant d’être interprété.'
for: [academic]
ask:
  - { id: title, question: 'Titre du chapitre', type: text, into: title, default: 'Résultats' }
scenes:
  - {
      title: 'Vue d’ensemble',
      label: Résultats,
      synopsis: 'Quels sont les principaux résultats, dans l’ordre où ce chapitre les donne ?',
    }
  - {
      title: 'Premier résultat',
      label: Résultats,
      synopsis: 'Que montrent les données, avec la figure ou la citation qui le montre ?',
    }
  - {
      title: 'Deuxième résultat',
      label: Résultats,
      synopsis: 'Que montrent les données suivantes, et qu’ajoutent-elles au premier résultat ?',
    }
  - {
      title: 'Synthèse',
      label: Résultats,
      synopsis: 'Quel résultat répond à quelle partie de la question de recherche ?',
    }
---

> À quelle partie de la question de recherche ce chapitre répond-il ?

> Y a-t-il déjà ici de l’interprétation, qui relève de la discussion ?
