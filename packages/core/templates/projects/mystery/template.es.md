---
template: book
name: 'Misterio'
description: 'El crimen escrito primero, un detective, sospechosos con móvil y coartada, y pistas que el lector ve antes de la revelación.'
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
    title: 'El crimen tal como ocurrió'
    description: 'Escribe primero la solución. El resto del libro la esconde, y luego la devuelve.'
    tip: 'Ten claro quién, cómo y por qué antes de la primera pista. Un misterio se escribe al revés: la revelación decide lo que va en el capítulo uno.'
  - id: detective
    title: 'El detective'
    description: 'Quién lo resuelve, y por qué este caso es suyo.'
    tip: 'Dale al detective un punto ciego que el culpable pueda aprovechar. Los mejores detectives se equivocan una vez, por una razón muy suya.'
  - id: suspects
    title: 'Los sospechosos'
    description: 'Todos los que podrían haberlo hecho, el culpable entre ellos.'
    tip: 'Cada sospechoso necesita un móvil, una oportunidad y un secreto que no sea el crimen. El secreto es lo que les hace mentir.'
  - id: clues
    title: 'Pistas y pistas falsas'
    description: 'Lo que se le muestra al lector, y lo que lo despista.'
    tip: 'Juego limpio: cada pista que usa la revelación está en la página antes. Esconde una pista junto a algo más llamativo, nunca dejándola fuera.'
  - id: shape
    title: 'Puntos de vista y extensión'
    tip: 'Mantén al lector tan cerca de la solución como el detective, nunca más. En los capítulos del culpable el lector sabe quién fue: guárdate el cómo, o el porqué.'
ask:
  - id: crime
    step: crime
    type: text
    question: 'Lo que pasó, en una línea'
    why: 'Va a la nota El crimen tal como ocurrió, la verdad con la que se mide cada pista y cada mentira.'
    placeholder: 'La farmacéutica envenenó el té de su hermano para impedir que vendiera la granja.'
    into: note.the-crime
  - id: victim
    step: crime
    type: name
    question: 'La víctima'
    called: 'la víctima'
    placeholder: 'Arturo Penella'
    into: cast.victim
  - id: culprit
    step: crime
    type: name
    question: 'El culpable'
    called: 'el culpable'
    placeholder: 'Rut Penella'
    into: cast.culprit
  - id: motive
    step: crime
    type: text
    question: 'Por qué lo hizo'
    placeholder: 'La granja era todo lo que le quedaba de su madre.'
    into: cast.culprit.motive
  - id: detective
    step: detective
    type: name
    question: 'El detective'
    called: 'el detective'
    placeholder: 'La inspectora Salcedo'
    into: cast.detective
  - id: stake
    step: detective
    type: text
    question: 'Por qué le importa este caso'
    placeholder: 'Creció a dos campos de allí, y conoció a la víctima de niño.'
    into: cast.detective.stake
  - id: method
    step: detective
    type: text
    question: 'Cómo descubre la verdad'
    placeholder: 'Escucha los chismes que nadie más en la comisaría se tomaría en serio.'
    into: cast.detective.method
  - id: suspects
    step: suspects
    question: 'Sospechosos'
    why: 'El culpable es uno de ellos. Cada sospechoso es interrogado en el carril de la investigación.'
    choices:
      - id: three
        label: 'Tres'
        description: 'Un círculo cerrado: el culpable y otros dos.'
      - id: five
        label: 'Cinco'
        description: 'Una fiesta en una casa, un pueblo, un tren: más gente entre la que esconderse.'
        cast:
          - { name: 'Sospechoso 3', template: suspect, slot: cast.suspect-3 }
          - { name: 'Sospechoso 4', template: suspect, slot: cast.suspect-4 }
        beats:
          - {
              id: questioning-suspect-3,
              name: 'Interrogatorio a {{cast.suspect-3}}',
              at: 46,
              lane: investigation,
              template: questioning,
              answers: { who: suspect-3 },
              text: 'Lo que oculta {{cast.suspect-3}}, y por qué parece culpa.',
            }
          - {
              id: questioning-suspect-4,
              name: 'Interrogatorio a {{cast.suspect-4}}',
              at: 52,
              lane: investigation,
              template: questioning,
              answers: { who: suspect-4 },
              text: 'Lo que oculta {{cast.suspect-4}}, y por qué parece culpa.',
            }
  - id: suspect-1
    step: suspects
    type: name
    question: 'Sospechoso 1'
    called: 'el primer sospechoso'
    placeholder: 'El doctor Luján'
    into: cast.suspect-1
  - id: suspect-2
    step: suspects
    type: name
    question: 'Sospechoso 2'
    called: 'el segundo sospechoso'
    placeholder: 'Jaime Toral'
    into: cast.suspect-2
  - id: clue
    step: clues
    type: text
    question: 'La primera pista'
    why: 'Va a la ficha de la pista, un Secreto, para que el libro siga quién la ve y cuándo.'
    placeholder: 'Dos tazas en el escurridor, una de ellas enjuagada.'
    into: cast.clue-1.statement
  - id: second-crime
    step: clues
    question: '¿Un segundo crimen?'
    why: 'Una segunda muerte a mitad del libro rompe la primera teoría del detective, y sube lo que está en juego.'
    choices:
      - { id: none, label: 'Un crimen', description: 'Todo el libro sobre una sola muerte.' }
      - id: second
        label: 'Un segundo cadáver'
        description: 'Alguien que sabía demasiado, a mitad de camino.'
        beats:
          - {
              id: second-body,
              name: 'El segundo cadáver',
              at: 50,
              lane: culprit,
              template: the-body,
              promise: true,
              text: 'El culpable vuelve a matar para seguir oculto, y la primera teoría muere con la víctima.',
              expect: 'Una muerte que cambia lo que significaba la primera.',
              trap: 'Un segundo cadáver solo por el impacto. Tiene que señalar hacia algo nuevo.',
            }
  - id: pov
    step: shape
    question: 'Puntos de vista'
    why: 'Con el punto de vista del culpable, el lector sabe quién lo hizo, y lee para ver cómo lo atrapan.'
    choices:
      - id: one
        label: 'Uno'
        description: 'El del detective, o el de un acompañante a su lado.'
      - id: two
        label: 'Detective y culpable'
        pov: [cast.detective, cast.culprit]
        beats:
          - {
              id: culprit-after,
              name: '{{cast.culprit}}, después',
              at: 6,
              lane: culprit,
              pov: cast.culprit,
              text: 'A solas con lo que hizo, el culpable repasa lo que podría delatarlo.',
              trap: 'Contárselo todo al lector. Guárdate el cómo, o el porqué, para la revelación.',
            }
          - {
              id: culprit-watching,
              name: '{{cast.culprit}} vigila al detective',
              at: 62,
              lane: culprit,
              pov: cast.culprit,
              text: 'El culpable ve que el detective se acerca, y decide qué hacer al respecto.',
            }
      - id: several
        label: 'Varios'
---
