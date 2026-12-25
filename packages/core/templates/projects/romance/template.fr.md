---
template: book
name: 'Romance'
description: 'Deux personnages principaux et leurs blessures, les temps forts d’une histoire d’amour sur quatre lignes, les codes que vous jouez, et les scènes que les lecteurs attendent.'
genre: romance
start: beats
# Ce que proposent Nouveau chapitre, Nouvelle scène, Nouvelle fiche et Nouvelle note dans une
# romance (docs/templates/README.md, “Subtemplates”). Le chapitre de romance n’est le modèle par
# défaut qu’avec les deux points de vue (la question `pov`).
subtemplates:
  chapters: [romance-chapter]
  scenes:
    [meet-cute, first-kiss, the-fight, confession, grand-gesture, first-night, epilogue, reaction]
  entries:
    [
      romance-lead,
      lead-grumpy,
      lead-sunshine,
      lead-rogue,
      lead-wallflower,
      lead-golden-retriever,
      lead-ice-cold,
      lead-protector,
      lead-overachiever,
      couple,
      best-friend,
      the-ex,
      rival-suitor,
      meddling-family,
      place,
    ]
  notes: [premise, outside-plot, tropes]
defaults:
  scene: null
  entry:
    place: place
  role:
    lead: romance-lead
steps:
  - id: story
    title: 'L’histoire'
    description: 'Le livre en une ligne. Vous pourrez la changer autant que vous voudrez.'
    tip: 'Écrivez-la comme une quatrième de couverture : qui, ce que ce personnage veut, et ce qui l’en empêche. Vous la réécrirez dix fois, et c’est tant mieux.'
  - id: leads
    title: 'Les deux personnages'
    description: 'Qui s’éprend de qui, et ce qui en empêche chacun.'
    tip: 'La blessure, c’est le passé ; le mensonge, c’est la règle qu’elle leur a apprise. Faites de l’être aimé la seule personne qui rend cette règle impossible à tenir.'
  - id: together
    title: 'Ce qui les réunit'
    description: 'L’intrigue extérieure qui les remet sans cesse face à face.'
    tip: 'Les meilleures intrigues extérieures les obligent à choisir entre gagner et aimer. Si chacun pouvait tout avoir, il n’y aurait pas d’histoire.'
  - id: tropes
    title: 'Les codes'
    description: 'Chacun ajoute les scènes que ses lecteurs attendent, là où elles tombent.'
    tip: 'On vient pour le code, on reste pour ce que vous en faites. Gardez ce qu’on attend, puis servez-vous de la ligne Faites-le vôtre pour surprendre quand même.'
  - id: heat
    title: 'Sensualité et fin'
    description: 'Ce que montre la page, et comment ça finit.'
    tip: 'La sensualité suit la confiance. Que le premier baiser coûte quelque chose, et que la première nuit change quelque chose.'
  - id: shape
    title: 'Points de vue et longueur'
    tip: 'Alterner les points de vue chapitre par chapitre, c’est le rythme du genre. Finissez chaque chapitre sur une raison de vouloir l’autre côté.'
ask:
  - id: premise
    step: story
    type: text
    question: 'L’histoire en une ligne'
    why: 'Elle va sur la note de prémisse du livre : la ligne à relire quand une scène s’égare.'
    placeholder: 'Une pâtissière de mariage simule une idylle avec son voisin bougon pour sauver sa boutique.'
    into: note.premise
  - id: lead-1
    step: leads
    type: name
    question: 'Protagoniste 1'
    called: 'protagoniste 1'
    placeholder: 'Nell'
    into: cast.lead-1
  - id: lead-1-type
    step: leads
    question: 'Son archétype'
    choices:
      - { id: open, label: 'Je verrai en écrivant' }
      - {
          id: grumpy,
          label: 'Caractère bougon',
          description: 'Se ferme, parle sans détour, ne s’adoucit que pour une seule personne.',
          variant: { cast.lead-1: lead-grumpy },
        }
      - {
          id: sunshine,
          label: 'Rayon de soleil',
          description: 'Chaleur, ouverture, et une peine cachée derrière la lumière.',
          variant: { cast.lead-1: lead-sunshine },
        }
      - {
          id: rogue,
          label: 'Cœur volage',
          description: 'Séduit, ne s’inquiète de rien, ne reste jamais.',
          variant: { cast.lead-1: lead-rogue },
        }
      - {
          id: wallflower,
          label: 'Dans l’ombre',
          description: 'Qu’on ne remarque pas, d’une lucidité tranquille, et qu’on choisit rarement.',
          variant: { cast.lead-1: lead-wallflower },
        }
      - {
          id: golden-retriever,
          label: 'Cœur sur la main',
          description: 'Fidèle, enthousiaste, tout en sentiments.',
          variant: { cast.lead-1: lead-golden-retriever },
        }
      - {
          id: ice-cold,
          label: 'De glace',
          description: 'Maîtrise tout, garde ses distances, s’est déjà brûlé les ailes.',
          variant: { cast.lead-1: lead-ice-cold },
        }
      - {
          id: protector,
          label: 'Veille sur tous',
          description: 'Prend soin de tout le monde, sauf de soi.',
          variant: { cast.lead-1: lead-protector },
        }
      - {
          id: overachiever,
          label: 'Ambition avant tout',
          description: 'Vise haut, planifie tout, et l’amour n’est pas au programme.',
          variant: { cast.lead-1: lead-overachiever },
        }
  - id: lead-1-wound
    step: leads
    type: text
    question: 'Qu’est-ce qui tient ce personnage loin de l’amour ?'
    placeholder: 'Abandonnée devant l’autel, elle ne croit plus aux grands gestes.'
    into: cast.lead-1.wound
  - id: lead-1-lie
    step: leads
    type: text
    question: 'Ce que la blessure lui fait croire'
    placeholder: 'Les grands gestes mentent. Mieux vaut ne rien attendre.'
    into: cast.lead-1.lie
  - id: lead-2
    step: leads
    type: name
    question: 'Protagoniste 2'
    called: 'protagoniste 2'
    placeholder: 'Théo'
    into: cast.lead-2
  - id: lead-2-type
    step: leads
    question: 'Son archétype'
    choices:
      - { id: open, label: 'Je verrai en écrivant' }
      - {
          id: grumpy,
          label: 'Caractère bougon',
          description: 'Se ferme, parle sans détour, ne s’adoucit que pour une seule personne.',
          variant: { cast.lead-2: lead-grumpy },
        }
      - {
          id: sunshine,
          label: 'Rayon de soleil',
          description: 'Chaleur, ouverture, et une peine cachée derrière la lumière.',
          variant: { cast.lead-2: lead-sunshine },
        }
      - {
          id: rogue,
          label: 'Cœur volage',
          description: 'Séduit, ne s’inquiète de rien, ne reste jamais.',
          variant: { cast.lead-2: lead-rogue },
        }
      - {
          id: wallflower,
          label: 'Dans l’ombre',
          description: 'Qu’on ne remarque pas, d’une lucidité tranquille, et qu’on choisit rarement.',
          variant: { cast.lead-2: lead-wallflower },
        }
      - {
          id: golden-retriever,
          label: 'Cœur sur la main',
          description: 'Fidèle, enthousiaste, tout en sentiments.',
          variant: { cast.lead-2: lead-golden-retriever },
        }
      - {
          id: ice-cold,
          label: 'De glace',
          description: 'Maîtrise tout, garde ses distances, s’est déjà brûlé les ailes.',
          variant: { cast.lead-2: lead-ice-cold },
        }
      - {
          id: protector,
          label: 'Veille sur tous',
          description: 'Prend soin de tout le monde, sauf de soi.',
          variant: { cast.lead-2: lead-protector },
        }
      - {
          id: overachiever,
          label: 'Ambition avant tout',
          description: 'Vise haut, planifie tout, et l’amour n’est pas au programme.',
          variant: { cast.lead-2: lead-overachiever },
        }
  - id: lead-2-wound
    step: leads
    type: text
    question: 'Qu’est-ce qui tient ce personnage loin de l’amour ?'
    placeholder: 'Celui qui est resté quand tous les autres sont partis.'
    into: cast.lead-2.wound
  - id: lead-2-lie
    step: leads
    type: text
    question: 'Ce que la blessure lui fait croire'
    placeholder: 'Les gens partent. Ne compte que sur toi.'
    into: cast.lead-2.lie
  - id: together
    step: together
    question: 'Qu’est-ce qui les garde dans la même pièce ?'
    why: 'Les lecteurs pardonnent beaucoup, sauf deux personnes qui pourraient simplement partir. Ce choix ajoute quatre cartes sur la ligne de l’intrigue extérieure, pour qu’elle casse en même temps que la romance.'
    choices:
      - id: competition
        label: 'Une compétition'
        description: 'Un concours, une course, un prix qu’une seule personne peut gagner.'
        example: 'Un concours de pâtisserie qu’aucun des deux ne peut se permettre de perdre.'
        beats:
          - {
              id: outside-start,
              name: 'Le concours est annoncé',
              at: 8,
              lane: outside,
              text: 'Le prix, les règles, et pourquoi chacun doit gagner.',
            }
          - {
              id: outside-rise,
              name: 'Au coude à coude',
              at: 45,
              lane: outside,
              text: 'Ils gagnent, ensemble ou l’un contre l’autre, et les enjeux montent.',
            }
          - {
              id: outside-fall,
              name: 'Sabotage',
              at: 72,
              lane: outside,
              text: 'Le concours se retourne contre eux, et l’un semble avoir trahi l’autre.',
            }
          - {
              id: outside-end,
              name: 'La finale',
              at: 93,
              lane: outside,
              text: 'Le concours s’achève, et ce qu’ils choisissent compte plus que le vainqueur.',
            }
      - id: project
        label: 'Un projet'
        description: 'Un travail à finir ensemble : un chantier, une affaire, un mariage.'
        example: 'Restaurer le vieux phare avant que la ville ne le vende.'
        beats:
          - {
              id: outside-start,
              name: 'Le projet tombe',
              at: 8,
              lane: outside,
              text: 'Le projet, son échéance, et pourquoi aucun ne peut partir.',
            }
          - {
              id: outside-rise,
              name: 'Ça commence à marcher',
              at: 45,
              lane: outside,
              text: 'Le projet marche parce qu’eux marchent, et cela leur fait peur.',
            }
          - {
              id: outside-fall,
              name: 'Tout s’effondre',
              at: 72,
              lane: outside,
              text: 'Le projet casse, et chacun en accuse l’autre.',
            }
          - {
              id: outside-end,
              name: 'Livré',
              at: 93,
              lane: outside,
              text: 'Le projet est fini, et il montre ce qu’ils ont bâti ensemble.',
            }
      - id: journey
        label: 'Un voyage'
        description: 'Un road trip, une traversée, nulle part où se cacher.'
        example: 'Traverser le pays dans un van emprunté, avec les cendres de sa tante.'
        beats:
          - {
              id: outside-start,
              name: 'La route',
              at: 8,
              lane: outside,
              text: 'Où ils doivent aller, et pourquoi ensemble.',
            }
          - {
              id: outside-rise,
              name: 'À mi-chemin',
              at: 45,
              lane: outside,
              text: 'Le voyage les ouvre, loin de leur vie.',
            }
          - {
              id: outside-fall,
              name: 'Bloqués',
              at: 72,
              lane: outside,
              text: 'Le voyage s’arrête, et tout s’arrête entre eux.',
            }
          - {
              id: outside-end,
              name: 'L’arrivée',
              at: 93,
              lane: outside,
              text: 'Ils arrivent, changés, et le bout du chemin pose une question.',
            }
      - id: secret
        label: 'Un secret'
        description: 'Quelque chose de caché que l’un, ou les deux, doit garder ou trouver.'
        example: 'Il sait qui a écrit les lettres qui ont ruiné sa famille.'
        beats:
          - {
              id: outside-start,
              name: 'Le secret',
              at: 8,
              lane: outside,
              text: 'Ce qui est caché, et qui perd tout si cela se sait.',
            }
          - {
              id: outside-rise,
              name: 'Plus près de la vérité',
              at: 45,
              lane: outside,
              text: 'Ils approchent du secret, et l’un de l’autre.',
            }
          - {
              id: outside-fall,
              name: 'Découvert',
              at: 72,
              lane: outside,
              text: 'Le secret éclate au pire moment.',
            }
          - {
              id: outside-end,
              name: 'Le prix de la vérité',
              at: 93,
              lane: outside,
              text: 'La vérité se paie, et l’amour fait partie du prix ou de la récompense.',
            }
      - id: own
        label: 'Autre chose'
        example: 'Bloqués par la neige dans la même auberge tout le mois de décembre.'
        beats:
          - {
              id: outside-start,
              name: 'L’intrigue commence',
              at: 8,
              lane: outside,
              text: 'Ce qui les jette l’un vers l’autre, et pourquoi aucun ne peut partir.',
            }
          - {
              id: outside-rise,
              name: 'Les enjeux montent',
              at: 45,
              lane: outside,
              text: 'L’intrigue se durcit, et ils ont plus besoin l’un de l’autre.',
            }
          - {
              id: outside-fall,
              name: 'Tout tourne mal',
              at: 72,
              lane: outside,
              text: 'L’intrigue s’effondre en même temps que l’histoire d’amour.',
            }
          - {
              id: outside-end,
              name: 'Le dénouement',
              at: 93,
              lane: outside,
              text: 'L’intrigue se termine, et l’histoire d’amour décide comment.',
            }
  - id: outside
    step: together
    type: text
    after: together
    question: 'En une ligne'
    placeholder: 'Un concours de pâtisserie qu’aucun des deux ne peut se permettre de perdre.'
    into: note.outside-plot
  - id: tropes
    step: tropes
    into: note.tropes
    type: tropes
    question: 'Les codes'
    why: 'Deux ou trois suffisent. Chacun est une promesse au lecteur, et trop de promesses brouillent le livre.'
  - id: heat
    step: heat
    into: note.tropes
    question: 'Sensualité'
    why: 'Elle règle la hauteur de la ligne de sensualité sur la courbe ci-dessous, et dit aux lecteurs à quoi s’attendre dès la première page.'
    default: closed
    choices:
      - {
          id: sweet,
          label: 'Tendre',
          description: 'Quelques baisers ; toute la tension passe par les regards et les mots.',
        }
      - {
          id: closed,
          label: 'Porte fermée',
          description: 'Le désir sur la page, la porte se ferme sur le reste.',
        }
      - id: open
        label: 'Porte ouverte'
        description: 'Les scènes d’amour sur la page, écrites pour l’émotion.'
        beats:
          - {
              id: first-night,
              name: 'Première nuit',
              at: 55,
              lane: romance,
              text: 'Ils se choisissent, et la scène parle de ce que cela change.',
              expect: 'Le consentement, le désir, et le tournant intime au cœur du physique.',
              trap: 'Une scène qu’on pourrait couper sans rien changer à l’histoire.',
              template: first-night,
            }
      - id: explicit
        label: 'Explicite'
        description: 'Rien derrière la porte ; chaque scène fait quand même avancer l’histoire.'
        beats:
          - {
              id: first-night,
              name: 'Première nuit',
              at: 55,
              lane: romance,
              text: 'Ils se choisissent, et la scène parle de ce que cela change.',
              expect: 'Le consentement, le désir, et le tournant intime au cœur du physique.',
              trap: 'Une scène qu’on pourrait couper sans rien changer à l’histoire.',
              template: first-night,
            }
  - id: ending
    step: heat
    into: note.tropes
    question: 'Fin'
    why: 'Les lecteurs de romance comptent sur un couple réuni à la fin. Une fin heureuse pour l’instant laisse la place à une série.'
    choices:
      - id: hea
        label: 'Heureux pour toujours'
        beats:
          - {
              id: epilogue,
              name: 'Épilogue',
              at: 100,
              lane: romance,
              text: 'Un aperçu de leur vie plus tard, la preuve que ça dure.',
              expect: 'La promesse tenue : ensemble, et toujours eux-mêmes.',
              template: epilogue,
              promise: true,
            }
      - {
          id: hfn,
          label: 'Heureux pour l’instant',
          description: 'Ensemble à la fin, l’avenir encore ouvert.',
        }
  - id: pov
    step: shape
    question: 'Points de vue'
    why: 'Deux points de vue montrent comment chacun tombe sous le charme. Un seul garde l’autre mystérieux.'
    default: two
    choices:
      - id: one
        label: 'Un'
      - id: two
        label: 'Les deux, en alternance'
        pov: [cast.lead-1, cast.lead-2]
        subtemplates: { chapters: [romance-chapter] }
        defaults: { chapter: romance-chapter }
      - id: several
        label: 'Plusieurs'
---
