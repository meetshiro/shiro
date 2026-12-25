---
process: drafting
name: Un premier jet en un mois
description: '50 000 mots en 30 jours : un peu chaque jour, sans revenir en arrière.'
steps:
  - id: plan
    name: De quoi il s’agit
    prompts: ['Qui veut quoi, et qu’est-ce qui s’y oppose ? Trois lignes suffisent pour commencer.']
  - id: quarter
    name: 12 500 mots
    into: manuscript
    words: 12500
    prompts: ['Avancez. Ne corrigez rien encore.']
  - id: half
    name: 25 000 mots
    into: manuscript
    words: 25000
    prompts: ['Le milieu : faites monter les enjeux.']
  - id: three-quarters
    name: 37 500 mots
    into: manuscript
    words: 37500
    prompts: ['Allez vers la fin que vous connaissez, ou trouvez-la.']
  - id: done
    name: 50 000 mots
    into: manuscript
    words: 50000
    prompts: ['Terminez le jet. La révision viendra ensuite, avec les passes.']
---
