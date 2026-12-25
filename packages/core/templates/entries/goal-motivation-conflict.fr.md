---
template: entry
name: 'But, motivation, conflit'
description: 'Ce que veut le personnage, pourquoi, et ce qui l’en empêche, au-dehors comme au-dedans : d’après Debra Dixon.'
kind: character
fields:
  # Au-dehors : ce que le lecteur peut voir gagner ou perdre
  outer_goal: 'Quel but concret, que le lecteur peut voir gagner ou perdre ?'
  outer_motivation: 'Pourquoi ce but compte-t-il maintenant, et pas il y a un an ?'
  outer_conflict: 'Qu’est-ce qui barre la route, dans le monde ?'
  opponent:
    { type: entry, kinds: [character], name: 'Adversaire', prompt: 'Qui barre le plus la route ?' }
  # Au-dedans : ce qui est voulu sans être dit
  inner_goal: 'Quel désir intime, jamais avoué ?'
  inner_motivation: 'Qu’est-ce qui, dans le passé, rend ce désir si nécessaire ?'
  inner_conflict: 'Qu’est-ce qui, au-dedans, travaille contre ce désir ?'
  stakes: 'Que perd ce personnage en cas d’échec ?'
  in_one_line: 'Vouloir quoi, à cause de quoi, et contre quel obstacle ? En une ligne.'
---
