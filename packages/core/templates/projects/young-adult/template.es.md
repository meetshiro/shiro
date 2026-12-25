---
template: book
name: 'Juvenil'
description: 'Un protagonista adolescente que quiere algo que los adultos no le darán, el mundo contra el que choca y la primera decisión que es solo suya.'
fiction: true
audience: young-adult
structure: save-the-cat
scene_structure: goal-conflict-outcome
target: 70000
start: chapters
# Sin género: un libro juvenil puede ser un romance, una fantasía o un misterio. Lo que aporta es lo
# que necesitan todos ellos: un protagonista de la edad de sus lectores, los adultos que lo rodean y
# el momento en que el protagonista elige solo por primera vez (docs/templates/README.md,
# “Built-ins”).
subtemplates:
  entries: [young-lead, adult-in-charge, best-friend]
  notes: [premise, adult-world, first-choice]
defaults:
  role:
    lead: young-lead
steps:
  - id: story
    title: 'La historia'
    description: 'El libro en una línea.'
    tip: 'Los lectores jóvenes notan enseguida cuando un libro les habla desde arriba. Escribe la línea como la diría el protagonista.'
  - id: lead
    title: 'El protagonista'
    description: 'Qué edad tiene, y qué quiere.'
    tip: 'El protagonista tiene la edad de los lectores o un poco más. Su deseo es urgente ahora: el mes que viene queda a una vida de distancia.'
  - id: adults
    title: 'El mundo adulto'
    description: 'Quién tiene poder sobre él, y la norma que romperá.'
    tip: 'Los mejores adultos de estos libros tienen razón en algo. Deja que el protagonista se equivoque de formas que el lector perdone.'
  - id: choice
    title: 'La primera decisión'
    description: 'El momento en que decide por sí mismo, sin preguntar.'
    tip: 'Los adultos pueden ayudar, pero el protagonista debe tomar la decisión que cierra el libro. Nadie lo salva en el clímax.'
  - id: shape
    title: 'Puntos de vista y extensión'
    tip: 'La primera persona y la tercera cercana son las voces que esperan estos lectores. Mantén al narrador dentro del momento, sin mirar atrás desde la edad adulta.'
ask:
  - id: premise
    step: story
    type: text
    question: 'La historia en una línea'
    why: 'Va en la nota de premisa del libro: la línea a la que volver cuando un capítulo pierde el rumbo.'
    placeholder: 'Una chica de dieciséis años encuentra las cartas que a su pueblo le pagaron por olvidar, y tiene un verano para conseguir que alguien las lea.'
    into: note.premise
  - id: lead
    step: lead
    type: name
    question: 'El protagonista'
    called: 'el protagonista'
    into: cast.lead
  - id: age
    step: lead
    question: '¿Qué edad tiene el protagonista?'
    why: 'Los lectores leen hacia arriba: a un protagonista de quince años se le lee desde los doce. Fija la extensión a la que apunta el libro.'
    default: middle
    choices:
      - id: younger
        label: 'Trece o catorce'
        description: 'Juvenil temprano: primeras libertades, la familia aún cerca.'
        target: 55000
      - id: middle
        label: 'Quince o dieciséis'
        description: 'El corazón de lo juvenil: amigos, primeras veces y normas que ya no encajan.'
        target: 70000
      - id: older
        label: 'Diecisiete o dieciocho'
        description: 'Juvenil mayor: irse de casa está a la vista, y el mundo adulto también.'
        target: 80000
  - id: wants
    step: lead
    type: text
    question: 'Lo que quiere'
    placeholder: 'Irse al instituto de la ciudad, con firma o sin ella.'
    into: cast.lead.wants
  - id: power
    step: adults
    question: '¿Quién tiene poder sobre él?'
    why: 'Añade el adulto al mando a los personajes, con preguntas sobre lo que quiere para el protagonista.'
    default: family
    choices:
      - id: family
        label: 'La familia'
        description: 'Un padre o una madre, un tutor, una casa con sus normas.'
        cast:
          - { name: 'Un padre o una madre', template: adult-in-charge, slot: cast.adult }
      - id: school
        label: 'El colegio'
        description: 'Profesores, una entrenadora, un lugar que lo califica.'
        cast:
          - { name: 'Una profesora', template: adult-in-charge, slot: cast.adult }
      - id: community
        label: 'Una comunidad'
        description: 'Un pueblo, una fe, un equipo: todos lo conocen.'
        cast:
          - { name: 'Un anciano', template: adult-in-charge, slot: cast.adult }
      - id: society
        label: 'Toda la sociedad'
        description: 'Un Estado, un sistema, un mundo construido para mantenerlo a raya.'
        cast:
          - { name: 'Los poderosos', template: adult-in-charge, slot: cast.adult }
  - id: rule
    step: adults
    type: text
    question: 'La norma que rompe primero'
    placeholder: 'No pasar nunca de la vieja cantera cuando ha anochecido.'
    into: note.adult-world
  - id: choice
    step: choice
    type: text
    question: 'La primera decisión que es solo suya'
    why: 'Va en la nota de la primera decisión, para situarla en el libro cuando el esquema esté hecho.'
    placeholder: 'Darle las cartas al periódico, no a la familia.'
    into: note.first-choice
  - id: pov
    step: shape
    question: 'Puntos de vista'
    default: one
    choices:
      - id: one
        label: 'Un narrador'
      - id: two
        label: 'Dos narradores, por turnos'
        cast:
          - { name: 'Segundo narrador', template: young-lead, role: lead, slot: cast.lead-2 }
        pov: [cast.lead, cast.lead-2]
      - id: several
        label: 'Varios'
---
