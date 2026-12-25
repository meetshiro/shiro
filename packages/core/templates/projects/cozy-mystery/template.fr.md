---
template: book
name: 'Cosy mystery'
description: 'Un enquêteur amateur, un village et ses habitués qui reviennent dans chaque livre, et un crime résolu sans violence.'
genre: cozy-mystery
start: beats
subtemplates:
  chapters: [reveal-chapter]
  scenes: [the-body, questioning, the-clue, the-red-herring, the-accusation, the-reveal]
  entries: [detective, suspect, victim, witness, clue]
  notes: [the-town, the-crime, crime-timeline, loose-ends]
defaults:
  scene: null
  entry:
    secret: clue
  role:
    lead: detective
steps:
  - id: town
    title: 'Le village'
    description: 'Le lieu où les lecteurs reviendront, livre après livre.'
    tip: 'Le village, c’est la série. Donnez-lui quelques habitués aux habitudes sur lesquelles le lecteur peut compter, et une querelle que personne n’a réglée.'
  - id: sleuth
    title: 'Qui mène l’enquête'
    description: 'Un amateur avec un métier, et une raison de s’en mêler.'
    tip: 'Le métier est sa méthode : une boulangère entend tout au comptoir, un bibliothécaire sait qui a emprunté quoi.'
  - id: crime
    title: 'Le crime'
    description: 'Ce qui s’est vraiment passé, écrit avant les indices. Il arrive hors de la page.'
    tip: 'Tuez quelqu’un dont le village a une opinion. Le crime choque ; le corps n’est pas décrit.'
  - id: life
    title: 'La vie autour de l’enquête'
    description: 'Ce qui court sous l’énigme, et revient dans le livre suivant.'
    tip: 'Laissez la vie du village porter les indices : la fête, le concours de confitures, les ragots de la boutique.'
ask:
  - id: town
    step: town
    type: text
    question: 'Le village en une ligne'
    why: 'Elle va dans la note Le village, le lieu où chaque livre de la série revient.'
    placeholder: 'Un village de bord de mer où la boulangerie est la seule boutique ouverte après six heures.'
    into: note.the-town
  - id: detective
    step: sleuth
    type: name
    question: 'Qui mène l’enquête ?'
    called: 'la personne qui enquête'
    placeholder: 'Maguy Tréguer'
    into: cast.detective
  - id: day-job
    step: sleuth
    type: text
    question: 'Son métier'
    placeholder: 'Tient la boulangerie du port, et connaît la commande de chacun.'
    into: cast.detective.role
  - id: best-friend
    step: sleuth
    type: name
    question: 'La personne qui lui est la plus proche'
    called: 'la personne la plus proche'
    why: 'Quelqu’un qui aide, s’inquiète, et pose les questions que le ou la détective ne peut pas poser.'
    placeholder: 'Dédée'
    into: cast.best-friend
  - id: crime
    step: crime
    type: text
    question: 'Ce qui s’est passé, en une ligne'
    why: 'Elle va dans la note Le crime tel qu’il s’est passé, la vérité à laquelle se mesure chaque indice.'
    placeholder: 'Le nouveau conseiller municipal a été empoisonné au repas des moissons par la femme qu’il avait quittée.'
    into: note.the-crime
  - id: victim
    step: crime
    type: name
    question: 'La victime'
    called: 'la victime'
    placeholder: 'Monsieur Le Bihan'
    into: cast.victim
  - id: culprit
    step: crime
    type: name
    question: 'Le coupable'
    called: 'la personne coupable'
    placeholder: 'Lorna Kervella'
    into: cast.culprit
  - id: suspect-1
    step: crime
    type: name
    question: 'Celui ou celle que soupçonne la police'
    called: 'la personne suspectée'
    why: 'Quelqu’un dont l’innocence ne fait aucun doute pour le ou la détective : la raison de se mêler de l’enquête.'
    placeholder: 'Benoît Hamon'
    into: cast.suspect-1
  - id: romance
    step: life
    question: 'Une histoire d’amour en chemin ?'
    why: 'Beaucoup de séries cosy font durer une histoire d’amour de livre en livre. Ses cartes vont sur la ligne du village.'
    choices:
      - {
          id: none,
          label: 'Pas d’histoire d’amour',
          description: 'Le ou la détective, ses amis et le village.',
        }
      - id: slow
        label: 'Une histoire qui prend son temps'
        description: 'Une étincelle dans ce livre, rien de réglé à la fin.'
        cast:
          - { name: 'L’autre', template: love-interest, slot: cast.love-interest }
        beats:
          - {
              id: the-spark,
              name: 'Une étincelle',
              at: 28,
              lane: town,
              pov: cast.detective,
              text: '{{cast.detective}} et {{cast.love-interest}}, en désaccord sur l’affaire, et qui se remarquent.',
              trap: 'Une histoire d’amour qui arrête l’énigme. Faites-les se rencontrer autour d’un indice.',
            }
          - {
              id: closer,
              name: 'Plus près',
              at: 70,
              lane: town,
              pov: cast.detective,
              text: 'Un moment de proximité, interrompu par l’affaire.',
              trap: 'Tout régler maintenant. La série a besoin que la question reste ouverte.',
            }
  - id: love-interest
    step: life
    type: name
    question: 'L’amour en vue'
    called: 'l’amour en vue'
    placeholder: 'Loïc Penven'
    into: cast.love-interest
---
