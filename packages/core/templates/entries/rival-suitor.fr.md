---
template: entry
name: 'Le rival'
description: 'Quelqu’un d’autre qui veut l’un des deux, et serait le choix raisonnable.'
kind: character
for: [romance, romantasy]
relation:
  label: 'courtise'
  ask: 'Sur qui se portent les vues de ce personnage ?'
  prompts:
    role: 'Depuis quand ce désir pour {{to}} ?'
    wrong: 'Qu’est-ce qui fait de ce personnage le mauvais choix pour {{to}}, malgré toute sa gentillesse ?'
fields:
  role: 'Sur qui se portent les vues de ce personnage, et depuis quand ?'
  offers: 'Qu’offre ce personnage, que l’autre n’offre pas ?'
  wrong: 'Qu’est-ce qui fait de ce personnage le mauvais choix, malgré toute sa gentillesse ?'
---
