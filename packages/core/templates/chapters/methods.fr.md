---
template: chapter
name: 'Méthode'
description: 'Comment la recherche a été menée, pour qu’un autre puisse la refaire.'
for: [academic]
ask:
  - { id: title, question: 'Titre du chapitre', type: text, into: title, default: 'Méthode' }
scenes:
  - {
      title: 'Approche',
      template: section-with-sources,
      label: Méthode,
      synopsis: 'Quelle approche cette thèse adopte-t-elle, et pourquoi celle-ci plutôt qu’une autre ?',
    }
  - {
      title: 'Corpus et sources',
      label: Méthode,
      synopsis: 'Qu’a-t-on étudié, comment l’a-t-on choisi, et comment l’a-t-on recueilli ?',
    }
  - {
      title: 'Analyse',
      label: Méthode,
      synopsis: 'Comment le matériau a-t-il été analysé, étape par étape ?',
    }
  - {
      title: 'Limites et éthique',
      label: Méthode,
      synopsis: 'Que cette méthode ne pouvait-elle pas voir, et quelle autorisation a-t-elle demandée ?',
    }
---

> Un autre chercheur pourrait-il refaire ce travail à partir de ce qui est écrit ici ?

> Quel choix de méthode le jury interrogera-t-il d’abord, et où est-il défendu ?
