---
template: chapter
name: 'Discussion'
description: 'Ce que signifient les résultats au regard de l’état de l’art, et ce qu’ils ne peuvent pas montrer.'
for: [academic]
ask:
  - { id: title, question: 'Titre du chapitre', type: text, into: title, default: 'Discussion' }
scenes:
  - {
      title: 'Ce que disent les résultats',
      template: section-with-sources,
      label: Discussion,
      synopsis: 'Comment les résultats répondent-ils à la question de recherche ?',
    }
  - {
      title: 'Au regard de l’état de l’art',
      template: section-with-sources,
      label: Discussion,
      synopsis: 'Quels travaux antérieurs les résultats confirment-ils, et lesquels contredisent-ils ?',
    }
  - {
      title: 'Limites',
      label: Discussion,
      synopsis: 'Que ces résultats ne permettent-ils pas d’affirmer, et pourquoi ?',
    }
  - {
      title: 'Implications',
      label: Discussion,
      synopsis: 'Qu’en découle-t-il pour la recherche, ou pour la pratique ?',
    }
---

> Chaque affirmation renvoie-t-elle à un résultat, et chaque résultat est-il discuté ?

> Qu’est-ce qui ferait dire au jury que la thèse va trop loin ?
