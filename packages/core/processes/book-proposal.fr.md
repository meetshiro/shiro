---
process: publishing
name: Proposition de livre
description: 'Les parties d’une proposition de non-fiction, dans l’ordre où un agent les lit, puis un chapitre d’exemple.'
for: [non-fiction]
steps:
  - id: overview
    name: Présentation
    prompts:
      [
        'De quoi parle le livre, en une phrase ?',
        'Pourquoi maintenant ?',
        'Que saura ou saura faire le lecteur à la fin ?',
      ]
  - id: audience
    name: Lectorat
    prompts:
      [
        'Qui achètera ce livre, et où ces lecteurs cherchent-ils déjà ce qu’il apporte ?',
        'Combien sont-ils, et comment le savez-vous ?',
      ]
  - id: comparables
    name: Livres comparables
    prompts:
      [
        'Quels trois à cinq livres récents seront à côté de lui en rayon ?',
        'Pour chacun : que réussit-il, et qu’apporte le vôtre qu’il n’apporte pas ?',
      ]
  - id: platform
    name: Votre légitimité et votre public
    prompts:
      ['Pourquoi est-ce à vous d’écrire ce livre ?', 'Qui vous écoute déjà, et combien sont-ils ?']
  - id: marketing
    name: Promotion
    prompts:
      [
        'Que ferez-vous vous-même pour atteindre les lecteurs à la sortie du livre ?',
        'Quelles personnes, quels groupes ou quels médias vous aideront, et pourquoi ?',
      ]
  - id: chapters
    name: Résumés des chapitres
    prompts: ['Que fait chaque chapitre, en un paragraphe ?']
  - id: sample
    name: Chapitre d’exemple
    into: manuscript
    words: 5000
    prompts: ['Écrivez un chapitre tel qu’il sera dans le livre.']
---
