---
template: book
name: 'Thriller'
description: 'Un compte à rebours, un adversaire avec son propre plan, et des enjeux qui montent à chaque acte.'
genre: thriller
start: beats
subtemplates:
  chapters: [countdown-chapter]
  scenes: [the-attack, the-clock, the-chase, the-twist, the-showdown]
  notes: [the-stakes]
defaults:
  scene: null
steps:
  - id: threat
    title: 'La menace'
    description: 'Le livre en une ligne, et qui se cache derrière ce qui arrive.'
    tip: 'Partez de ce que veut l’adversaire et de ce qui se passe en cas de succès. Le héros vient après : la seule personne qui ne peut pas détourner les yeux.'
  - id: clock
    title: 'Le compte à rebours'
    description: 'Combien de temps avant que cela arrive, et ce qui est perdu si cela arrive.'
    tip: 'Le lecteur doit toujours savoir combien de temps il reste. Dites-le sur la page, puis reprenez-en un peu.'
  - id: hero
    title: 'Le héros'
    description: 'Qui se met en travers, et qui se tient à ses côtés.'
    tip: 'Donnez au héros le seul talent dont cette menace a besoin, et la seule peur qu’elle saura trouver.'
  - id: twist
    title: 'Le retournement'
    description: 'Ce que le lecteur a mal compris, et où le livre le lui montre loyalement.'
    tip: 'Un retournement ne vaut que par son indice. Plantez-le bien en vue, dans une scène occupée à autre chose.'
  - id: shape
    title: 'Points de vue et longueur'
    tip: 'Des chapitres courts font entendre le compte à rebours. Finissez chacun avec moins de temps, ou moins d’espoir, qu’au début.'
ask:
  - id: premise
    step: threat
    type: text
    question: 'L’histoire en une ligne'
    why: 'Elle va sur la note de prémisse du livre : la ligne à relire quand un chapitre perd son rythme.'
    placeholder: 'Une négociatrice a jusqu’à l’aube pour trouver la bombe qu’a fabriquée son propre frère.'
    into: note.premise
  - id: villain
    step: threat
    type: name
    question: 'L’adversaire'
    called: 'l’adversaire'
    placeholder: 'Le Greffier'
    into: cast.antagonist
  - id: villain-wants
    step: threat
    type: text
    question: 'Ce que veut l’adversaire'
    why: 'Un adversaire qui a raison sur un point fait deux fois plus peur. Cela va sur sa page, dans le Carnet.'
    placeholder: 'Faire payer à la ville l’incendie qu’elle a étouffé.'
    into: cast.antagonist.wants
  - id: clock
    step: clock
    question: 'Combien de temps dure le compte à rebours ?'
    why: 'Il ajoute les quatre cartes du compte à rebours, sur leur propre ligne, chacune disant le temps qui reste. Faites-les glisser le long du livre, plus bas.'
    default: days
    choices:
      - id: hours
        label: 'Des heures'
        description: 'Une nuit, une journée : tout le livre d’une seule traite.'
        example: 'À l’aube, les otages du ferry commencent à mourir.'
        beats:
          - {
              id: clock-start,
              name: 'Le compte à rebours commence',
              at: 14,
              lane: clock,
              template: the-clock,
              text: 'L’échéance est posée, à voix haute : ce qui arrive, et quand, si personne ne l’arrête.',
              expect: 'Une heure que le lecteur peut décompter.',
              trap: 'Une échéance floue. « Bientôt » n’est pas un compte à rebours.',
              pivot: 'Que l’adversaire la fixe en personne, face au héros.',
            }
          - {
              id: clock-half,
              name: 'Plus que six heures',
              at: 40,
              lane: clock,
              template: the-clock,
              text: 'La moitié du temps est passée, et le héros est plus loin du but qu’au départ.',
              expect: 'Le décompte, redit, et ce qu’ont coûté les heures perdues.',
              trap: 'Oublier le compte à rebours pendant des chapitres. Le lecteur doit sentir chaque heure.',
              pivot: 'Qu’une horloge dans la pièce le dise, pas un personnage.',
            }
          - {
              id: clock-late,
              name: 'Plus qu’une heure',
              at: 64,
              lane: clock,
              template: the-clock,
              text: 'L’échéance se rapproche d’un coup : le temps sur lequel ils comptaient a disparu.',
              expect: 'Le compte à rebours saute, et tous les plans doivent changer.',
              trap: 'Un saut sorti de nulle part. Que l’adversaire le provoque, ou une erreur du héros.',
              pivot: 'Que la dernière victoire du héros soit ce qui l’a avancée.',
            }
          - {
              id: clock-last,
              name: 'Les dernières minutes',
              at: 88,
              lane: clock,
              template: the-clock,
              promise: true,
              text: 'Les dernières minutes, presque en temps réel.',
              expect: 'Le décompte à la seconde, et le héros qui arrive sans une seconde d’avance.',
              trap: 'Battre le compte à rebours avec du temps en trop.',
              pivot: 'Alternez entre l’horloge et le héros jusqu’à ce qu’ils se rejoignent.',
            }
      - id: days
        label: 'Des jours'
        description: 'Quelques jours et quelques nuits, chacun plus court que le précédent.'
        example: 'Soixante-douze heures avant que le virus soit libéré au sommet.'
        beats:
          - {
              id: clock-start,
              name: 'Le compte à rebours commence',
              at: 14,
              lane: clock,
              template: the-clock,
              text: 'L’échéance est posée, à voix haute : ce qui arrive, et quand, si personne ne l’arrête.',
              expect: 'Une heure que le lecteur peut décompter.',
              trap: 'Une échéance floue. « Bientôt » n’est pas un compte à rebours.',
              pivot: 'Que l’adversaire la fixe en personne, face au héros.',
            }
          - {
              id: clock-half,
              name: 'Plus que deux jours',
              at: 40,
              lane: clock,
              template: the-clock,
              text: 'La moitié du temps est passée, et le héros est plus loin du but qu’au départ.',
              expect: 'Le décompte, redit, et ce qu’a coûté la journée perdue.',
              trap: 'Oublier le compte à rebours pendant des chapitres. Ouvrez un chapitre sur l’heure.',
              pivot: 'Qu’une nuit passe sur la page, et que le héros ne dorme pas.',
            }
          - {
              id: clock-late,
              name: 'Le dernier jour',
              at: 64,
              lane: clock,
              template: the-clock,
              text: 'L’échéance se rapproche d’un coup : le temps sur lequel ils comptaient a disparu.',
              expect: 'Le compte à rebours saute, et tous les plans doivent changer.',
              trap: 'Un saut sorti de nulle part. Que l’adversaire le provoque, ou une erreur du héros.',
              pivot: 'Que la dernière victoire du héros soit ce qui l’a avancée.',
            }
          - {
              id: clock-last,
              name: 'La dernière heure',
              at: 88,
              lane: clock,
              template: the-clock,
              promise: true,
              text: 'La dernière heure, presque en temps réel.',
              expect: 'Le décompte à la minute, et le héros qui arrive sans une seconde d’avance.',
              trap: 'Battre le compte à rebours avec du temps en trop.',
              pivot: 'Alternez entre l’horloge et le héros jusqu’à ce qu’ils se rejoignent.',
            }
      - id: weeks
        label: 'Des semaines'
        description: 'Une mèche plus lente : le procès, l’élection, la date du lancement.'
        example: 'Le procès s’ouvre dans trois semaines, et le seul témoin a disparu.'
        beats:
          - {
              id: clock-start,
              name: 'Le compte à rebours commence',
              at: 14,
              lane: clock,
              template: the-clock,
              text: 'L’échéance est posée, à voix haute : ce qui arrive, et quand, si personne ne l’arrête.',
              expect: 'Une date que le lecteur peut décompter.',
              trap: 'Une date si lointaine que personne ne la sent. Que la première semaine coûte quelque chose.',
              pivot: 'Que l’adversaire la fixe en personne, face au héros.',
            }
          - {
              id: clock-half,
              name: 'Plus que deux semaines',
              at: 40,
              lane: clock,
              template: the-clock,
              text: 'Le temps file, et le héros est plus loin du but qu’au départ.',
              expect: 'La date, redite, et ce qu’a coûté la semaine perdue.',
              trap: 'Des jours qui passent hors champ sans rien coûter.',
              pivot: 'Mettez la date là où le héros la voit chaque matin.',
            }
          - {
              id: clock-late,
              name: 'Les derniers jours',
              at: 64,
              lane: clock,
              template: the-clock,
              text: 'L’échéance se rapproche d’un coup : le temps sur lequel ils comptaient a disparu.',
              expect: 'Le compte à rebours saute, et les semaines deviennent des jours.',
              trap: 'Un saut sorti de nulle part. Que l’adversaire le provoque, ou une erreur du héros.',
              pivot: 'Que la dernière victoire du héros soit ce qui l’a avancée.',
            }
          - {
              id: clock-last,
              name: 'Le dernier jour',
              at: 88,
              lane: clock,
              template: the-clock,
              promise: true,
              text: 'Le dernier jour, heure par heure.',
              expect: 'La mèche lente qui brûle jusqu’à l’heure, et le héros qui arrive sans une seconde d’avance.',
              trap: 'Battre le compte à rebours avec du temps en trop.',
              pivot: 'Comptez le dernier jour en heures, puis en minutes.',
            }
  - id: deadline
    step: clock
    type: text
    after: clock
    question: 'L’échéance en une ligne'
    placeholder: 'Soixante-douze heures avant que le virus soit libéré au sommet.'
    into: note.ticking-clock
  - id: stakes
    step: clock
    question: 'Qu’est-ce qui est en jeu ?'
    why: 'Cela fixe jusqu’où montent les enjeux sur la courbe ci-dessous, d’une marche à chaque carte du compte à rebours.'
    default: many
    choices:
      - id: someone
        label: 'Un être cher'
        description: 'Une seule vie, et c’est au héros de la perdre.'
        example: 'Son fils, si la rançon n’est pas payée dimanche.'
      - id: many
        label: 'Beaucoup de vies'
        description: 'Un immeuble, une ville, un avion plein d’inconnus.'
        example: 'Tous les passagers du métro à l’heure de pointe.'
        beats:
          - {
              id: make-it-personal,
              name: 'Que ce soit personnel',
              at: 45,
              lane: hero,
              text: 'La menace atteint quelqu’un que le héros aime : des inconnus, c’est trop pour qu’on les sente.',
              trap: 'Un héros qui sauve une ville sans jamais la regarder.',
            }
      - id: everyone
        label: 'Tout le monde'
        description: 'Un pays, le monde, l’ordre des choses.'
        example: 'L’élection, et le pays avec elle.'
        beats:
          - {
              id: make-it-personal,
              name: 'Que ce soit personnel',
              at: 45,
              lane: hero,
              text: 'La menace atteint quelqu’un que le héros aime : le monde, c’est trop grand pour qu’on le sente.',
              trap: 'Des enjeux si grands qu’ils deviennent abstraits. Montrez un visage.',
            }
  - id: stakes-line
    step: clock
    type: text
    after: stakes
    question: 'En une ligne'
    placeholder: 'Tous les passagers du métro à l’heure de pointe.'
    into: note.the-stakes
  - id: hero
    step: hero
    type: name
    question: 'Le héros'
    called: 'le personnage principal'
    placeholder: 'Ruth'
    into: cast.lead
  - id: hero-fears
    step: hero
    type: text
    question: 'Ce que le héros craint le plus'
    why: 'L’adversaire le trouvera. Cela va sur la page du héros, dans le Carnet.'
    placeholder: 'Arriver trop tard, encore une fois.'
    into: cast.lead.fears
  - id: ally
    step: hero
    type: name
    question: 'Qui l’aide'
    called: 'la personne alliée'
    placeholder: 'Sam'
    into: cast.ally
  - id: twist
    step: twist
    question: 'Quel est le retournement ?'
    why: 'Chacun ajoute deux cartes : l’indice, planté tôt et bien en vue, et le retournement qui le paie.'
    choices:
      - id: open
        label: 'Le livre me le dira'
        description: 'Un indice et un retournement à remplir quand le livre vous dira ce qu’ils sont.'
        beats:
          - {
              id: plant,
              name: 'L’indice bien en vue',
              at: 30,
              lane: hero,
              text: 'Quelque chose que le lecteur voit sans le peser, dans une scène occupée à autre chose.',
              expect: 'Le jeu loyal : à la relecture, il était là depuis le début.',
              trap: 'Un indice si voyant qu’on devine le retournement, ou si caché qu’il ressemble à une triche.',
            }
          - {
              id: twist,
              name: 'Le retournement',
              at: 70,
              lane: villain,
              template: the-twist,
              promise: true,
              text: 'Ce que le héros, et le lecteur, avaient mal compris depuis le début.',
              expect: 'Un virage qui change le passé, pas seulement la suite.',
              trap: 'Un retournement que le livre n’a jamais mérité.',
              pivot: 'Révélez-le par l’indice, pas par un aveu.',
            }
      - id: ally
        label: 'L’allié est l’ennemi'
        description: 'Celui ou celle qui aide travaille pour l’autre camp.'
        beats:
          - {
              id: plant,
              name: 'Une fausse note chez {{cast.ally}}',
              at: 30,
              lane: hero,
              text: 'Quelque chose que {{cast.ally}} dit ou sait, qui ne colle pas, montré puis oublié.',
              expect: 'Le jeu loyal : à la relecture, il était là depuis le début.',
              trap: 'Un allié trop serviable, trop tôt. Les lecteurs l’ont déjà vu.',
            }
          - {
              id: twist,
              name: '{{cast.ally}} était avec eux',
              at: 70,
              lane: villain,
              template: the-twist,
              promise: true,
              text: 'Celui en qui le héros avait confiance renseignait l’autre camp.',
              expect: 'Chaque scène avec {{cast.ally}} se lit autrement désormais.',
              trap: 'Un traître sans raison. Donnez-lui-en une que le lecteur approuve à moitié.',
              pivot: 'Que le héros le découvre en lui faisant confiance une dernière fois.',
            }
      - id: trap
        label: 'La victoire était le plan'
        description: 'La victoire du héros était ce que voulait l’adversaire depuis le début.'
        beats:
          - {
              id: plant,
              name: 'Trop facile',
              at: 45,
              lane: hero,
              text: 'Une étape qui se passe mieux qu’elle ne devrait, et un héros trop soulagé pour se demander pourquoi.',
              expect: 'Le jeu loyal : à la relecture, il était là depuis le début.',
              trap: 'Le montrer du doigt. Que le soulagement le cache.',
            }
          - {
              id: twist,
              name: 'C’était un piège',
              at: 70,
              lane: villain,
              template: the-twist,
              promise: true,
              text: 'La victoire était le plan de l’adversaire : le héros a fait le travail à sa place.',
              expect: 'Le point médian, retourné comme un gant.',
              trap: 'Un adversaire qui avait tout prévu. Laissez-lui une chose qui lui a échappé.',
              pivot: 'Que l’adversaire remercie le héros.',
            }
      - id: wrong
        label: 'La mauvaise cible'
        description: 'Le héros cherchait à arrêter la mauvaise chose.'
        beats:
          - {
              id: plant,
              name: 'Le détail qui ne colle pas',
              at: 30,
              lane: hero,
              text: 'Un fait qui n’entre dans aucune théorie, mis de côté pour plus tard.',
              expect: 'Le jeu loyal : à la relecture, il était là depuis le début.',
              trap: 'Un détail que personne n’aurait pu lire. Il doit pointer quelque part.',
            }
          - {
              id: twist,
              name: 'La vraie cible',
              at: 70,
              lane: villain,
              template: the-twist,
              promise: true,
              text: 'La menace n’a jamais été là où ils regardaient, et le compte à rebours servait autre chose.',
              expect: 'Tout ce que le héros a fait allait dans la mauvaise direction, et pourtant cela comptait.',
              trap: 'Jeter tout le livre à la poubelle. Que la fausse piste leur ait appris quelque chose.',
              pivot: 'Que le détail mis de côté soit la clé.',
            }
      - id: inside
        label: 'Le héros en fait partie'
        description: 'La menace remonte à quelque chose que le héros a fait, ou a été.'
        beats:
          - {
              id: plant,
              name: 'Un nom du passé',
              at: 30,
              lane: hero,
              text: 'Quelque chose du passé du héros refait surface, puis est écarté d’un geste.',
              expect: 'Le jeu loyal : à la relecture, il était là depuis le début.',
              trap: 'Un passé dont le lecteur n’a jamais entendu parler. Montrez-le avant qu’il compte.',
            }
          - {
              id: twist,
              name: 'Tout tournait autour de {{cast.lead}}',
              at: 70,
              lane: villain,
              template: the-twist,
              promise: true,
              text: 'La menace remonte au héros : une vieille affaire, une vieille erreur, un ancien soi.',
              expect: 'Le plan de l’adversaire visait le héros dès la première page.',
              trap: 'Tout ramener au héros et oublier les enjeux.',
              pivot: 'Que l’adversaire mette le héros face à ses propres actes, avec raison.',
            }
  - id: pov
    step: shape
    question: 'Points de vue'
    why: 'Avec le point de vue de l’adversaire, le lecteur sait ce que le héros ignore, et le redoute.'
    choices:
      - id: one
        label: 'Un'
      - id: two
        label: 'Protagoniste et antagoniste'
        pov: [cast.lead, cast.antagonist]
        beats:
          - {
              id: villain-inside,
              name: 'Dans la tête de {{cast.antagonist}}',
              at: 30,
              lane: villain,
              pov: cast.antagonist,
              text: 'Le plan vu de l’intérieur : ce que veut l’adversaire, et pourquoi cela lui paraît juste.',
              trap: 'Un adversaire qui explique son plan. Montrez un geste précis, et ce qu’il lui coûte.',
            }
          - {
              id: villain-learns,
              name: '{{cast.antagonist}} découvre {{cast.lead}}',
              at: 42,
              lane: villain,
              pov: cast.antagonist,
              text: 'L’autre camp apprend qui se met en travers, et change de plan.',
              trap: 'Un adversaire qui ne fait que réagir. Faites-lui jouer le meilleur coup.',
            }
          - {
              id: villain-ahead,
              name: '{{cast.antagonist}} gagne',
              at: 76,
              lane: villain,
              pov: cast.antagonist,
              text: 'L’adversaire au sommet, sans aucun doute sur la fin, et la seule chose qui lui échappe.',
              trap: 'Le triomphe bavard. Faites-lui garder son calme, et avoir un geste aimable pour quelqu’un.',
            }
      - id: several
        label: 'Plusieurs'
---
