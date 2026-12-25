---
template: book
name: 'Romantasy'
description: 'Una historia de amor trenzada con una búsqueda: dos protagonistas en lados opuestos de un mundo, magia con un precio, los tropos con los que juegas, y el romance y la búsqueda en carriles uno junto al otro.'
genre: romantasy
start: beats
# Las escenas del romance, la reacción después, y lo que necesita la búsqueda: un trato, una lucha
# codo con codo, el precio de la magia pagado, una traición. El protagonista romántico y sus
# arquetipos para cada protagonista que añadas; Magia y Facción vienen de las propias entries/ y
# kinds/ de esta plantilla.
subtemplates:
  chapters: [romance-chapter]
  scenes:
    [
      meet-cute,
      first-kiss,
      the-fight,
      confession,
      grand-gesture,
      first-night,
      epilogue,
      reaction,
      the-bargain,
      side-by-side,
      the-price-paid,
      the-betrayal,
    ]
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
      place,
    ]
  notes: [tropes, quest]
defaults:
  scene: null
  entry:
    faction: faction
    magic: magic
    place: place
  role:
    lead: romance-lead
steps:
  - id: leads
    title: 'Los protagonistas'
    description: 'Quién se enamora, y qué impide a cada uno hacerlo.'
    tip: 'En una romantasy la herida suele ser obra del mundo: una guerra, una pérdida, un poder que nadie pidió. Deja que el mundo haga creíble la mentira, y que el otro protagonista haga imposible sostenerla.'
  - id: apart
    title: 'Lo que se interpone entre ellos'
    description: 'Lo que dice el mundo de ellos dos juntos.'
    tip: 'Haz que el obstáculo sea del mundo, no un malentendido: bandos, un vínculo, una orden, una naturaleza. Cuando gana el romance, el mundo debería cambiar un poco.'
  - id: world
    title: 'El mundo y su magia'
    description: 'La regla que sigue la magia, y el precio que se cobra.'
    tip: 'El lector perdona cualquier regla que el libro respete. Muestra el precio pronto, en alguien que todavía no importa, para que luego duela en alguien que sí.'
  - id: quest
    title: 'La búsqueda'
    description: 'Lo que tienen que hacer ahí fuera, en el mundo, y por qué hacen falta los dos.'
    tip: 'Trenza los dos hilos: cada giro de la búsqueda debería hacer girar también el romance. Cuando uno de los dos calla durante tres capítulos, el lector lo nota.'
  - id: tropes
    title: 'Tropos'
    description: 'Cada uno añade las escenas que esperan sus lectores, donde corresponden.'
    tip: 'Los lectores de romantasy eligen libros por sus tropos. Cumple la promesa, y luego deja que el mundo la doble: la proximidad forzada en una búsqueda no es la proximidad forzada en un piso.'
  - id: heat
    title: 'Picante y final'
    description: 'Cuánto hay en la página, y dónde los deja el libro.'
    tip: 'El lector mira el nivel de picante antes de comprar. Una serie puede dejar la guerra abierta al final de un libro; rara vez se libra de dejar la historia de amor en tierra de nadie.'
  - id: shape
    title: 'Puntos de vista y extensión'
    tip: 'Dos puntos de vista dejan al lector vivir en los dos mundos. Termina cada capítulo con un motivo para querer leer el otro lado.'
ask:
  - id: lead-1
    step: leads
    type: name
    question: 'Protagonista 1'
    called: 'protagonista 1'
    placeholder: 'Isolde'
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
          description: 'Ambicioso, incansable, el amor no entra en el plan.',
          variant: { cast.lead-1: lead-overachiever },
        }
  - id: lead-1-wound
    step: leads
    type: text
    question: '¿Qué lo aleja del amor?'
    placeholder: 'La única de su aldea que volvió de la guerra.'
    into: cast.lead-1.wound
  - id: lead-1-lie
    step: leads
    type: text
    question: 'La mentira que le enseñó'
    placeholder: 'Tengo que estar a la altura de los que murieron.'
    into: cast.lead-1.lie
  - id: lead-2
    step: leads
    type: name
    question: 'Protagonista 2'
    called: 'protagonista 2'
    placeholder: 'Cael'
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
          description: 'Ambicioso, incansable, el amor no entra en el plan.',
          variant: { cast.lead-2: lead-overachiever },
        }
  - id: lead-2-wound
    step: leads
    type: text
    question: '¿Qué lo aleja del amor?'
    placeholder: 'Perdió una vez el control de su poder, y alguien murió.'
    into: cast.lead-2.wound
  - id: lead-2-lie
    step: leads
    type: text
    question: 'La mentira que le enseñó'
    placeholder: 'Si siento demasiado, la gente arde.'
    into: cast.lead-2.lie
  - id: apart
    step: apart
    question: '¿Qué se interpone entre ellos?'
    why: 'El romance necesita un no que venga del mundo, no de una conversación que podrían tener. Cada respuesta añade las tarjetas donde lo dice el mundo.'
    choices:
      - id: sides
        label: 'Bandos opuestos'
        description: 'Dos cortes, dos reinos, una guerra entre ellos.'
        cast:
          - { name: 'El otro bando', template: faction, slot: cast.faction-2 }
        beats:
          - {
              id: whose-side,
              name: 'De qué bando',
              at: 20,
              lane: outside,
              text: 'Cada uno descubre a qué bando sirve el otro, y lo que ese bando le ha hecho al suyo.',
              trap: 'Bandos sin historia. Dale a cada uno un agravio que el lector pueda creer.',
            }
          - {
              id: choosing-a-side,
              name: 'Elegir bando',
              at: 82,
              lane: romance,
              text: 'Uno de los dos tiene que elegir entre su propio bando y el otro, y la elección le cuesta un hogar.',
            }
      - id: bond
        label: 'Un vínculo o un trato'
        description: 'La magia o un pacto los ata antes de que se elijan el uno al otro.'
        beats:
          - {
              id: the-bargain,
              name: 'El trato',
              at: 24,
              lane: romance,
              text: 'El pacto o el vínculo que los ata, y la cláusula de la que uno de los dos se arrepentirá.',
              expect: 'Condiciones dichas en voz alta, y un resquicio que el lector ve antes que ellos.',
              trap: 'Un vínculo que hace todo el trabajo. Aun así tienen que elegirse.',
              template: the-bargain,
              promise: true,
            }
          - {
              id: the-bond-pulls,
              name: 'El vínculo tira',
              at: 62,
              lane: romance,
              text: 'El vínculo hace que uno sienta lo que el otro esconde, o fuerza una decisión que ninguno quiere.',
            }
      - id: hunt
        label: 'Uno caza al otro'
        description: 'Un asesino, un captor, un cazador enviado a por la persona a la que amará.'
        beats:
          - {
              id: the-order,
              name: 'La orden',
              at: 6,
              lane: outside,
              text: 'Quién manda a uno de los dos tras el otro, y lo que costará fallar.',
            }
          - {
              id: the-order-comes-due,
              name: 'La orden vence',
              at: 72,
              lane: outside,
              text: 'Quienes dieron la orden la quieren cumplida ya, y quien la lleva tiene que elegir.',
              trap: 'Una orden que se olvida en cuanto se enamoran. Debería sonar cada vez más fuerte.',
            }
      - id: nature
        label: 'Lo que es uno de los dos'
        description: 'Un poder, un linaje, una criatura que el mundo persigue o prohíbe.'
        beats:
          - {
              id: what-they-are,
              name: 'Lo que es',
              at: 58,
              lane: romance,
              text: 'El otro descubre lo que uno de los dos es en realidad, y lo que el mundo les hace a los suyos.',
              expect: 'La verdad, a la luz, y la decisión de quedarse aun así, o todavía no.',
              promise: true,
            }
      - id: own
        label: 'Otra cosa'
  - id: magic-rule
    step: world
    type: text
    question: '¿Qué puede hacer la magia, y quién puede usarla?'
    why: 'Va a la ficha Magia. La regla es lo que permite al lector temer por los protagonistas, porque sabe qué puede salvarlos y qué no.'
    placeholder: 'Solo los vinculados pueden tocar el fuego antiguo, y solo el uno a través del otro.'
    into: cast.magic.rule
  - id: magic-price
    step: world
    type: text
    question: '¿Qué cuesta?'
    why: 'Un gran gesto es grande por su precio. El lector tiene que conocerlo antes de que alguien lo pague por amor.'
    placeholder: 'Cada hechizo se lleva un recuerdo, y nadie elige cuál.'
    into: cast.magic.costs
  - id: languages
    step: world
    question: 'Lenguas inventadas'
    choices:
      - id: none
        label: 'Por ahora no'
      - id: some
        label: 'Algunas propias'
        extensions: [languages]
  - id: quest
    step: quest
    question: '¿Cuál es la búsqueda?'
    why: 'Añade cuatro tarjetas en el carril de la búsqueda, para que la búsqueda se rompa cuando se rompe el romance, y termine donde termina.'
    choices:
      - id: find
        label: 'Algo que encontrar'
        description: 'Una reliquia, una cura, un heredero perdido, antes que nadie.'
        example: 'La última semilla de un bosque muerto, antes de que la reina queme el resto.'
        beats:
          - {
              id: quest-start,
              name: 'Empieza la búsqueda',
              at: 8,
              lane: outside,
              text: 'Qué hay que encontrar, quién más lo quiere, y por qué envían a estos dos.',
            }
          - {
              id: quest-rise,
              name: 'Sobre la pista',
              at: 45,
              lane: outside,
              text: 'Se acercan a ello, y el camino le muestra a cada uno lo que es el otro.',
              template: side-by-side,
            }
          - {
              id: quest-fall,
              name: 'Perdido',
              at: 72,
              lane: outside,
              text: 'Se pierde, se lo roban o no es lo que creían, y parece que uno de los dos lo entregó.',
            }
          - {
              id: quest-end,
              name: 'Encontrado',
              at: 93,
              lane: outside,
              text: 'Lo encuentran, y lo que hacen con ello decide el mundo y a ellos dos.',
            }
      - id: curse
        label: 'Una maldición que romper'
        description: 'Sobre una tierra, un pueblo o uno de los dos.'
        example: 'Una maldición que convierte al príncipe en piedra un poco más cada invierno.'
        beats:
          - {
              id: quest-start,
              name: 'La maldición',
              at: 8,
              lane: outside,
              text: 'Quién está maldito, cómo funciona, y la única forma en que podría romperse.',
            }
          - {
              id: quest-rise,
              name: 'Más cerca de romperla',
              at: 45,
              lane: outside,
              text: 'Una primera forma de romperla funciona, un poco, y cuesta más de lo que debería.',
              template: side-by-side,
            }
          - {
              id: quest-fall,
              name: 'La maldición se extiende',
              at: 72,
              lane: outside,
              text: 'La maldición crece, o se vuelve contra quien intenta romperla.',
            }
          - {
              id: quest-end,
              name: 'Romperla',
              at: 93,
              lane: outside,
              text: 'La maldición se rompe o se paga, y el amor es la llave o parte del precio.',
            }
      - id: war
        label: 'Una guerra que ganar o detener'
        description: 'Ejércitos, cortes, un tratado, y los dos en medio.'
        example: 'Dos reinos a un mes de la guerra, y un tratado que solo ellos dos pueden sellar.'
        beats:
          - {
              id: quest-start,
              name: 'Se acerca la guerra',
              at: 8,
              lane: outside,
              text: 'Quién lucha contra quién, por qué ahora, y en qué bando está cada uno.',
            }
          - {
              id: quest-rise,
              name: 'Una batalla ganada',
              at: 45,
              lane: outside,
              text: 'Ganan algo juntos, y sus bandos empiezan a darse cuenta.',
              template: side-by-side,
            }
          - {
              id: quest-fall,
              name: 'La batalla perdida',
              at: 72,
              lane: outside,
              text: 'Se pierde una batalla, y la culpa recae en ellos dos.',
            }
          - {
              id: quest-end,
              name: 'La última batalla',
              at: 93,
              lane: outside,
              text: 'La guerra se gana, se detiene o se acaba, y el cómo depende de lo que son el uno para el otro.',
            }
      - id: trial
        label: 'Una prueba que superar'
        description: 'Una escuela, un torneo, una prueba que no todos sobreviven.'
        example: 'Un torneo de magos en el que el perdedor renuncia a su magia.'
        beats:
          - {
              id: quest-start,
              name: 'Empieza la prueba',
              at: 8,
              lane: outside,
              text: 'Las reglas, el premio, y lo que significa perder, dichos el primer día.',
            }
          - {
              id: quest-rise,
              name: 'A mitad de camino',
              at: 45,
              lane: outside,
              text: 'Sobreviven a una ronda gracias al otro, y los demás lo ven.',
              template: side-by-side,
            }
          - {
              id: quest-fall,
              name: 'La ronda que los rompe',
              at: 72,
              lane: outside,
              text: 'Una ronda los enfrenta, o se lleva a alguien a quien quieren.',
            }
          - {
              id: quest-end,
              name: 'La prueba final',
              at: 93,
              lane: outside,
              text: 'La última ronda, y lo que cada uno está dispuesto a perder para conservar al otro.',
            }
      - id: own
        label: 'Otra cosa'
        example: 'Llevar a un dios robado al otro lado de un mar helado.'
        beats:
          - {
              id: quest-start,
              name: 'Empieza la búsqueda',
              at: 8,
              lane: outside,
              text: 'Qué es la búsqueda, y por qué estos dos tienen que emprenderla juntos.',
            }
          - {
              id: quest-rise,
              name: 'El camino se endurece',
              at: 45,
              lane: outside,
              text: 'La búsqueda se complica, y se necesitan más.',
              template: side-by-side,
            }
          - {
              id: quest-fall,
              name: 'Todo sale mal',
              at: 72,
              lane: outside,
              text: 'La búsqueda se derrumba a la vez que el romance.',
            }
          - {
              id: quest-end,
              name: 'El final del camino',
              at: 93,
              lane: outside,
              text: 'La búsqueda termina, y la historia de amor decide cómo.',
            }
  - id: quest-line
    step: quest
    type: text
    after: quest
    question: 'En una línea'
    placeholder: 'La última semilla de un bosque muerto, antes de que la reina queme el resto.'
    into: note.quest
  - id: tropes
    step: tropes
    into: note.tropes
    type: tropes
    question: 'Tropos'
    why: 'Dos o tres son más que suficientes. Cada uno es una promesa al lector, y el mundo ya hace mucho ruido.'
  - id: heat
    step: heat
    into: note.tropes
    question: 'Picante'
    why: 'Los lectores de romantasy lo llaman picante, y lo buscan antes de comprar. Fija hasta dónde sube la línea del picante en la curva de abajo.'
    default: closed
    choices:
      - {
          id: sweet,
          label: 'Tierno',
          description: 'Como mucho, besos; la tensión está en las miradas, los juramentos y los casi.',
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
              text: 'Se eligen el uno al otro, y la escena cambia lo que son el uno para el otro y para sus bandos.',
              expect: 'Consentimiento, deseo, y el giro emocional dentro del físico.',
              trap: 'Una escena de la que la búsqueda podría prescindir.',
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
              text: 'Se eligen el uno al otro, y la escena cambia lo que son el uno para el otro y para sus bandos.',
              expect: 'Consentimiento, deseo, y el giro emocional dentro del físico.',
              trap: 'Una escena de la que la búsqueda podría prescindir.',
              template: first-night,
            }
  - id: ending
    step: heat
    into: note.tropes
    question: 'Final'
    why: 'El lector cuenta con que la historia de amor acabe bien, o vaya camino de ello. Una serie puede mantener viva la búsqueda.'
    choices:
      - id: hea
        label: 'Felices para siempre'
        beats:
          - {
              id: epilogue,
              name: 'Epílogo',
              at: 100,
              lane: romance,
              text: 'Un vistazo a su vida más adelante, y al mundo que crearon.',
              expect: 'La promesa cumplida: juntos, y todavía ellos mismos.',
              template: epilogue,
              promise: true,
            }
      - {
          id: hfn,
          label: 'Felices por ahora',
          description: 'Juntos al final, con el mundo aún revuelto.',
        }
      - id: series
        label: 'El primer libro de una serie'
        description: 'La búsqueda sigue en el siguiente libro; la historia de amor cierra este con una promesa o una herida.'
        beats:
          - {
              id: what-comes-next,
              name: 'Lo que viene después',
              at: 99,
              lane: outside,
              text: 'La búsqueda está ganada por ahora, y la última página muestra lo que despertó.',
              expect: 'Un motivo para abrir el siguiente libro, con los dos todavía en pie, juntos o rotos de una forma que duele.',
              trap: 'Un final en suspenso que deshace todo el libro.',
            }
  - id: pov
    step: shape
    question: 'Puntos de vista'
    why: 'Dos puntos de vista dejan que el lector vea cada lado del mundo, y vea enamorarse a cada uno. Uno solo mantiene al otro como un misterio.'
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
