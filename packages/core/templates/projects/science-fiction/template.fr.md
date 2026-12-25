---
template: book
name: 'Science-fiction'
description: 'Un « et si » et ses conséquences, une technologie et ses limites, et la société qu’elle façonne.'
genre: science-fiction
start: beats
subtemplates:
  chapters: [part-opener]
  scenes: [the-everyday-future, first-contact, the-cost-of-technology, the-discovery, the-battle]
  entries: [technology, faction]
  notes: [what-if]
defaults:
  scene: null
  entry:
    faction: faction
    technology: technology
steps:
  - id: what-if
    title: 'Et si'
    description: 'Le changement sur lequel ce monde est bâti.'
    tip: 'Changez une seule chose et suivez-la jusqu’au bout. Le lecteur pardonne une prémisse impossible ; il ne pardonne pas une conséquence que le livre a oubliée.'
  - id: technology
    title: 'La technologie et son prix'
    description: 'Ce qui rend le « et si » possible, ce qu’il ne peut pas faire, et qui le paie.'
    tip: 'Traitez la technologie comme un personnage qui a ses règles. Montrez-la à l’œuvre dans un moment ordinaire avant de la montrer dans un moment extraordinaire, et faites tomber son prix sur quelqu’un que le lecteur rencontre.'
  - id: world
    title: 'Le monde qu’elle change'
    description: 'Qui gouverne ce monde, qui profite du changement, et qui en est exclu.'
    tip: 'Une technologie change qui détient le pouvoir avant de changer quoi que ce soit d’autre. Demandez-vous qui se battrait pour la garder, et qui risquerait tout pour l’arrêter.'
  - id: lead
    title: 'Le protagoniste'
    description: 'Qui vit au cœur du changement, et pourquoi ce changement est son affaire.'
    tip: 'Placez le protagoniste près de la technologie : quelqu’un qui la fabrique, la vend, la surveille ou en paie le prix. Un protagoniste qui ne fait que regarder devient un guide touristique.'
  - id: shape
    title: 'Points de vue et longueur'
    tip: 'Le livre vient en deux parties, avant et après le point médian, là où le protagoniste cesse de subir le monde et commence à agir sur lui.'
ask:
  - id: what-if
    step: what-if
    type: text
    question: 'Ce qui est différent dans ce monde, en une ligne'
    why: 'Elle va dans la note Et si : le changement que chaque chapitre doit suivre jusqu’au bout.'
    placeholder: 'Les souvenirs se copient et se vendent, et les pauvres vendent les leurs pour manger.'
    into: note.what-if
  - id: technology
    step: technology
    type: name
    question: 'La technologie'
    called: 'la technologie'
    placeholder: 'Le robinet Léthé'
    into: cast.technology
  - id: does
    step: technology
    type: text
    question: 'Ce qu’elle fait'
    why: 'Elle va dans la fiche de la technologie, à côté de ses limites et de son prix : les règles que le livre respecte.'
    placeholder: 'Une aiguille derrière l’oreille copie un souvenir, et efface l’original.'
    into: cast.technology.rule
  - id: costs
    step: technology
    type: text
    question: 'Qui la paie'
    placeholder: 'Ceux qui vendent : chaque vente laisse un trou qu’ils ne savent pas nommer.'
    into: cast.technology.costs
  - id: society
    step: world
    type: name
    question: 'Qui détient le pouvoir'
    called: 'le pouvoir'
    placeholder: 'La Bourse'
    into: cast.society
  - id: keeps
    step: world
    type: text
    question: 'Ce que ce pouvoir veut garder'
    placeholder: 'Une ville qui a oublié chaque émeute au matin.'
    into: cast.society.purpose
  - id: contact
    step: world
    question: 'Quelqu’un, ou quelque chose, de non humain ?'
    why: 'Un premier contact est une promesse : le lecteur attendra la rencontre. La réponse ajoute la carte là où elle tombe.'
    choices:
      - { id: none, label: 'Non', description: 'L’histoire n’appartient qu’à nous.' }
      - id: alien
        label: 'Un extraterrestre'
        description: 'Un esprit venu d’ailleurs, avec ses propres raisons.'
        beats:
          - {
              id: first-contact,
              name: 'Le premier contact',
              at: 30,
              lane: plot,
              pov: cast.lead,
              template: first-contact,
              answers: { other: alien },
              promise: true,
              text: '{{cast.lead}} rencontre l’extraterrestre, et, de part et d’autre, personne ne comprend ce qu’on a trouvé.',
              expect: 'Une rencontre qui change ce que veut dire être humain dans ce livre.',
              trap: 'Un extraterrestre qui est un humain déguisé. Donnez-lui des désirs que le lecteur ne devine pas.',
            }
      - id: machine
        label: 'Un esprit machine'
        description: 'Une chose construite par nous, qui ne fait plus seulement ce pour quoi elle a été faite.'
        beats:
          - {
              id: first-contact,
              name: 'Le premier contact',
              at: 30,
              lane: plot,
              pov: cast.lead,
              template: first-contact,
              answers: { other: machine },
              promise: true,
              text: '{{cast.lead}} rencontre la machine comme quelqu’un, et non plus comme quelque chose.',
              expect: 'Une rencontre qui change ce que veut dire être humain dans ce livre.',
              trap: 'Une machine qui est un humain à la voix métallique. Donnez-lui des désirs que le lecteur ne devine pas.',
            }
  - id: lead
    step: lead
    type: name
    question: 'Le protagoniste'
    called: 'le personnage principal'
    placeholder: 'Inès Varga'
    into: cast.lead
  - id: wants
    step: lead
    type: text
    question: 'Son désir au départ'
    placeholder: 'Racheter le seul souvenir de sa mère, vendu à seize ans.'
    into: cast.lead.wants
  - id: antagonist
    step: lead
    type: name
    question: 'Qui se dresse contre le protagoniste'
    called: 'l’antagoniste'
    placeholder: 'La directrice Osei'
    into: cast.antagonist
  - id: believes
    step: lead
    type: text
    question: 'D’où ce personnage tire la certitude d’avoir raison'
    placeholder: 'L’oubli est une grâce. Une ville qui se souvient brûle.'
    into: cast.antagonist.believes
  - id: pov
    step: shape
    question: 'Points de vue'
    why: 'Avec le point de vue de l’antagoniste, le lecteur voit le monde d’en haut, et pourquoi il ne doit pas changer.'
    choices:
      - id: one
        label: 'Un'
        description: 'Celui du protagoniste, d’un bout à l’autre.'
      - id: two
        label: 'Protagoniste et antagoniste'
        pov: [cast.lead, cast.antagonist]
        beats:
          - {
              id: the-view-from-above,
              name: 'Vu d’en haut',
              at: 20,
              lane: world,
              pov: cast.antagonist,
              text: 'Le monde tel que le voient ceux qui le gouvernent, et pourquoi il doit rester tel qu’il est.',
              trap: 'Un antagoniste qui se sait dans son tort. Ce personnage croit protéger les gens.',
            }
          - {
              id: the-antagonist-moves,
              name: '{{cast.antagonist}} passe à l’action',
              at: 70,
              lane: plot,
              pov: cast.antagonist,
              text: 'L’antagoniste décide qu’il faut arrêter {{cast.lead}}, et en a les moyens.',
            }
      - id: several
        label: 'Plusieurs'
        description: 'Des vies à différents étages du même monde.'
  - id: languages
    step: shape
    question: 'Langues inventées'
    choices:
      - id: none
        label: 'Pas pour l’instant'
      - id: some
        label: 'Quelques-unes'
        extensions: [languages]
---
