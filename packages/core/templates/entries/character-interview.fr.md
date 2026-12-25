---
template: entry
name: 'Entretien avec le personnage'
description: 'Un long entretien en cinq parties, à prendre une à une : aujourd’hui, le passé, les autres, au-dedans, et sous pression.'
kind: character
fields:
  # Aujourd’hui
  age: { type: number, name: 'Âge', prompt: 'Quel âge a ce personnage à l’ouverture du livre ?' }
  work: 'À quoi passent ses journées, et est-ce un choix ?'
  home: 'Où dort ce personnage le soir, et qui d’autre vit là ?'
  appearance: 'Que remarque-t-on en premier, et que ne voit-on pas ?'
  pockets: 'Que garde ce personnage toujours sur soi ?'
  # Le passé
  childhood: 'Qui a élevé ce personnage, et qu’est-ce que cette enfance lui a appris à attendre ?'
  first_memory: 'Quel est son tout premier souvenir ?'
  wound: 'Que s’est-il passé, dont ce personnage ne parle toujours pas ?'
  pride: 'Quelle est sa plus grande fierté ?'
  year_before: 'Où en était sa vie un an avant la première page ?'
  # Les autres
  closest:
    {
      type: entry,
      kinds: [character],
      name: 'Le plus proche',
      prompt: 'Qui appeler à trois heures du matin ?',
    }
  family: 'Dans sa famille, à qui ressemble ce personnage, et à qui surtout pas ?'
  loves: 'Quels amours a connus ce personnage, et comment ont-ils fini ?'
  grudge: 'À qui en veut ce personnage, et avec raison ?'
  old_friend: 'Que dirait de ce personnage quelqu’un qui est là depuis l’enfance ?'
  # Au-dedans
  wants: 'Quel est son désir le plus fort, et à quoi renoncer pour l’obtenir ?'
  fears: 'Qu’est-ce que les autres ne doivent surtout pas découvrir ?'
  secrets: 'Qu’est-ce qui n’a jamais été dit à personne ?'
  belief: 'Quelle croyance sur le monde l’histoire va-t-elle mettre à l’épreuve ?'
  shame: 'Quel geste répété lui fait honte ?'
  joy: 'Qu’est-ce qui lui fait perdre la notion du temps ?'
  # Sous pression
  temper: 'Qu’est-ce qui fait exploser sa colère, et que se passe-t-il ensuite ?'
  limit: 'Quelle limite ne franchirait jamais ce personnage, et qu’est-ce qui pourrait l’y pousser ?'
  lies: 'Sur quoi ment ce personnage, et à qui ?'
  dilemma: 'Entre deux mauvais choix, de quel côté penche ce personnage ?'
  arc: 'Qui est ce personnage à la dernière page ?'
---
