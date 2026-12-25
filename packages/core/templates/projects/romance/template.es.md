---
template: book
name: 'Romántica'
description: 'Dos protagonistas con sus propias heridas, los puntos clave de una historia de amor en cuatro carriles, los tropos con los que juegas y las escenas que el lector espera.'
genre: romance
start: beats
# Lo que ofrecen Nuevo capítulo, Nueva escena, Nueva ficha y Nueva nota en una romántica
# (docs/templates/README.md, “Subtemplates”): las escenas que espera el lector, la reacción después,
# el protagonista romántico y sus ocho arquetipos para cada protagonista que añadas. Un capítulo de
# romántica solo es el predeterminado con los dos puntos de vista (la pregunta `pov`).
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
    title: 'La historia'
    description: 'El libro en una línea. Puedes cambiarla tantas veces como quieras.'
    tip: 'Escríbela como una frase de contracubierta: quién, qué quiere y qué se interpone. La reescribirás diez veces, y de eso se trata.'
  - id: leads
    title: 'Los protagonistas'
    description: 'Quién se enamora, y qué impide a cada uno hacerlo.'
    tip: 'La herida es el pasado; la mentira es la regla con la que viven por culpa de ella. Haz que el interés amoroso sea la única persona con la que esa regla ya no se puede cumplir.'
  - id: together
    title: 'Lo que los mantiene juntos'
    description: 'La trama exterior que los pone en la misma habitación, una y otra vez.'
    tip: 'Las mejores tramas exteriores los obligan a elegir entre ganar y amar. Si los dos pudieran conseguir lo que quieren, no habría historia.'
  - id: tropes
    title: 'Tropos'
    description: 'Cada uno añade las escenas que esperan sus lectores, donde corresponden.'
    tip: 'El lector viene por el tropo y se queda por lo que haces con él. Mantén lo que espera, y luego usa la línea Hazlo tuyo para sorprenderlo de todos modos.'
  - id: heat
    title: 'Picante y final'
    description: 'Cuánto hay en la página, y cómo termina.'
    tip: 'El picante sigue a la confianza. Haz que el primer beso cueste algo, y que la primera noche cambie algo.'
  - id: shape
    title: 'Puntos de vista y extensión'
    tip: 'Alternar el punto de vista por capítulos es el ritmo del género. Termina cada capítulo con un motivo para querer leer el otro lado.'
ask:
  - id: premise
    step: story
    type: text
    question: 'La historia en una línea'
    why: 'Va a la nota de premisa del libro: la línea a la que volver cuando una escena pierde el rumbo.'
    placeholder: 'Una pastelera de bodas finge un romance con el rival gruñón de al lado para salvar su tienda.'
    into: note.premise
  - id: lead-1
    step: leads
    type: name
    question: 'Protagonista 1'
    called: 'protagonista 1'
    placeholder: 'Nell'
    into: cast.lead-1
  - id: lead-1-type
    step: leads
    question: 'Protagonista 1 es'
    choices:
      - { id: open, label: 'Que me sorprenda' }
      - {
          id: grumpy,
          label: 'Gruñón',
          description: 'Cerrado, seco, tierno solo con una persona.',
          variant: { cast.lead-1: lead-grumpy },
        }
      - {
          id: sunshine,
          label: 'Rayo de sol',
          description: 'Cálido, abierto, esconde una herida detrás de la luz.',
          variant: { cast.lead-1: lead-sunshine },
        }
      - {
          id: rogue,
          label: 'Canalla',
          description: 'Encantador, despreocupado, nunca se queda.',
          variant: { cast.lead-1: lead-rogue },
        }
      - {
          id: wallflower,
          label: 'En segundo plano',
          description: 'Pasa desapercibido, de ingenio callado, rara vez elegido.',
          variant: { cast.lead-1: lead-wallflower },
        }
      - {
          id: golden-retriever,
          label: 'Golden retriever',
          description: 'Leal, entusiasta, con el corazón en la mano.',
          variant: { cast.lead-1: lead-golden-retriever },
        }
      - {
          id: ice-cold,
          label: 'Frío como el hielo',
          description: 'Contenido, distante, ya se quemó una vez.',
          variant: { cast.lead-1: lead-ice-cold },
        }
      - {
          id: protector,
          label: 'Protector',
          description: 'Cuida de todos menos de sí mismo.',
          variant: { cast.lead-1: lead-protector },
        }
      - {
          id: overachiever,
          label: 'Perfeccionista',
          description: 'Ambicioso, organizado, el amor no entra en el plan.',
          variant: { cast.lead-1: lead-overachiever },
        }
  - id: lead-1-wound
    step: leads
    type: text
    question: '¿Qué lo aleja del amor?'
    placeholder: 'Plantada en el altar, dejó de creer en los grandes gestos.'
    into: cast.lead-1.wound
  - id: lead-1-lie
    step: leads
    type: text
    question: 'La mentira que le enseñó'
    placeholder: 'Los grandes gestos son mentira. Mejor no esperar nada.'
    into: cast.lead-1.lie
  - id: lead-2
    step: leads
    type: name
    question: 'Protagonista 2'
    called: 'protagonista 2'
    placeholder: 'Teo'
    into: cast.lead-2
  - id: lead-2-type
    step: leads
    question: 'Protagonista 2 es'
    choices:
      - { id: open, label: 'Que me sorprenda' }
      - {
          id: grumpy,
          label: 'Gruñón',
          description: 'Cerrado, seco, tierno solo con una persona.',
          variant: { cast.lead-2: lead-grumpy },
        }
      - {
          id: sunshine,
          label: 'Rayo de sol',
          description: 'Cálido, abierto, esconde una herida detrás de la luz.',
          variant: { cast.lead-2: lead-sunshine },
        }
      - {
          id: rogue,
          label: 'Canalla',
          description: 'Encantador, despreocupado, nunca se queda.',
          variant: { cast.lead-2: lead-rogue },
        }
      - {
          id: wallflower,
          label: 'En segundo plano',
          description: 'Pasa desapercibido, de ingenio callado, rara vez elegido.',
          variant: { cast.lead-2: lead-wallflower },
        }
      - {
          id: golden-retriever,
          label: 'Golden retriever',
          description: 'Leal, entusiasta, con el corazón en la mano.',
          variant: { cast.lead-2: lead-golden-retriever },
        }
      - {
          id: ice-cold,
          label: 'Frío como el hielo',
          description: 'Contenido, distante, ya se quemó una vez.',
          variant: { cast.lead-2: lead-ice-cold },
        }
      - {
          id: protector,
          label: 'Protector',
          description: 'Cuida de todos menos de sí mismo.',
          variant: { cast.lead-2: lead-protector },
        }
      - {
          id: overachiever,
          label: 'Perfeccionista',
          description: 'Ambicioso, organizado, el amor no entra en el plan.',
          variant: { cast.lead-2: lead-overachiever },
        }
  - id: lead-2-wound
    step: leads
    type: text
    question: '¿Qué lo aleja del amor?'
    placeholder: 'El que se quedó en casa cuando todos se fueron.'
    into: cast.lead-2.wound
  - id: lead-2-lie
    step: leads
    type: text
    question: 'La mentira que le enseñó'
    placeholder: 'La gente se va. Cuenta solo contigo.'
    into: cast.lead-2.lie
  - id: together
    step: together
    question: '¿Qué los mantiene en la misma habitación?'
    why: 'El lector perdona mucho, pero no a dos personas que podrían irse sin más. Añade cuatro tarjetas en el carril de la trama exterior, para que se rompa cuando se rompe el romance.'
    choices:
      - id: competition
        label: 'Una competición'
        description: 'Un concurso, una carrera, un premio que solo uno puede ganar.'
        example: 'Un concurso de repostería que ninguno de los dos puede permitirse perder.'
        beats:
          - {
              id: outside-start,
              name: 'Se anuncia el concurso',
              at: 8,
              lane: outside,
              text: 'El premio, las reglas, y por qué cada uno necesita ganar.',
            }
          - {
              id: outside-rise,
              name: 'Codo con codo',
              at: 45,
              lane: outside,
              text: 'Van ganando, juntos o el uno contra el otro, y sube lo que está en juego.',
            }
          - {
              id: outside-fall,
              name: 'Sabotaje',
              at: 72,
              lane: outside,
              text: 'El concurso se vuelve contra ellos, y parece que uno traicionó al otro.',
            }
          - {
              id: outside-end,
              name: 'La final',
              at: 93,
              lane: outside,
              text: 'El concurso termina, y lo que eligen importa más que quién gana.',
            }
      - id: project
        label: 'Un proyecto'
        description: 'Un trabajo que tienen que terminar juntos: una reforma, un caso, una boda.'
        example: 'Restaurar el viejo faro antes de que el pueblo lo venda.'
        beats:
          - {
              id: outside-start,
              name: 'Llega el encargo',
              at: 8,
              lane: outside,
              text: 'El proyecto, su plazo, y por qué ninguno puede irse.',
            }
          - {
              id: outside-rise,
              name: 'Empieza a funcionar',
              at: 45,
              lane: outside,
              text: 'El proyecto funciona porque ellos funcionan, y eso les da miedo.',
            }
          - {
              id: outside-fall,
              name: 'Se viene abajo',
              at: 72,
              lane: outside,
              text: 'El proyecto se rompe, y cada uno culpa al otro.',
            }
          - {
              id: outside-end,
              name: 'Entregado',
              at: 93,
              lane: outside,
              text: 'El proyecto está terminado, y muestra lo que construyeron juntos.',
            }
      - id: journey
        label: 'Un viaje'
        description: 'Un viaje por carretera, una travesía, un viaje sin dónde esconderse.'
        example: 'Llevar las cenizas de su difunta tía de punta a punta del país en una furgoneta prestada.'
        beats:
          - {
              id: outside-start,
              name: 'El camino por delante',
              at: 8,
              lane: outside,
              text: 'Adónde tienen que ir, y por qué tienen que ir juntos.',
            }
          - {
              id: outside-rise,
              name: 'A mitad de camino',
              at: 45,
              lane: outside,
              text: 'El viaje los abre, lejos de sus vidas.',
            }
          - {
              id: outside-fall,
              name: 'Varados',
              at: 72,
              lane: outside,
              text: 'El viaje se detiene, y con él todo lo que hay entre ellos.',
            }
          - {
              id: outside-end,
              name: 'La llegada',
              at: 93,
              lane: outside,
              text: 'Llegan, cambiados, y el final del camino plantea una pregunta.',
            }
      - id: secret
        label: 'Un secreto'
        description: 'Algo oculto que uno de los dos, o ambos, deben guardar o encontrar.'
        example: 'Él sabe quién escribió las cartas que arruinaron a su familia.'
        beats:
          - {
              id: outside-start,
              name: 'El secreto',
              at: 8,
              lane: outside,
              text: 'Qué está oculto, y quién pierde si sale a la luz.',
            }
          - {
              id: outside-rise,
              name: 'Más cerca de la verdad',
              at: 45,
              lane: outside,
              text: 'Se acercan al secreto, y el uno al otro.',
            }
          - {
              id: outside-fall,
              name: 'Al descubierto',
              at: 72,
              lane: outside,
              text: 'El secreto sale a la luz en el peor momento.',
            }
          - {
              id: outside-end,
              name: 'Lo que cuesta la verdad',
              at: 93,
              lane: outside,
              text: 'La verdad se paga, y el amor es parte del precio o del premio.',
            }
      - id: own
        label: 'Otra cosa'
        example: 'Atrapados por la nieve en la misma posada durante todo diciembre.'
        beats:
          - {
              id: outside-start,
              name: 'Empieza la trama exterior',
              at: 8,
              lane: outside,
              text: 'Lo que los junta, y por qué ninguno puede irse.',
            }
          - {
              id: outside-rise,
              name: 'Sube lo que está en juego',
              at: 45,
              lane: outside,
              text: 'La trama exterior se complica, y se necesitan más.',
            }
          - {
              id: outside-fall,
              name: 'Todo sale mal',
              at: 72,
              lane: outside,
              text: 'La trama exterior se derrumba a la vez que el romance.',
            }
          - {
              id: outside-end,
              name: 'Se resuelve',
              at: 93,
              lane: outside,
              text: 'La trama exterior termina, y la historia de amor decide cómo.',
            }
  - id: outside
    step: together
    type: text
    after: together
    question: 'En una línea'
    placeholder: 'Un concurso de repostería que ninguno de los dos puede permitirse perder.'
    into: note.outside-plot
  - id: tropes
    step: tropes
    into: note.tropes
    type: tropes
    question: 'Tropos'
    why: 'Dos o tres son más que suficientes. Cada uno es una promesa al lector, y demasiados desdibujan el libro.'
  - id: heat
    step: heat
    into: note.tropes
    question: 'Picante'
    why: 'Fija hasta dónde sube la línea del picante en la curva de abajo, y le dice al lector qué esperar desde la primera página.'
    default: closed
    choices:
      - {
          id: sweet,
          label: 'Tierno',
          description: 'Como mucho, besos; toda la tensión está en las miradas y las palabras.',
        }
      - {
          id: closed,
          label: 'Puerta cerrada',
          description: 'El deseo en la página, la puerta se cierra para el resto.',
        }
      - id: open
        label: 'Puerta abierta'
        description: 'Escenas de amor en la página, escritas para emocionar.'
        beats:
          - {
              id: first-night,
              name: 'La primera noche',
              at: 55,
              lane: romance,
              text: 'Se eligen el uno al otro, y la escena trata de lo que eso cambia.',
              expect: 'Consentimiento, deseo, y el giro emocional dentro del físico.',
              trap: 'Una escena que se podría cortar sin cambiar la historia.',
              template: first-night,
            }
      - id: explicit
        label: 'Explícito'
        description: 'Nada detrás de la puerta; cada escena sigue haciendo avanzar la historia.'
        beats:
          - {
              id: first-night,
              name: 'La primera noche',
              at: 55,
              lane: romance,
              text: 'Se eligen el uno al otro, y la escena trata de lo que eso cambia.',
              expect: 'Consentimiento, deseo, y el giro emocional dentro del físico.',
              trap: 'Una escena que se podría cortar sin cambiar la historia.',
              template: first-night,
            }
  - id: ending
    step: heat
    into: note.tropes
    question: 'Final'
    why: 'Los lectores de romántica cuentan con que acaben juntos. Felices por ahora deja sitio para una serie.'
    choices:
      - id: hea
        label: 'Felices para siempre'
        beats:
          - {
              id: epilogue,
              name: 'Epílogo',
              at: 100,
              lane: romance,
              text: 'Un vistazo a su vida más adelante, la prueba de que dura.',
              expect: 'La promesa cumplida: juntos, y todavía ellos mismos.',
              template: epilogue,
              promise: true,
            }
      - {
          id: hfn,
          label: 'Felices por ahora',
          description: 'Juntos al final, con el futuro aún abierto.',
        }
  - id: pov
    step: shape
    question: 'Puntos de vista'
    why: 'Dos puntos de vista dejan que el lector vea enamorarse a cada uno. Uno solo mantiene al otro como un misterio.'
    default: two
    choices:
      - id: one
        label: 'Uno'
      - id: two
        label: 'Los dos protagonistas, por turnos'
        pov: [cast.lead-1, cast.lead-2]
        subtemplates: { chapters: [romance-chapter] }
        defaults: { chapter: romance-chapter }
      - id: several
        label: 'Varios'
---
