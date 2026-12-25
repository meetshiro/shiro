---
template: book
name: 'Fantasy'
description: 'Le Voyage du héros, une magie avec des règles et un prix, des factions, et des lieux qui méritent une carte.'
genre: fantasy
start: beats
subtemplates:
  chapters: [part-opener]
  scenes: [the-call, the-threshold, the-price-of-magic, the-battle, the-return]
  entries: [magic, faction]
  notes: [quest]
defaults:
  scene: null
  entry:
    faction: faction
    magic: magic
steps:
  - id: world
    title: 'Le monde et sa magie'
    description: 'Ce que la magie peut faire ici, et ce qu’elle coûte. Tout le reste du livre s’appuie dessus.'
    tip: 'Ce sont les limites qui rendent une magie intéressante, pas ses pouvoirs. Décidez ce qu’elle ne pourra jamais faire et ce que coûte chaque usage avant que le héros s’en serve : le lecteur pardonne beaucoup, mais pas une règle enfreinte pour sauver l’intrigue.'
  - id: hero
    title: 'Le héros'
    description: 'Qui quitte son foyer, et ce qui lui manque, que le voyage l’obligera à trouver.'
    tip: 'Donnez au héros un désir qui se dit à voix haute et un besoin qui lui échappe. La quête répond au premier ; l’arc intérieur répond au second, le plus souvent aux dépens du premier.'
  - id: quest
    title: 'La quête'
    description: 'Ce qu’il faut trouver, atteindre ou arrêter, et qui se met en travers du chemin.'
    tip: 'Rendez le but assez concret pour tenir sur une carte, et l’enjeu assez proche pour faire mal. Le monde en danger est le décor ; le foyer du héros en danger, c’est l’histoire.'
  - id: mentor
    title: 'Le mentor'
    description: 'Qui donne au héros de quoi partir, et ce que devient le mentor.'
    tip: 'Un mentor qui reste jusqu’au bout fait le travail du héros. La plupart des voyages l’écartent avant l’épreuve suprême, pour que le héros l’affronte avec ce qu’on lui a appris, et rien d’autre.'
  - id: shape
    title: 'Points de vue et longueur'
    tip: 'Le livre vient en parties, une par acte du voyage : le foyer, le monde de la quête, le chemin du retour. Un chapitre dans le camp de l’ennemi montre au lecteur un danger que le héros ne voit pas encore.'
ask:
  - id: rule
    step: world
    type: text
    question: 'Ce que peut la magie, et qui peut s’en servir'
    why: 'Elle va dans la fiche Magie, à côté de ses limites et de son prix : la règle que tout le livre respecte.'
    placeholder: 'Les chanteurs tirent le feu de tout ce qui a déjà brûlé.'
    into: cast.magic.rule
  - id: price
    step: world
    type: text
    question: 'Ce qu’elle coûte'
    placeholder: 'Chaque chant prend un souvenir, et le chanteur ne sait jamais lequel.'
    into: cast.magic.costs
  - id: cost
    step: world
    question: 'Ce prix est-il lourd ?'
    why: 'Il fixe la hauteur de la ligne du prix sur la courbe ci-dessous : ce que la magie a coûté à chaque tournant du livre.'
    default: dear
    choices:
      - {
          id: small,
          label: 'Un peu, à chaque fois',
          description: 'La fatigue, un gage, un péage lent. Ses limites comptent plus que son prix.',
        }
      - id: dear
        label: 'Cher'
        description: 'Des années, des souvenirs, du sang. Chaque usage est un choix.'
        beats:
          - {
              id: someone-who-paid,
              name: 'Quelqu’un qui a payé',
              at: 21,
              lane: quest,
              pov: cast.lead,
              text: 'Quelqu’un qui s’est servi de la magie, et l’a payée, montre à {{cast.lead}} ce que ce prix fait d’une personne.',
              expect: 'Le prix de la magie vu avant que le héros le paie pour la première fois.',
              trap: 'Un avertissement que le héros ignore sans raison.',
            }
      - id: everything
        label: 'Tout, à la fin'
        description: 'Le prix arrive à échéance, et c’est le héros qui le paie.'
        beats:
          - {
              id: someone-who-paid,
              name: 'Quelqu’un qui a payé',
              at: 21,
              lane: quest,
              pov: cast.lead,
              text: 'Quelqu’un qui s’est servi de la magie, et l’a payée, montre à {{cast.lead}} ce que ce prix fait d’une personne.',
              expect: 'Le prix de la magie vu avant que le héros le paie pour la première fois.',
              trap: 'Un avertissement que le héros ignore sans raison.',
            }
          - {
              id: the-full-price,
              name: 'Le prix entier',
              at: 92,
              lane: inner,
              pov: cast.lead,
              template: the-price-of-magic,
              answers: { payer: lead },
              promise: true,
              text: '{{cast.lead}} paie ce que la magie avait toujours dit qu’elle coûterait.',
              expect: 'Le prix promis par le livre, payé au moment où il coûte le plus.',
              trap: 'Un prix effacé à la fin. La règle était une promesse.',
            }
  - id: languages
    step: world
    question: 'Langues inventées'
    choices:
      - id: none
        label: 'Pas pour l’instant'
      - id: some
        label: 'Quelques-unes'
        extensions: [languages]
  - id: hero
    step: hero
    type: name
    question: 'Le héros'
    called: 'le personnage principal'
    placeholder: 'Roitelet'
    into: cast.lead
  - id: wants
    step: hero
    type: text
    question: 'Son désir au départ'
    placeholder: 'Qu’on la laisse en paix à la forge.'
    into: cast.lead.wants
  - id: needs
    step: hero
    type: text
    question: 'Son vrai besoin, à la place'
    why: 'C’est la ligne de l’arc intérieur : le changement que l’épreuve suprême impose et que le retour prouve.'
    placeholder: 'Faire confiance à quelqu’un d’autre qu’elle-même.'
    into: cast.lead.needs
  - id: goal
    step: quest
    type: text
    question: 'Ce qu’il faut trouver, atteindre ou arrêter'
    why: 'Elle va dans la note de la quête : le but vers lequel chaque chapitre avance, ou dont il s’éloigne.'
    placeholder: 'Porter la dernière braise jusqu’à la montagne avant que le long hiver n’éteigne tous les feux.'
    into: note.quest
  - id: enemy
    step: quest
    type: name
    question: 'L’ennemi'
    called: 'l’ennemi'
    placeholder: 'Le Roi pâle'
    into: cast.antagonist
  - id: enemy-wants
    step: quest
    type: text
    question: 'Ce que veut l’ennemi'
    placeholder: 'Un monde sans feu, où plus rien ne change jamais.'
    into: cast.antagonist.wants
  - id: mentor
    step: mentor
    type: name
    question: 'Le mentor'
    called: 'le mentor'
    placeholder: 'La vieille Maud'
    into: cast.mentor
  - id: gift
    step: mentor
    type: text
    question: 'Ce que le mentor donne au héros'
    placeholder: 'Le premier chant, et l’avertissement qui va avec.'
    into: cast.mentor.teaches
  - id: fate
    step: mentor
    question: 'Ce qu’il advient du mentor'
    why: 'Perdre le mentor est souvent la première vraie perte du héros. La réponse ajoute la carte où elle arrive.'
    default: falls
    choices:
      - id: falls
        label: 'La chute'
        description: 'La mort, ou l’enlèvement, avant l’épreuve suprême.'
        beats:
          - {
              id: mentor-lost,
              name: 'La perte de {{cast.mentor}}',
              at: 44,
              lane: inner,
              pov: cast.lead,
              text: '{{cast.mentor}} n’est plus là, et {{cast.lead}} doit continuer avec ce qui lui a été appris, rien de plus.',
              expect: 'Une perte qui laisse le héros sans appui pour l’épreuve suprême.',
              trap: 'Une mort pour le seul chagrin. Elle doit retirer l’aide sur laquelle le héros s’appuie.',
              pivot: 'Que la dernière leçon du mentor soit celle que le héros avait refusée.',
            }
      - id: leaves
        label: 'Le départ'
        description: 'Chacun son chemin au seuil ; le héros continue sans le mentor.'
        beats:
          - {
              id: mentor-leaves,
              name: 'Sans {{cast.mentor}}',
              at: 28,
              lane: inner,
              pov: cast.lead,
              text: '{{cast.mentor}} n’ira pas plus loin, et {{cast.lead}} continue sans personne.',
              expect: 'Une séparation qui est une épreuve : le héros doit choisir de continuer.',
              trap: 'Un mentor qui part sans raison qui lui soit propre.',
            }
      - id: betrays
        label: 'La trahison'
        description: 'Le mentor servait un autre depuis le début.'
        beats:
          - {
              id: mentor-betrays,
              name: 'La trahison de {{cast.mentor}}',
              at: 46,
              lane: quest,
              pov: cast.lead,
              promise: true,
              text: '{{cast.mentor}} servait {{cast.antagonist}}, ou une cause bien à soi, et la quête est vendue.',
              expect: 'Une trahison qui, après coup, était là dans chaque leçon.',
              trap: 'Une trahison que rien n’annonce. Semez le doute tôt.',
              pivot: 'Que le mentor croie sauver le héros en le trahissant.',
            }
      - id: stays
        label: 'Jusqu’au bout'
        description: 'Aux côtés du héros à la fin, et pourtant pas assez.'
  - id: pov
    step: shape
    question: 'Points de vue'
    why: 'Avec le point de vue de l’ennemi, le lecteur voit le danger venir, et lit pour voir le héros l’affronter.'
    choices:
      - id: one
        label: 'Un'
        description: 'Celui du héros, d’un bout à l’autre.'
      - id: two
        label: 'Protagoniste et seigneur noir'
        pov: [cast.lead, cast.antagonist]
        beats:
          - {
              id: the-enemy-stirs,
              name: '{{cast.antagonist}} s’éveille',
              at: 4,
              lane: quest,
              pov: cast.antagonist,
              text: 'Loin du foyer du héros, l’ennemi fait le premier pas.',
              trap: 'Un méchant qui explique son plan. Montrez ses actes, et ses peurs.',
            }
          - {
              id: the-enemy-closes,
              name: '{{cast.antagonist}} se rapproche',
              at: 40,
              lane: quest,
              pov: cast.antagonist,
              text: 'L’ennemi apprend l’existence de la quête, et se tourne vers elle.',
            }
          - {
              id: the-enemy-wins,
              name: 'La victoire de {{cast.antagonist}}',
              at: 72,
              lane: quest,
              pov: cast.antagonist,
              text: 'L’ennemi gagne quelque chose que le héros ne pourra pas reprendre, et croit la guerre finie.',
            }
      - id: several
        label: 'Plusieurs'
        description: 'Une compagnie, chacun avec sa part de la route.'
---
