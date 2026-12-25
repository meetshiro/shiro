---
template: book
name: 'Polar'
description: 'Le crime écrit d’abord, un enquêteur, des suspects avec mobile et alibi, et des indices que le lecteur voit avant la révélation.'
genre: mystery
start: beats
subtemplates:
  chapters: [reveal-chapter]
  scenes: [the-body, questioning, the-clue, the-red-herring, the-accusation, the-reveal]
  entries: [detective, suspect, victim, witness, clue]
  notes: [the-crime, crime-timeline, loose-ends]
defaults:
  scene: null
  entry:
    secret: clue
  role:
    lead: detective
steps:
  - id: crime
    title: 'Le crime tel qu’il s’est passé'
    description: 'Écrivez la solution d’abord. Le reste du livre la cache, puis la rend.'
    tip: 'Sachez qui, comment et pourquoi avant le premier indice. Un polar s’écrit à l’envers : la révélation décide de ce qui va dans le premier chapitre.'
  - id: detective
    title: 'Le ou la détective'
    description: 'Qui trouve la solution, et pourquoi cette affaire est la sienne.'
    tip: 'Donnez à l’enquêteur un angle mort dont le coupable peut se servir. Les meilleurs se trompent une fois, pour une raison qui leur appartient.'
  - id: suspects
    title: 'Les suspects'
    description: 'Tous ceux qui auraient pu le faire, le coupable parmi eux.'
    tip: 'Chaque suspect a besoin d’un mobile, d’une occasion et d’un secret qui n’est pas le crime. C’est le secret qui le fait mentir.'
  - id: clues
    title: 'Indices et fausses pistes'
    description: 'Ce que l’on montre au lecteur, et ce qui l’égare.'
    tip: 'Jouez franc-jeu : chaque indice dont se sert la révélation est sur la page avant elle. Cachez un indice à côté de quelque chose de plus voyant, jamais en le taisant.'
  - id: shape
    title: 'Points de vue et longueur'
    tip: 'Gardez le lecteur aussi près de la solution que l’enquêteur, jamais plus près. Dans les chapitres du coupable, le lecteur sait qui ; gardez pour la fin le comment, ou le pourquoi.'
ask:
  - id: crime
    step: crime
    type: text
    question: 'Ce qui s’est passé, en une ligne'
    why: 'Elle va dans la note Le crime tel qu’il s’est passé, la vérité à laquelle se mesurent chaque indice et chaque mensonge.'
    placeholder: 'La pharmacienne a empoisonné le thé de son frère pour l’empêcher de vendre la ferme.'
    into: note.the-crime
  - id: victim
    step: crime
    type: name
    question: 'La victime'
    called: 'la victime'
    placeholder: 'Arthur Penhaleu'
    into: cast.victim
  - id: culprit
    step: crime
    type: name
    question: 'Le coupable'
    called: 'la personne coupable'
    placeholder: 'Ruth Penhaleu'
    into: cast.culprit
  - id: motive
    step: crime
    type: text
    question: 'Pourquoi ce personnage l’a fait'
    placeholder: 'La ferme était tout ce qui lui restait de leur mère.'
    into: cast.culprit.motive
  - id: detective
    step: detective
    type: name
    question: 'Le ou la détective'
    called: 'la personne qui enquête'
    placeholder: 'Commissaire Le Goff'
    into: cast.detective
  - id: stake
    step: detective
    type: text
    question: 'Pourquoi cette affaire compte pour ce personnage'
    placeholder: 'Elle a grandi à deux champs de là, et connaissait la victime enfant.'
    into: cast.detective.stake
  - id: method
    step: detective
    type: text
    question: 'Comment ce personnage trouve la vérité'
    placeholder: 'Elle écoute les ragots que personne d’autre au commissariat ne prend au sérieux.'
    into: cast.detective.method
  - id: suspects
    step: suspects
    question: 'Suspects'
    why: 'Le coupable est l’un d’eux. Chaque suspect passe l’interrogatoire sur la ligne de l’enquête.'
    choices:
      - id: three
        label: 'Trois'
        description: 'Un cercle serré : le coupable et deux autres.'
      - id: five
        label: 'Cinq'
        description: 'Une maison de campagne, un village, un train : plus de monde où se cacher.'
        cast:
          - { name: 'Suspect 3', template: suspect, slot: cast.suspect-3 }
          - { name: 'Suspect 4', template: suspect, slot: cast.suspect-4 }
        beats:
          - {
              id: questioning-suspect-3,
              name: 'L’interrogatoire de {{cast.suspect-3}}',
              at: 46,
              lane: investigation,
              template: questioning,
              answers: { who: suspect-3 },
              text: 'Ce que cache {{cast.suspect-3}}, et pourquoi cela ressemble à de la culpabilité.',
            }
          - {
              id: questioning-suspect-4,
              name: 'L’interrogatoire de {{cast.suspect-4}}',
              at: 52,
              lane: investigation,
              template: questioning,
              answers: { who: suspect-4 },
              text: 'Ce que cache {{cast.suspect-4}}, et pourquoi cela ressemble à de la culpabilité.',
            }
  - id: suspect-1
    step: suspects
    type: name
    question: 'Suspect 1'
    called: 'la première personne suspecte'
    placeholder: 'Docteur Lebris'
    into: cast.suspect-1
  - id: suspect-2
    step: suspects
    type: name
    question: 'Suspect 2'
    called: 'la deuxième personne suspecte'
    placeholder: 'Jean Tulle'
    into: cast.suspect-2
  - id: clue
    step: clues
    type: text
    question: 'Le premier indice'
    why: 'Il va sur la fiche de l’indice, un Secret, pour que le livre suive qui le voit, et quand.'
    placeholder: 'Deux tasses sur l’égouttoir, dont une rincée.'
    into: cast.clue-1.statement
  - id: second-crime
    step: clues
    question: 'Un second crime ?'
    why: 'Un second mort au milieu du livre ruine la première théorie de l’enquêteur, et fait monter l’enjeu.'
    choices:
      - { id: none, label: 'Un seul crime', description: 'Tout le livre sur une seule mort.' }
      - id: second
        label: 'Un second corps'
        description: 'Quelqu’un qui en savait trop, à mi-chemin.'
        beats:
          - {
              id: second-body,
              name: 'Le second corps',
              at: 50,
              lane: culprit,
              template: the-body,
              promise: true,
              text: 'Le coupable tue encore, pour rester caché, et la première théorie meurt avec la victime.',
              expect: 'Une mort qui change le sens de la première.',
              trap: 'Un second corps pour le choc seulement. Il doit mener ailleurs.',
            }
  - id: pov
    step: shape
    question: 'Points de vue'
    why: 'Avec le point de vue du coupable, le lecteur sait qui l’a fait, et lit pour le voir pris.'
    choices:
      - id: one
        label: 'Un'
        description: 'Celui de l’enquêteur, ou d’un proche à ses côtés.'
      - id: two
        label: 'Détective et coupable'
        pov: [cast.detective, cast.culprit]
        beats:
          - {
              id: culprit-after,
              name: '{{cast.culprit}}, après',
              at: 6,
              lane: culprit,
              pov: cast.culprit,
              text: 'Dans la solitude, face à son acte, le coupable compte ce qui pourrait tout révéler.',
              trap: 'Tout dire au lecteur. Gardez le comment, ou le pourquoi, pour la révélation.',
            }
          - {
              id: culprit-watching,
              name: '{{cast.culprit}} surveille l’enquête',
              at: 62,
              lane: culprit,
              pov: cast.culprit,
              text: 'Le coupable voit l’enquêteur approcher, et décide comment réagir.',
            }
      - id: several
        label: 'Plusieurs'
---
