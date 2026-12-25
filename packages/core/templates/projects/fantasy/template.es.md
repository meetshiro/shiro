---
template: book
name: 'Fantasía'
description: 'El viaje del héroe, magia con reglas y un precio, facciones y lugares que merecen un mapa.'
genre: fantasy
start: beats
subtemplates:
  chapters: [part-opener]
  scenes: [the-call, the-threshold, the-price-of-magic, the-battle, the-return]
  entries: [magic, faction]
  notes: [quest]
defaults:
  scene: null
  entry:
    faction: faction
    magic: magic
steps:
  - id: world
    title: 'El mundo y su magia'
    description: 'Lo que la magia puede hacer aquí, y lo que cuesta. El resto del libro se apoya en ello.'
    tip: 'Son los límites los que hacen interesante la magia, no los poderes. Decide lo que nunca podrá hacer y lo que cuesta cada uso antes de que el héroe la use por primera vez: el lector perdona mucho, pero no una regla rota para salvar la trama.'
  - id: hero
    title: 'El héroe'
    description: 'Quién deja su hogar, y qué le falta que el viaje le hará encontrar.'
    tip: 'Dale al héroe un deseo que pueda decir en voz alta y una necesidad que no puede ver. La búsqueda responde al primero; el arco interior, a la segunda, casi siempre a costa del primero.'
  - id: quest
    title: 'La búsqueda'
    description: 'Qué hay que encontrar, alcanzar o detener, y quién se interpone.'
    tip: 'Haz el objetivo lo bastante concreto para ponerlo en un mapa, y lo que está en juego lo bastante cerca para que duela. El mundo en peligro es el decorado; el hogar del héroe en peligro es la historia.'
  - id: mentor
    title: 'El mentor'
    description: 'Quién le da al héroe lo que necesita para partir, y qué es de él.'
    tip: 'Un mentor que se queda hasta el final hace el trabajo del héroe. La mayoría de los viajes se llevan al mentor antes de la odisea, para que el héroe la afronte solo con lo que le enseñaron.'
  - id: shape
    title: 'Puntos de vista y extensión'
    tip: 'El libro va en partes, una por cada acto del viaje: el hogar, el mundo de la búsqueda, el camino de regreso. Un capítulo en el campamento del enemigo le muestra al lector un peligro que el héroe aún no puede ver.'
ask:
  - id: rule
    step: world
    type: text
    question: 'Lo que puede hacer la magia, y quién puede usarla'
    why: 'Va a la ficha Magia, junto a sus límites y su precio: la regla que respeta todo el libro.'
    placeholder: 'Los cantores pueden sacar fuego de cualquier cosa que haya ardido alguna vez.'
    into: cast.magic.rule
  - id: price
    step: world
    type: text
    question: 'Lo que cuesta'
    placeholder: 'Cada canción se lleva un recuerdo, y el cantor nunca sabe cuál.'
    into: cast.magic.costs
  - id: cost
    step: world
    question: '¿Cuán alto es el precio?'
    why: 'Fija hasta dónde sube la línea del precio en la curva de abajo: lo que ha costado la magia en cada giro del libro.'
    default: dear
    choices:
      - {
          id: small,
          label: 'Un poco, cada vez',
          description: 'Cansancio, una prenda, un peaje lento. Sus límites importan más que su precio.',
        }
      - id: dear
        label: 'Muy caro'
        description: 'Años, recuerdos, sangre. Cada uso es una decisión.'
        beats:
          - {
              id: someone-who-paid,
              name: 'Alguien que pagó',
              at: 21,
              lane: quest,
              pov: cast.lead,
              text: 'Alguien que usó la magia, y pagó por ello, le muestra a {{cast.lead}} lo que el precio le hace a una persona.',
              expect: 'El precio de la magia, visto antes de que el héroe lo pague por primera vez.',
              trap: 'Una advertencia que el héroe ignora sin motivo.',
            }
      - id: everything
        label: 'Todo, al final'
        description: 'Llega la hora de pagar, y el héroe paga.'
        beats:
          - {
              id: someone-who-paid,
              name: 'Alguien que pagó',
              at: 21,
              lane: quest,
              pov: cast.lead,
              text: 'Alguien que usó la magia, y pagó por ello, le muestra a {{cast.lead}} lo que el precio le hace a una persona.',
              expect: 'El precio de la magia, visto antes de que el héroe lo pague por primera vez.',
              trap: 'Una advertencia que el héroe ignora sin motivo.',
            }
          - {
              id: the-full-price,
              name: 'El precio completo',
              at: 92,
              lane: inner,
              pov: cast.lead,
              template: the-price-of-magic,
              answers: { payer: lead },
              promise: true,
              text: '{{cast.lead}} paga lo que la magia siempre dijo que costaría.',
              expect: 'El precio que prometió el libro, pagado cuando más cuesta.',
              trap: 'Un precio perdonado al final. La regla era una promesa.',
            }
  - id: languages
    step: world
    question: 'Lenguas inventadas'
    choices:
      - id: none
        label: 'Por ahora no'
      - id: some
        label: 'Algunas propias'
        extensions: [languages]
  - id: hero
    step: hero
    type: name
    question: 'El héroe'
    called: 'el protagonista'
    placeholder: 'Alondra'
    into: cast.lead
  - id: wants
    step: hero
    type: text
    question: 'Qué quiere al principio'
    placeholder: 'Que la dejen en paz en la forja.'
    into: cast.lead.wants
  - id: needs
    step: hero
    type: text
    question: 'Qué necesita en realidad'
    why: 'Es el carril del arco interior: el cambio que fuerza la odisea y demuestra el regreso.'
    placeholder: 'Confiar en alguien que no sea ella misma.'
    into: cast.lead.needs
  - id: goal
    step: quest
    type: text
    question: 'Qué hay que encontrar, alcanzar o detener'
    why: 'Va a la nota La búsqueda: el objetivo hacia el que avanza cada capítulo, o del que se aleja.'
    placeholder: 'Llevar la última brasa hasta la montaña antes de que el largo invierno apague todos los fuegos.'
    into: note.quest
  - id: enemy
    step: quest
    type: name
    question: 'El enemigo'
    called: 'el enemigo'
    placeholder: 'El Rey Pálido'
    into: cast.antagonist
  - id: enemy-wants
    step: quest
    type: text
    question: 'Lo que quiere el enemigo'
    placeholder: 'Un mundo sin fuego, donde nada vuelva a cambiar jamás.'
    into: cast.antagonist.wants
  - id: mentor
    step: mentor
    type: name
    question: 'El mentor'
    called: 'el mentor'
    placeholder: 'La vieja Maud'
    into: cast.mentor
  - id: gift
    step: mentor
    type: text
    question: 'Lo que le da al héroe'
    placeholder: 'La primera canción, y la advertencia que la acompaña.'
    into: cast.mentor.teaches
  - id: fate
    step: mentor
    question: 'Qué es del mentor'
    why: 'Perder al mentor suele ser la primera pérdida real del héroe. Añade la tarjeta donde ocurre.'
    default: falls
    choices:
      - id: falls
        label: 'Cae'
        description: 'Muere, o se lo llevan, antes de la odisea.'
        beats:
          - {
              id: mentor-lost,
              name: 'La pérdida de {{cast.mentor}}',
              at: 44,
              lane: inner,
              pov: cast.lead,
              text: '{{cast.mentor}} ya no está, y {{cast.lead}} debe seguir solo con lo que aprendió.',
              expect: 'Una pérdida que deja al héroe solo ante la odisea.',
              trap: 'Una muerte solo por el duelo. Tiene que quitarle la ayuda en la que se apoya el héroe.',
              pivot: 'Haz que la última lección del mentor sea la que el héroe rechazó.',
            }
      - id: leaves
        label: 'Se marcha'
        description: 'Sigue su propio camino en el umbral; el héroe continúa sin él.'
        beats:
          - {
              id: mentor-leaves,
              name: 'Sin {{cast.mentor}}',
              at: 28,
              lane: inner,
              pov: cast.lead,
              text: '{{cast.mentor}} no irá más lejos, y {{cast.lead}} sigue solo.',
              expect: 'Una despedida que es una prueba: el héroe tiene que elegir seguir adelante.',
              trap: 'Un mentor que se va sin una razón propia.',
            }
      - id: betrays
        label: 'Traiciona'
        description: 'Servía a otro desde el principio.'
        beats:
          - {
              id: mentor-betrays,
              name: 'La traición de {{cast.mentor}}',
              at: 46,
              lane: quest,
              pov: cast.lead,
              promise: true,
              text: '{{cast.mentor}} servía a {{cast.antagonist}}, o a una causa propia, y la búsqueda está vendida.',
              expect: 'Una traición que, mirando atrás, estaba en cada lección.',
              trap: 'Una traición sin ninguna señal previa. Siembra la duda pronto.',
              pivot: 'Haz que el mentor crea que la traición salva al héroe.',
            }
      - id: stays
        label: 'Se queda hasta el final'
        description: 'Junto al héroe hasta el último momento, y aun así no basta.'
  - id: pov
    step: shape
    question: 'Puntos de vista'
    why: 'Con el punto de vista del enemigo, el lector ve venir el peligro, y lee para ver cómo el héroe le hace frente.'
    choices:
      - id: one
        label: 'Uno'
        description: 'El del héroe, de principio a fin.'
      - id: two
        label: 'Héroe y señor oscuro'
        pov: [cast.lead, cast.antagonist]
        beats:
          - {
              id: the-enemy-stirs,
              name: '{{cast.antagonist}} se agita',
              at: 4,
              lane: quest,
              pov: cast.antagonist,
              text: 'Lejos del hogar del héroe, el enemigo hace el primer movimiento.',
              trap: 'Un villano que explica el plan. Muestra lo que hace, y lo que teme.',
            }
          - {
              id: the-enemy-closes,
              name: '{{cast.antagonist}} se acerca',
              at: 40,
              lane: quest,
              pov: cast.antagonist,
              text: 'El enemigo se entera de la búsqueda, y se vuelve hacia ella.',
            }
          - {
              id: the-enemy-wins,
              name: 'La victoria de {{cast.antagonist}}',
              at: 72,
              lane: quest,
              pov: cast.antagonist,
              text: 'El enemigo gana algo que el héroe no puede recuperar, y cree que la guerra ha terminado.',
            }
      - id: several
        label: 'Varios'
        description: 'Una compañía, cada uno con un tramo del camino.'
---
