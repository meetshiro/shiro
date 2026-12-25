---
template: book
name: 'Horreur'
description: 'L’angoisse avant le monstre : les règles de la menace, l’escalade à chaque acte, et le détail qui cloche.'
genre: horror
start: beats
subtemplates:
  scenes: [the-first-wrong-thing, the-warning, the-dread, the-monster-seen]
  entries: [place]
  notes: [threat-rules]
defaults:
  scene: null
  entry:
    place: place
steps:
  - id: rules
    title: 'Les règles'
    description: 'Ce qui hante le livre, qui il hante, et ce qu’il peut et ne peut pas faire.'
    tip: 'Écrivez les règles avant la première frayeur, et tenez-les. La peur naît des règles que le lecteur connaît à moitié ; l’angoisse, de celle qu’il n’a pas encore apprise.'
  - id: wrong
    title: 'Le premier détail qui cloche'
    description: 'Là où le mal commence, assez petit pour qu’on l’explique.'
    tip: 'Faites-le si petit qu’une personne raisonnable l’ignorerait. Le lecteur, lui, ne l’ignorera pas.'
  - id: dread
    title: 'L’angoisse'
    description: 'Comment monte la peur, et combien de temps le monstre reste hors de vue.'
    tip: 'Chaque page où le monstre reste invisible, le lecteur le construit pour vous, et en pire. Montrez-le tard, et montrez-en moins qu’on ne l’attend.'
  - id: reveal
    title: 'La révélation'
    description: 'Ce qu’il y a derrière, et l’indice qui y mène d’abord.'
    tip: 'La révélation doit expliquer les règles, pas dissiper la peur. Laissez une chose que personne ne peut expliquer.'
  - id: ending
    title: 'Fin et longueur'
    tip: 'Les lecteurs d’horreur pardonnent une fin sombre, jamais une fin facile. Ce qui survit doit l’avoir payé.'
ask:
  - id: premise
    step: rules
    type: text
    question: 'L’histoire en une ligne'
    why: 'Elle va sur la note de prémisse du livre : la ligne à relire quand une scène oublie de faire peur.'
    placeholder: 'Une infirmière de nuit prend un poste dans une maison où toutes les horloges s’arrêtent à la même minute.'
    into: note.premise
  - id: lead
    step: rules
    type: name
    question: 'À qui cela arrive'
    called: 'le personnage principal'
    placeholder: 'Ada'
    into: cast.lead
  - id: threat
    step: rules
    type: name
    question: 'Ce qui les hante'
    called: 'la menace'
    placeholder: 'Le Locataire'
    into: cast.threat
  - id: rules
    step: rules
    type: text
    question: 'Ce qu’il peut et ne peut pas faire'
    why: 'Cela va sur la note Les règles. Les lecteurs pardonnent tout à un monstre, sauf de trahir ses propres règles.'
    placeholder: 'Il n’entre que là où on l’a invité, et il se souvient de chaque invitation.'
    into: note.threat-rules
  - id: wrong
    step: wrong
    question: 'Où commence le mal ?'
    why: 'Cela fixe la carte du premier détail qui cloche, et le genre d’horreur qu’est le livre.'
    choices:
      - id: place
        label: 'Dans le lieu'
        description: 'Une maison, une route, une ville : quelque chose y a bougé.'
        beats:
          - {
              id: first-wrong-thing,
              name: 'Le premier détail qui cloche',
              at: 5,
              lane: threat,
              template: the-first-wrong-thing,
              promise: true,
              text: 'Quelque chose cloche dans le lieu : déplacé, ouvert, là alors qu’il n’y était pas.',
              expect: 'Le malaise avant la peur : une petite chose, sentie, puis expliquée.',
              trap: 'Une porte qui claque. Trop fort, trop tôt.',
              pivot: 'Qu’ils remettent les choses en ordre, et les retrouvent dérangées le lendemain.',
            }
      - id: someone
        label: 'Chez quelqu’un'
        description: 'Un proche dit ou fait une chose qui ne lui ressemble pas.'
        beats:
          - {
              id: first-wrong-thing,
              name: 'Le premier détail qui cloche',
              at: 5,
              lane: threat,
              template: the-first-wrong-thing,
              promise: true,
              text: 'Un proche fait une chose qui ne lui ressemble pas, et ne s’en souvient pas.',
              expect: 'Le malaise avant la peur : une petite chose, sentie, puis expliquée.',
              trap: 'Quelqu’un de visiblement possédé. Gardez le doute permis.',
              pivot: 'Que ce soit un geste tendre, fait de travers.',
            }
      - id: world
        label: 'Dans le monde'
        description: 'Les bêtes, le temps, les nouvelles : tout un peu de travers à la fois.'
        beats:
          - {
              id: first-wrong-thing,
              name: 'Le premier détail qui cloche',
              at: 5,
              lane: threat,
              template: the-first-wrong-thing,
              promise: true,
              text: 'Tout est un peu de travers à la fois : les oiseaux, la marée, les voisins.',
              expect: 'Le malaise avant la peur : une petite chose, sentie, puis expliquée.',
              trap: 'Dire que le monde a changé. Montrez la seule chose dont personne ne parle.',
              pivot: 'Qu’un enfant ou un animal le remarque en premier.',
            }
      - id: mind
        label: 'En eux'
        description: 'Du temps perdu, un souvenir qui ne colle pas : ils ne peuvent plus se fier à eux-mêmes.'
        beats:
          - {
              id: first-wrong-thing,
              name: 'Le premier détail qui cloche',
              at: 5,
              lane: threat,
              template: the-first-wrong-thing,
              promise: true,
              text: 'Un trou dans leur propre journée : du temps perdu, ou un souvenir qui ne colle pas.',
              expect: 'Le malaise avant la peur : une petite chose, sentie, puis expliquée.',
              trap: 'Dire qu’on ne peut pas leur faire confiance. Montrez le trou, et que le lecteur doute avec eux.',
              pivot: 'Que quelqu’un d’autre s’en souvienne autrement.',
            }
  - id: dread
    step: dread
    question: 'Comment monte l’angoisse ?'
    why: 'Cela fixe jusqu’où monte la ligne de l’angoisse sur la courbe ci-dessous, et quand le monstre apparaît. Faites-le glisser plus loin : plus il reste hors de vue, pire c’est.'
    default: creeping
    choices:
      - id: quiet
        label: 'Sourde'
        description: 'Le malaise et le doute ; la menace ne sera peut-être jamais vue en entier.'
        moves: { monster-seen: 86 }
      - id: creeping
        label: 'Rampante'
        description: 'Une lente montée, puis l’horreur frappe, et frappe encore.'
      - id: relentless
        label: 'Implacable'
        description: 'La peur dès les premiers chapitres, et des corps sur la page.'
        moves: { monster-seen: 60 }
        beats:
          - {
              id: first-death,
              name: 'Le premier mort',
              at: 33,
              lane: threat,
              text: 'Quelqu’un meurt, et la menace est réelle.',
              expect: 'La preuve, tôt, que personne n’est à l’abri.',
              trap: 'La mort de quelqu’un que le lecteur n’a jamais rencontré. Prenez quelqu’un qu’il commençait à aimer.',
              pivot: 'Que cela arrive en plein jour.',
            }
  - id: reveal
    step: reveal
    question: 'Qu’y a-t-il derrière ?'
    why: 'Cela ajoute deux cartes sur la ligne de ce qui s’est passé avant : une trace plantée tôt, et la révélation qui la paie.'
    choices:
      - id: past
        label: 'Une chose faite il y a longtemps'
        description: 'Un crime, un enterrement, une promesse trahie, en ce lieu.'
        beats:
          - {
              id: trace,
              name: 'Une trace de ce qui s’est passé',
              at: 35,
              lane: past,
              text: 'Une photo, une tombe, un nom rayé : le passé affleure, et personne ne pose de question.',
              trap: 'Un indice qui s’explique tout seul. Qu’il ne veuille encore rien dire.',
            }
          - {
              id: the-reveal,
              beat: 'Second nœud dramatique',
              name: 'Ce qui s’est passé ici',
              at: 75,
              lane: past,
              promise: true,
              text: 'Le vieux crime ressort, et les règles ont enfin un sens.',
              expect: 'La vérité qui explique les règles, et rend tout pire.',
              trap: 'Dissiper la peur à force d’explications. Répondez au pourquoi, laissez le quoi.',
              pivot: 'Qu’ils la trouvent de leur propre main, ou dans leur propre famille.',
            }
      - id: them
        label: 'Une chose qu’ils ont faite'
        description: 'Le protagoniste l’a apportée dans ses bagages, et le cache depuis le début.'
        beats:
          - {
              id: trace,
              name: 'Ce dont ils ne parlent pas',
              at: 35,
              lane: past,
              text: 'Le protagoniste change de sujet, et le lecteur le remarque.',
              trap: 'Cacher la chose au lecteur par un tour de passe-passe. Cachez-la comme le protagoniste la cache.',
            }
          - {
              id: the-reveal,
              beat: 'Second nœud dramatique',
              name: 'Ce qu’ils ont fait',
              at: 75,
              lane: past,
              promise: true,
              text: 'Le secret du protagoniste éclate : c’est lui qui l’a amenée ici.',
              expect: 'La vérité qui explique les règles, et rend tout pire.',
              trap: 'Un secret qui en fait quelqu’un d’autre. Ce doit être la personne que l’on connaissait, vue en entier.',
              pivot: 'Que ce soit la menace qui le raconte.',
            }
      - id: chosen
        label: 'Ils ont été choisis'
        description: 'Elle les voulait depuis le début, pour une raison qu’ils vont détester.'
        beats:
          - {
              id: trace,
              name: 'Pourquoi eux',
              at: 35,
              lane: past,
              text: 'Un signe qu’elle est venue pour eux en particulier, pris pour un hasard.',
              trap: 'La prophétie. Restez petit et humain : un nom, une date, une ressemblance.',
            }
          - {
              id: the-reveal,
              beat: 'Second nœud dramatique',
              name: 'Pourquoi elle est venue pour eux',
              at: 75,
              lane: past,
              promise: true,
              text: 'Ils apprennent ce qu’elle voulait depuis le début, et détestent la raison.',
              expect: 'La vérité qui explique les règles, et rend tout pire.',
              trap: 'Une raison qui les rend exceptionnels. Qu’elle les rende coupables, ou simplement malchanceux.',
              pivot: 'Que la raison soit une chose qu’ils aiment.',
            }
      - id: none
        label: 'Rien ne l’explique'
        description: 'Ni raison ni remède : l’horreur de ce qui n’a pas de sens.'
        beats:
          - {
              id: trace,
              name: 'Une théorie',
              at: 35,
              lane: past,
              text: 'Quelqu’un propose une explication, et elle colle presque.',
              trap: 'Une théorie que le lecteur rejette aussitôt. Ce doit être celle qu’il espérait.',
            }
          - {
              id: the-reveal,
              beat: 'Second nœud dramatique',
              name: 'Pas de réponse',
              at: 75,
              lane: past,
              text: 'L’explication s’effondre : on ne peut pas la comprendre, seulement y survivre.',
              expect: 'Le sol qui se dérobe : la seule chose à laquelle ils pouvaient se tenir était fausse.',
              trap: 'Un haussement d’épaules. L’absence de réponse doit leur coûter quelque chose.',
              pivot: 'Que la théorie marche une fois, puis plus jamais.',
            }
  - id: ending
    step: ending
    question: 'Comment cela finit-il ?'
    why: 'Cela fixe la dernière carte, et si le livre laisse un dernier détail qui cloche sur sa dernière page.'
    default: sting
    choices:
      - id: survive
        label: 'Ils s’en sortent'
        description: 'C’est fini, et ils ne sont plus ceux qu’ils étaient.'
        beats:
          - {
              id: daylight,
              beat: 'Dénouement',
              name: 'Le jour se lève',
              at: 97,
              lane: lead,
              text: 'Ce qui reste d’eux, et du lieu, quand c’est fini.',
              expect: 'Le soulagement, et le prix compté.',
              trap: 'Un retour à zéro. Ils ne peuvent plus être ceux de la première page.',
            }
      - id: sting
        label: 'Ce n’est pas fini'
        description: 'Ils s’en sortent, et la dernière page dit le contraire.'
        beats:
          - {
              id: daylight,
              beat: 'Dénouement',
              name: 'Le jour se lève',
              at: 97,
              lane: lead,
              text: 'Ce qui reste d’eux, et du lieu, quand cela semble fini.',
              expect: 'Le soulagement, et le prix compté.',
              trap: 'Un retour à zéro. Ils ne peuvent plus être ceux de la première page.',
            }
          - {
              id: last-wrong-thing,
              name: 'Un dernier détail qui cloche',
              at: 99,
              lane: threat,
              promise: true,
              text: 'Un dernier petit détail qui cloche : ce n’est pas fini.',
              expect: 'La pique finale que les lecteurs attendent, écho du premier détail qui cloche.',
              trap: 'Une pique qui défait la fin pour un sursaut facile. Elle doit vouloir dire quelque chose.',
            }
      - id: lost
        label: 'Elle gagne'
        description: 'Personne n’en sort, ou personne n’en sort entier.'
        beats:
          - {
              id: daylight,
              beat: 'Dénouement',
              name: 'Ce qu’elle laisse',
              at: 97,
              lane: threat,
              text: 'Elle a ce qu’elle voulait, et le lecteur en voit le prix.',
              expect: 'Une fin aussi sombre que le livre l’avait promis, pas plus.',
              trap: 'Un désespoir qui ne veut rien dire. Que la perte montre ce dont il était question.',
            }
---
