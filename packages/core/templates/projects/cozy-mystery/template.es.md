---
template: book
name: 'Misterio cozy'
description: 'Una detective aficionada, un pueblo y sus habituales pensados para volver en cada libro, y un crimen resuelto sin sangre.'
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
    title: 'El pueblo'
    description: 'El lugar al que los lectores volverán, libro tras libro.'
    tip: 'El pueblo es la serie. Dale unos cuantos habituales con costumbres con las que el lector pueda contar, y una disputa que nadie ha zanjado.'
  - id: sleuth
    title: 'La detective'
    description: 'Una aficionada con un trabajo de día, y un motivo para entrometerse.'
    tip: 'El trabajo de día es el método de la detective: una panadera lo oye todo en el mostrador, un bibliotecario sabe quién se llevó qué.'
  - id: crime
    title: 'El crimen'
    description: 'Lo que pasó de verdad, escrito antes que las pistas. Ocurre fuera de la página.'
    tip: 'Mata a alguien sobre quien el pueblo tiene opinión. El crimen impacta; el cadáver no se describe.'
  - id: life
    title: 'La vida más allá del caso'
    description: 'Lo que corre por debajo del misterio y vuelve en el libro siguiente.'
    tip: 'Deja que la vida del pueblo lleve las pistas: la fiesta, el concurso de recetas, los chismes de la tienda.'
ask:
  - id: town
    step: town
    type: text
    question: 'El pueblo en una línea'
    why: 'Va en la nota El pueblo, el lugar al que vuelve cada libro de la serie.'
    placeholder: 'Un pueblo costero donde la panadería es lo único abierto después de las seis.'
    into: note.the-town
  - id: detective
    step: sleuth
    type: name
    question: 'La detective'
    called: 'la detective'
    placeholder: 'Marga Iglesias'
    into: cast.detective
  - id: day-job
    step: sleuth
    type: text
    question: 'Su trabajo de día'
    placeholder: 'Lleva la panadería del puerto y sabe lo que pide cada cliente.'
    into: cast.detective.role
  - id: best-friend
    step: sleuth
    type: name
    question: 'Su mejor amiga'
    called: 'la mejor amiga'
    why: 'La que ayuda, se preocupa y hace las preguntas que la detective no puede hacer.'
    placeholder: 'Chelo'
    into: cast.best-friend
  - id: crime
    step: crime
    type: text
    question: 'Lo que pasó, en una línea'
    why: 'Va en la nota El crimen tal como ocurrió, la verdad con la que se mide cada pista.'
    placeholder: 'Al nuevo concejal lo envenenó en la cena de la vendimia la mujer a la que había dejado plantada.'
    into: note.the-crime
  - id: victim
    step: crime
    type: name
    question: 'La víctima'
    called: 'la víctima'
    placeholder: 'El concejal Pazos'
    into: cast.victim
  - id: culprit
    step: crime
    type: name
    question: 'El culpable'
    called: 'el culpable'
    placeholder: 'Loreto Varela'
    into: cast.culprit
  - id: suspect-1
    step: crime
    type: name
    question: 'La persona de la que sospecha la policía'
    called: 'el sospechoso'
    why: 'Alguien de cuya inocencia está segura la detective: el motivo por el que se mete una aficionada.'
    placeholder: 'Benito Couto'
    into: cast.suspect-1
  - id: romance
    step: life
    question: '¿Un romance de fondo?'
    why: 'Muchas series cozy llevan un romance lento a lo largo de los libros. Añade sus tarjetas en el carril del pueblo.'
    choices:
      - { id: none, label: 'Sin romance', description: 'La detective, los amigos y el pueblo.' }
      - id: slow
        label: 'Un romance lento'
        description: 'Una chispa en este libro, aún sin resolver al final.'
        cast:
          - { name: 'Interés amoroso', template: love-interest, slot: cast.love-interest }
        beats:
          - {
              id: the-spark,
              name: 'Una chispa',
              at: 28,
              lane: town,
              pov: cast.detective,
              text: '{{cast.detective}} y {{cast.love-interest}}, enfrentados por el caso, y fijándose el uno en el otro.',
              trap: 'Un romance que detiene el misterio. Haz que se encuentren en torno a una pista.',
            }
          - {
              id: closer,
              name: 'Más cerca',
              at: 70,
              lane: town,
              pov: cast.detective,
              text: 'Un momento de cercanía, interrumpido por el caso.',
              trap: 'Resolverlo ya. La serie necesita la pregunta abierta.',
            }
  - id: love-interest
    step: life
    type: name
    question: 'El interés amoroso'
    called: 'el interés amoroso'
    placeholder: 'Samuel Lago'
    into: cast.love-interest
---
