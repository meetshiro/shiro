---
template: book
name: 'Thriller'
description: 'Una cuenta atrás, un antagonista con su propio plan y lo que está en juego subiendo en cada acto.'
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
    title: 'La amenaza'
    description: 'El libro en una línea, y quién está detrás de lo que se avecina.'
    tip: 'Empieza por lo que quiere el villano y lo que pasa si lo consigue. El héroe viene después: la única persona que no puede mirar hacia otro lado.'
  - id: clock
    title: 'La cuenta atrás'
    description: 'Cuánto falta para que ocurra, y qué se pierde si ocurre.'
    tip: 'El lector siempre debería saber cuánto tiempo queda. Dilo en la página, y luego quita un poco.'
  - id: hero
    title: 'El héroe'
    description: 'Quién se interpone, y quién está a su lado.'
    tip: 'Dale al héroe la única habilidad que esta amenaza exige, y el único miedo que encontrará.'
  - id: twist
    title: 'El giro'
    description: 'Lo que el lector entiende mal, y dónde lo muestra el libro con juego limpio.'
    tip: 'Un giro vale lo que vale su pista. Siémbrala a la vista, en una escena ocupada en otra cosa.'
  - id: shape
    title: 'Puntos de vista y extensión'
    tip: 'Los capítulos cortos mantienen fuerte el tictac. Termina cada uno con menos tiempo, o menos esperanza, que al empezar.'
ask:
  - id: premise
    step: threat
    type: text
    question: 'La historia en una línea'
    why: 'Va a la nota de premisa del libro: la línea a la que volver cuando un capítulo pierde el ritmo.'
    placeholder: 'Una negociadora de rehenes tiene hasta el amanecer para encontrar la bomba que fabricó su propio hermano.'
    into: note.premise
  - id: villain
    step: threat
    type: name
    question: 'El villano'
    called: 'el antagonista'
    placeholder: 'El Escribano'
    into: cast.antagonist
  - id: villain-wants
    step: threat
    type: text
    question: 'Lo que quiere el villano'
    why: 'Un villano que tiene razón en algo da el doble de miedo. Va a su página en el Cuaderno.'
    placeholder: 'Hacer pagar a la ciudad por el incendio que encubrió.'
    into: cast.antagonist.wants
  - id: clock
    step: clock
    question: '¿Cuánto dura la cuenta atrás?'
    why: 'Añade las cuatro tarjetas de la cuenta atrás, en su propio carril, cada una diciendo cuánto tiempo queda. Arrástralas a lo largo del libro, abajo.'
    default: days
    choices:
      - id: hours
        label: 'Horas'
        description: 'Una noche, un día: todo el libro de un tirón.'
        example: 'Al amanecer, los rehenes del ferri empiezan a morir.'
        beats:
          - {
              id: clock-start,
              name: 'Empieza la cuenta atrás',
              at: 14,
              lane: clock,
              template: the-clock,
              text: 'Se fija el plazo, en voz alta: qué pasa, y cuándo, si nadie lo impide.',
              expect: 'Un tiempo con el que el lector pueda contar hacia atrás.',
              trap: 'Un plazo vago. “Pronto” no es una cuenta atrás.',
              pivot: 'Haz que el villano lo fije, a la cara del héroe.',
            }
          - {
              id: clock-half,
              name: 'Quedan seis horas',
              at: 40,
              lane: clock,
              template: the-clock,
              text: 'Ha pasado la mitad del tiempo, y el héroe está más lejos que al principio.',
              expect: 'La cuenta, dicha otra vez, y lo que costaron las horas perdidas.',
              trap: 'Olvidarse de la cuenta atrás durante capítulos. El lector debería sentir cada hora.',
              pivot: 'Que lo diga un reloj de la habitación, no un personaje.',
            }
          - {
              id: clock-late,
              name: 'Queda una hora',
              at: 64,
              lane: clock,
              template: the-clock,
              text: 'El plazo se adelanta: el tiempo con el que contaban ha desaparecido.',
              expect: 'La cuenta atrás da un salto, y todos los planes tienen que cambiar.',
              trap: 'Un salto que sale de la nada. Que lo cause el villano, o un error del propio héroe.',
              pivot: 'Haz que la última victoria del héroe sea lo que lo adelantó.',
            }
          - {
              id: clock-last,
              name: 'Quedan minutos',
              at: 88,
              lane: clock,
              template: the-clock,
              promise: true,
              text: 'Los últimos minutos, casi en tiempo real.',
              expect: 'La cuenta atrás al segundo, y el héroe llegando sin un instante de margen.',
              trap: 'Ganarle al reloj con tiempo de sobra.',
              pivot: 'Alterna entre el reloj y el héroe hasta que los dos se encuentren.',
            }
      - id: days
        label: 'Días'
        description: 'Unos pocos días y noches, cada uno más corto que el anterior.'
        example: 'Setenta y dos horas hasta que liberen el virus en la cumbre.'
        beats:
          - {
              id: clock-start,
              name: 'Empieza la cuenta atrás',
              at: 14,
              lane: clock,
              template: the-clock,
              text: 'Se fija el plazo, en voz alta: qué pasa, y cuándo, si nadie lo impide.',
              expect: 'Un tiempo con el que el lector pueda contar hacia atrás.',
              trap: 'Un plazo vago. “Pronto” no es una cuenta atrás.',
              pivot: 'Haz que el villano lo fije, a la cara del héroe.',
            }
          - {
              id: clock-half,
              name: 'Quedan dos días',
              at: 40,
              lane: clock,
              template: the-clock,
              text: 'Ha pasado la mitad del tiempo, y el héroe está más lejos que al principio.',
              expect: 'La cuenta, dicha otra vez, y lo que costó el día perdido.',
              trap: 'Olvidarse de la cuenta atrás durante capítulos. Empieza un capítulo con la hora.',
              pivot: 'Deja que pase una noche en la página, y que el héroe no duerma.',
            }
          - {
              id: clock-late,
              name: 'El último día',
              at: 64,
              lane: clock,
              template: the-clock,
              text: 'El plazo se adelanta: el tiempo con el que contaban ha desaparecido.',
              expect: 'La cuenta atrás da un salto, y todos los planes tienen que cambiar.',
              trap: 'Un salto que sale de la nada. Que lo cause el villano, o un error del propio héroe.',
              pivot: 'Haz que la última victoria del héroe sea lo que lo adelantó.',
            }
          - {
              id: clock-last,
              name: 'La última hora',
              at: 88,
              lane: clock,
              template: the-clock,
              promise: true,
              text: 'La última hora, casi en tiempo real.',
              expect: 'La cuenta atrás al minuto, y el héroe llegando sin un instante de margen.',
              trap: 'Ganarle al reloj con tiempo de sobra.',
              pivot: 'Alterna entre el reloj y el héroe hasta que los dos se encuentren.',
            }
      - id: weeks
        label: 'Semanas'
        description: 'Una mecha más lenta: el juicio, las elecciones, la fecha de lanzamiento.'
        example: 'El juicio empieza dentro de tres semanas, y la única testigo ha desaparecido.'
        beats:
          - {
              id: clock-start,
              name: 'Empieza la cuenta atrás',
              at: 14,
              lane: clock,
              template: the-clock,
              text: 'Se fija el plazo, en voz alta: qué pasa, y cuándo, si nadie lo impide.',
              expect: 'Una fecha hacia la que el lector pueda contar.',
              trap: 'Una fecha tan lejana que nadie la siente. Haz que la primera semana cueste algo.',
              pivot: 'Haz que el villano la fije, a la cara del héroe.',
            }
          - {
              id: clock-half,
              name: 'Quedan dos semanas',
              at: 40,
              lane: clock,
              template: the-clock,
              text: 'El tiempo se va, y el héroe está más lejos que al principio.',
              expect: 'La fecha, dicha otra vez, y lo que costó la semana perdida.',
              trap: 'Días que pasan fuera de la página sin que se pierda nada.',
              pivot: 'Pon la fecha en algún sitio donde el héroe la vea cada mañana.',
            }
          - {
              id: clock-late,
              name: 'Los últimos días',
              at: 64,
              lane: clock,
              template: the-clock,
              text: 'El plazo se adelanta: el tiempo con el que contaban ha desaparecido.',
              expect: 'La cuenta atrás da un salto, y las semanas se vuelven días.',
              trap: 'Un salto que sale de la nada. Que lo cause el villano, o un error del propio héroe.',
              pivot: 'Haz que la última victoria del héroe sea lo que lo adelantó.',
            }
          - {
              id: clock-last,
              name: 'El último día',
              at: 88,
              lane: clock,
              template: the-clock,
              promise: true,
              text: 'El último día, hora a hora.',
              expect: 'La mecha lenta consumiéndose hasta la última hora, y el héroe llegando sin un instante de margen.',
              trap: 'Ganarle al reloj con tiempo de sobra.',
              pivot: 'Cuenta el último día en horas, y luego en minutos.',
            }
  - id: deadline
    step: clock
    type: text
    after: clock
    question: 'El plazo en una línea'
    placeholder: 'Setenta y dos horas hasta que liberen el virus en la cumbre.'
    into: note.ticking-clock
  - id: stakes
    step: clock
    question: '¿Qué está en juego?'
    why: 'Fija hasta dónde sube la línea de lo que está en juego en la curva de abajo, un escalón con cada tarjeta de la cuenta atrás.'
    default: many
    choices:
      - id: someone
        label: 'Alguien a quien quiere'
        description: 'Una sola vida, y es el héroe quien puede perderla.'
        example: 'Su hijo, si no se paga el rescate antes del domingo.'
      - id: many
        label: 'Muchas vidas'
        description: 'Un edificio, una ciudad, un avión lleno de desconocidos.'
        example: 'Todos los pasajeros del metro en la hora punta de la mañana.'
        beats:
          - {
              id: make-it-personal,
              name: 'Hazlo personal',
              at: 45,
              lane: hero,
              text: 'La amenaza alcanza a alguien a quien el héroe quiere: los desconocidos son demasiados para sentirlos.',
              trap: 'Un héroe que salva una ciudad a la que ni una sola vez mira.',
            }
      - id: everyone
        label: 'Todo el mundo'
        description: 'Un país, el mundo, el orden de las cosas.'
        example: 'Las elecciones, y con ellas el país.'
        beats:
          - {
              id: make-it-personal,
              name: 'Hazlo personal',
              at: 45,
              lane: hero,
              text: 'La amenaza alcanza a alguien a quien el héroe quiere: el mundo es demasiado grande para sentirlo.',
              trap: 'Lo que está en juego es tan grande que se vuelve abstracto. Muestra una cara.',
            }
  - id: stakes-line
    step: clock
    type: text
    after: stakes
    question: 'En una línea'
    placeholder: 'Todos los pasajeros del metro en la hora punta de la mañana.'
    into: note.the-stakes
  - id: hero
    step: hero
    type: name
    question: 'El héroe'
    called: 'el protagonista'
    placeholder: 'Ruth'
    into: cast.lead
  - id: hero-fears
    step: hero
    type: text
    question: 'A qué teme más el héroe'
    why: 'El villano lo encontrará. Va a la página del héroe en el Cuaderno.'
    placeholder: 'Llegar tarde, otra vez.'
    into: cast.lead.fears
  - id: ally
    step: hero
    type: name
    question: 'Quién lo ayuda'
    called: 'el aliado'
    placeholder: 'Sam'
    into: cast.ally
  - id: twist
    step: twist
    question: '¿Cuál es el giro?'
    why: 'Cada uno añade dos tarjetas: la pista, sembrada pronto y a la vista, y el giro que la resuelve.'
    choices:
      - id: open
        label: 'Que me encuentre'
        description: 'Una pista y un giro que rellenarás cuando el libro te diga cuáles son.'
        beats:
          - {
              id: plant,
              name: 'La pista a la vista',
              at: 30,
              lane: hero,
              text: 'Algo que el lector ve y no sopesa, en una escena ocupada en otra cosa.',
              expect: 'Juego limpio: en una segunda lectura, siempre estuvo ahí.',
              trap: 'Una pista tan evidente que el giro se adivina, o tan escondida que parece una trampa.',
            }
          - {
              id: twist,
              name: 'El giro',
              at: 70,
              lane: villain,
              template: the-twist,
              promise: true,
              text: 'Lo que el héroe, y el lector, entendían mal desde el principio.',
              expect: 'Un giro que cambia el pasado, no solo el futuro.',
              trap: 'Un giro que el libro nunca se ganó.',
              pivot: 'Revélalo a través de la pista, no de una confesión.',
            }
      - id: ally
        label: 'El aliado es el enemigo'
        description: 'Quien ayuda trabaja para el otro bando.'
        beats:
          - {
              id: plant,
              name: 'Una nota falsa en {{cast.ally}}',
              at: 30,
              lane: hero,
              text: 'Algo que {{cast.ally}} dice o sabe y que no encaja, mostrado y pasado por alto.',
              expect: 'Juego limpio: en una segunda lectura, siempre estuvo ahí.',
              trap: 'Un aliado demasiado servicial, demasiado pronto. Los lectores ya lo han visto.',
            }
          - {
              id: twist,
              name: '{{cast.ally}} estaba con ellos',
              at: 70,
              lane: villain,
              template: the-twist,
              promise: true,
              text: 'La persona en quien confiaba el héroe ha estado informando al otro bando.',
              expect: 'Cada escena con {{cast.ally}} se lee distinto ahora.',
              trap: 'Un traidor sin motivo. Dale uno con el que el lector esté medio de acuerdo.',
              pivot: 'Haz que el héroe lo descubra confiando en él una última vez.',
            }
      - id: trap
        label: 'La victoria era el plan'
        description: 'La victoria del héroe era lo que el villano quería desde el principio.'
        beats:
          - {
              id: plant,
              name: 'Demasiado fácil',
              at: 45,
              lane: hero,
              text: 'Un paso que sale mejor de lo que debería, y un héroe demasiado aliviado para preguntarse por qué.',
              expect: 'Juego limpio: en una segunda lectura, siempre estuvo ahí.',
              trap: 'Señalarlo. Deja que el alivio lo esconda.',
            }
          - {
              id: twist,
              name: 'Era una trampa',
              at: 70,
              lane: villain,
              template: the-twist,
              promise: true,
              text: 'La victoria era el plan del villano: el héroe le hizo el trabajo.',
              expect: 'El punto medio, del revés.',
              trap: 'Un villano que lo tenía todo previsto. Déjale una cosa que no vio venir.',
              pivot: 'Haz que el villano le dé las gracias al héroe.',
            }
      - id: wrong
        label: 'La amenaza equivocada'
        description: 'El héroe ha estado intentando detener lo que no era.'
        beats:
          - {
              id: plant,
              name: 'El detalle que no encaja',
              at: 30,
              lane: hero,
              text: 'Un hecho que no encaja en ninguna teoría, apartado para más tarde.',
              expect: 'Juego limpio: en una segunda lectura, siempre estuvo ahí.',
              trap: 'Un detalle que nadie habría podido interpretar. Tiene que señalar a algún sitio.',
            }
          - {
              id: twist,
              name: 'El verdadero objetivo',
              at: 70,
              lane: villain,
              template: the-twist,
              promise: true,
              text: 'La amenaza nunca estuvo donde miraban, y la cuenta atrás era para otra cosa.',
              expect: 'Todo lo que hizo el héroe fue un paso en la dirección equivocada, y aun así importó.',
              trap: 'Tirar todo el libro a la basura. Que la persecución equivocada le haya enseñado algo.',
              pivot: 'Haz que el detalle apartado sea la clave.',
            }
      - id: inside
        label: 'El héroe forma parte de ello'
        description: 'La amenaza se remonta a algo que el héroe hizo, o fue.'
        beats:
          - {
              id: plant,
              name: 'Un nombre del pasado',
              at: 30,
              lane: hero,
              text: 'Algo del pasado del héroe aparece y se deja de lado.',
              expect: 'Juego limpio: en una segunda lectura, siempre estuvo ahí.',
              trap: 'Un pasado del que el lector nunca ha oído hablar. Muéstralo antes de que importe.',
            }
          - {
              id: twist,
              name: 'Siempre se trató de {{cast.lead}}',
              at: 70,
              lane: villain,
              template: the-twist,
              promise: true,
              text: 'La amenaza se remonta al héroe: un caso antiguo, un viejo error, un yo de otro tiempo.',
              expect: 'El plan del villano apuntaba al héroe desde la primera página.',
              trap: 'Hacer que todo gire en torno al héroe y olvidar lo que está en juego.',
              pivot: 'Haz que el villano le diga al héroe lo que hizo, y que tenga razón.',
            }
  - id: pov
    step: shape
    question: 'Puntos de vista'
    why: 'Con el punto de vista del villano, el lector sabe lo que el héroe no sabe, y lo teme.'
    choices:
      - id: one
        label: 'Uno'
      - id: two
        label: 'Héroe y antagonista'
        pov: [cast.lead, cast.antagonist]
        beats:
          - {
              id: villain-inside,
              name: 'A través de los ojos de {{cast.antagonist}}',
              at: 30,
              lane: villain,
              pov: cast.antagonist,
              text: 'El plan desde dentro: lo que quiere, y por qué tiene sentido para él.',
              trap: 'Un villano que explica el plan. Muestra un acto concreto, y lo que le cuesta.',
            }
          - {
              id: villain-learns,
              name: '{{cast.antagonist}} descubre a {{cast.lead}}',
              at: 42,
              lane: villain,
              pov: cast.antagonist,
              text: 'El otro bando averigua quién se interpone, y cambia el plan.',
              trap: 'Un villano que solo reacciona. Haz que él haga la mejor jugada.',
            }
          - {
              id: villain-ahead,
              name: '{{cast.antagonist}}, ganando',
              at: 76,
              lane: villain,
              pov: cast.antagonist,
              text: 'El villano en lo más alto, seguro del final, y la única cosa que no ha visto.',
              trap: 'Regodearse. Que esté tranquilo, y que sea amable con alguien.',
            }
      - id: several
        label: 'Varios'
---
