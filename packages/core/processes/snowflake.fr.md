---
process: planning
name: Méthode du flocon
description: 'Planifier un roman pas à pas, d’une phrase à une liste de scènes, d’après Randy Ingermanson.'
for: [fiction]
steps:
  - id: sentence
    name: Une phrase
    prompts: ['De quoi parle le livre, en une phrase de quinze mots au plus ?']
  - id: paragraph
    name: Un paragraphe
    prompts:
      [
        'Comment cela commence-t-il ?',
        'Quels sont les trois désastres ?',
        'Comment cela finit-il ?',
      ]
  - id: characters
    name: Les personnages
    prompts:
      [
        'Qui sont les personnages principaux, et quelle est l’histoire de chacun en une phrase ?',
        'Pour chacun, quel désir profond, et quel but concret en découle ?',
        'Qu’est-ce qui s’oppose à chacun, et qu’est-ce qui sera compris à la fin ?',
      ]
  - id: page
    name: Une page
    prompts: ['Faites de chaque phrase du paragraphe un paragraphe à part entière.']
  - id: synopses
    name: Synopsis des personnages
    prompts: ['Racontez l’histoire du point de vue de chaque personnage principal, en une page.']
  - id: four-pages
    name: Quatre pages
    prompts: ['Faites de chaque paragraphe du synopsis d’une page une page entière.']
  - id: charts
    name: Fiches personnages
    prompts:
      [
        'Tout sur chaque personnage : son passé, sa voix, ses désirs et ses besoins. Chacun peut devenir une fiche du Monde.',
      ]
  - id: scenes
    name: Liste des scènes
    prompts:
      [
        'Une ligne par scène : qui a le point de vue, et ce qui se passe. Puis ajoutez les scènes au classeur et écrivez.',
      ]
---
