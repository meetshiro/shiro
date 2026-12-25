---
template: book
name: 'Young adult'
description: 'Un personnage principal de l’âge des lecteurs, un désir que les adultes refusent, le monde à affronter, et le premier choix fait sans demander la permission.'
fiction: true
audience: young-adult
structure: save-the-cat
scene_structure: goal-conflict-outcome
target: 70000
start: chapters
# Pas de genre : un roman young adult peut être une romance, une fantasy ou une énigme. Il apporte
# ce dont chacun a besoin : un personnage principal de l’âge de ses lecteurs, les adultes autour,
# et le premier choix fait sans demander la permission (docs/templates/README.md, “Built-ins”).
subtemplates:
  entries: [young-lead, adult-in-charge, best-friend]
  notes: [premise, adult-world, first-choice]
defaults:
  role:
    lead: young-lead
steps:
  - id: story
    title: 'L’histoire'
    description: 'Le livre en une ligne.'
    tip: 'Les jeunes lecteurs sentent tout de suite qu’on les prend de haut. Écrivez la ligne comme le personnage principal la dirait.'
  - id: lead
    title: 'Le personnage principal'
    description: 'Son âge, et son désir.'
    tip: 'Le personnage principal a l’âge des lecteurs, ou un peu plus. Son désir presse : le mois prochain, c’est une éternité.'
  - id: adults
    title: 'Le monde des adultes'
    description: 'Qui a le pouvoir, et la règle qui sera enfreinte.'
    tip: 'Dans ces livres, les meilleurs adultes ont raison sur quelque chose. Laissez le personnage principal se tromper d’une façon que le lecteur pardonne.'
  - id: choice
    title: 'Le premier choix'
    description: 'Le moment de choisir sans demander la permission.'
    tip: 'Les adultes peuvent aider, mais le choix qui conclut le livre revient au personnage principal. Personne ne vient à la rescousse au point culminant.'
  - id: shape
    title: 'Points de vue et longueur'
    tip: 'La première personne et la troisième personne rapprochée sont les voix qu’attendent ces lecteurs. Gardez la narration dans l’instant, pas dans le regard d’un adulte qui se souvient.'
ask:
  - id: premise
    step: story
    type: text
    question: 'L’histoire en une ligne'
    why: 'Elle va dans la note de prémisse : la ligne à relire quand un chapitre se perd.'
    placeholder: 'Une lycéenne de seize ans trouve les lettres que sa ville a été payée pour oublier, et n’a qu’un été pour les faire lire.'
    into: note.premise
  - id: lead
    step: lead
    type: name
    question: 'Le personnage principal'
    called: 'le personnage principal'
    into: cast.lead
  - id: age
    step: lead
    question: 'Quel âge a le personnage principal ?'
    why: 'On lit plus âgé que soi : un personnage de quinze ans se lit dès douze. L’âge fixe la longueur visée.'
    default: middle
    choices:
      - id: younger
        label: 'Treize ou quatorze ans'
        description: 'Les débuts du young adult : premières libertés, famille encore proche.'
        target: 55000
      - id: middle
        label: 'Quinze ou seize ans'
        description: 'Le cœur du young adult : les amis, les premières fois, des règles devenues trop étroites.'
        target: 70000
      - id: older
        label: 'Dix-sept ou dix-huit ans'
        description: 'Le young adult le plus âgé : quitter la maison est en vue, et le monde adulte aussi.'
        target: 80000
  - id: wants
    step: lead
    type: text
    question: 'Ce qui est désiré'
    placeholder: 'Partir au lycée de la ville, avec ou sans signature.'
    into: cast.lead.wants
  - id: power
    step: adults
    question: 'Qui a le pouvoir ?'
    why: 'Cela ajoute l’adulte qui décide à la distribution, avec des questions sur ses ambitions pour le personnage principal.'
    default: family
    choices:
      - id: family
        label: 'La famille'
        description: 'Un parent, un tuteur, une maison et ses règles.'
        cast:
          - { name: 'L’adulte de la maison', template: adult-in-charge, slot: cast.adult }
      - id: school
        label: 'L’école'
        description: 'Des professeurs, un entraîneur, un lieu qui note.'
        cast:
          - { name: 'L’adulte de l’école', template: adult-in-charge, slot: cast.adult }
      - id: community
        label: 'Une communauté'
        description: 'Une ville, une foi, une équipe : tout le monde se connaît.'
        cast:
          - { name: 'L’autorité de la communauté', template: adult-in-charge, slot: cast.adult }
      - id: society
        label: 'La société tout entière'
        description: 'Un État, un système, un monde fait pour tenir la jeunesse en rang.'
        cast:
          - { name: 'Le pouvoir', template: adult-in-charge, slot: cast.adult }
  - id: rule
    step: adults
    type: text
    question: 'La première règle enfreinte'
    placeholder: 'Ne jamais dépasser l’ancienne carrière après la tombée de la nuit.'
    into: note.adult-world
  - id: choice
    step: choice
    type: text
    question: 'Le premier choix fait sans permission'
    why: 'Il va dans la note du premier choix, à placer dans le livre une fois le plan là.'
    placeholder: 'Remettre les lettres au journal, pas à la famille.'
    into: note.first-choice
  - id: pov
    step: shape
    question: 'Points de vue'
    default: one
    choices:
      - id: one
        label: 'Une seule voix'
      - id: two
        label: 'Deux voix, en alternance'
        cast:
          - { name: 'Seconde voix', template: young-lead, role: lead, slot: cast.lead-2 }
        pov: [cast.lead, cast.lead-2]
      - id: several
        label: 'Plusieurs voix'
---
