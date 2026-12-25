---
template: book
name: 'Ciencia ficción'
description: 'Un “¿y si…?” y sus consecuencias, una tecnología con sus límites y la sociedad que moldea.'
genre: science-fiction
start: beats
subtemplates:
  chapters: [part-opener]
  scenes: [the-everyday-future, first-contact, the-cost-of-technology, the-discovery, the-battle]
  entries: [technology, faction]
  notes: [what-if]
defaults:
  scene: null
  entry:
    faction: faction
    technology: technology
steps:
  - id: what-if
    title: 'El “¿y si…?”'
    description: 'El único cambio sobre el que se construye este mundo.'
    tip: 'Cambia una cosa y síguela hasta el final. El lector perdona una premisa imposible; no perdona una consecuencia que el libro olvidó.'
  - id: technology
    title: 'La tecnología y su precio'
    description: 'Lo que hace posible el “¿y si…?”, lo que no puede hacer, y quién lo paga.'
    tip: 'Trata la tecnología como un personaje con reglas. Muéstrala funcionando en un momento corriente antes de que funcione en uno extraordinario, y haz que su precio recaiga en alguien a quien el lector conozca.'
  - id: world
    title: 'El mundo que cambia'
    description: 'Quién dirige este mundo, quién se beneficia del cambio y quién se queda fuera.'
    tip: 'Una tecnología cambia quién tiene el poder antes de cambiar cualquier otra cosa. Pregúntate quién lucharía por conservarla, y quién lo arriesgaría todo por detenerla.'
  - id: lead
    title: 'El protagonista'
    description: 'Quién vive dentro del cambio, y por qué le toca a él enfrentarse a él.'
    tip: 'Pon al protagonista cerca de la tecnología: alguien que la fabrica, la vende, la vigila o vive de ella. Un protagonista que solo mira se convierte en guía turístico.'
  - id: shape
    title: 'Puntos de vista y extensión'
    tip: 'El libro tiene dos partes, antes y después del punto medio, donde el protagonista deja de reaccionar ante el mundo y empieza a actuar sobre él.'
ask:
  - id: what-if
    step: what-if
    type: text
    question: 'Qué tiene de distinto este mundo, en una línea'
    why: 'Va a la nota Qué pasaría si: el cambio que cada capítulo tiene que llevar hasta el final.'
    placeholder: 'Los recuerdos se pueden copiar y vender, y los pobres venden los suyos para comer.'
    into: note.what-if
  - id: technology
    step: technology
    type: name
    question: 'La tecnología'
    called: 'la tecnología'
    placeholder: 'El grifo Leteo'
    into: cast.technology
  - id: does
    step: technology
    type: text
    question: 'Qué hace'
    why: 'Va a la ficha de la tecnología, junto a sus límites y su precio: las reglas que el libro respeta.'
    placeholder: 'Una aguja detrás de la oreja copia un recuerdo, y borra el original.'
    into: cast.technology.rule
  - id: costs
    step: technology
    type: text
    question: 'Quién lo paga'
    placeholder: 'Los que venden: cada venta deja un hueco que no saben nombrar.'
    into: cast.technology.costs
  - id: society
    step: world
    type: name
    question: 'Quién tiene el poder'
    called: 'el poder'
    placeholder: 'La Bolsa'
    into: cast.society
  - id: keeps
    step: world
    type: text
    question: 'Qué quieren conservar'
    placeholder: 'Una ciudad que por la mañana ha olvidado cada disturbio.'
    into: cast.society.purpose
  - id: contact
    step: world
    question: '¿Alguien, o algo, no humano?'
    why: 'Un primer contacto es una promesa: el lector esperará el encuentro. Añade la tarjeta donde cae.'
    choices:
      - { id: none, label: 'No', description: 'La historia es solo nuestra.' }
      - id: alien
        label: 'Un alienígena'
        description: 'Una mente de otro lugar, con sus propias razones.'
        beats:
          - {
              id: first-contact,
              name: 'Primer contacto',
              at: 30,
              lane: plot,
              pov: cast.lead,
              template: first-contact,
              answers: { other: alien },
              promise: true,
              text: '{{cast.lead}} conoce al alienígena, y ninguno de los dos entiende lo que ha encontrado.',
              expect: 'Un encuentro que cambia lo que significa ser humano en este libro.',
              trap: 'Un alienígena que es un humano disfrazado. Dale deseos que el lector no pueda adivinar.',
            }
      - id: machine
        label: 'Una mente artificial'
        description: 'Algo que construyeron las personas y que ya no hace solo aquello para lo que se construyó.'
        beats:
          - {
              id: first-contact,
              name: 'Primer contacto',
              at: 30,
              lane: plot,
              pov: cast.lead,
              template: first-contact,
              answers: { other: machine },
              promise: true,
              text: '{{cast.lead}} conoce a la máquina como alguien, no como algo, por primera vez.',
              expect: 'Un encuentro que cambia lo que significa ser humano en este libro.',
              trap: 'Una máquina que es un humano con voz metálica. Dale deseos que el lector no pueda adivinar.',
            }
  - id: lead
    step: lead
    type: name
    question: 'El protagonista'
    called: 'el protagonista'
    placeholder: 'Inés Varga'
    into: cast.lead
  - id: wants
    step: lead
    type: text
    question: 'Qué quiere al principio'
    placeholder: 'Recomprar el único recuerdo de su madre, que vendió a los dieciséis.'
    into: cast.lead.wants
  - id: antagonist
    step: lead
    type: name
    question: 'Quién se le opone'
    called: 'el antagonista'
    placeholder: 'La directora Osei'
    into: cast.antagonist
  - id: believes
    step: lead
    type: text
    question: 'Por qué está seguro de tener razón'
    placeholder: 'El olvido es una misericordia. Una ciudad que recuerda arde.'
    into: cast.antagonist.believes
  - id: pov
    step: shape
    question: 'Puntos de vista'
    why: 'Con el punto de vista del antagonista, el lector ve el mundo desde arriba, y por qué no debe cambiar.'
    choices:
      - id: one
        label: 'Uno'
        description: 'El del protagonista, de principio a fin.'
      - id: two
        label: 'Protagonista y antagonista'
        pov: [cast.lead, cast.antagonist]
        beats:
          - {
              id: the-view-from-above,
              name: 'La vista desde arriba',
              at: 20,
              lane: world,
              pov: cast.antagonist,
              text: 'El mundo tal como lo ven quienes lo dirigen, y por qué tiene que seguir como está.',
              trap: 'Un antagonista que sabe que se equivoca. Cree que está protegiendo a la gente.',
            }
          - {
              id: the-antagonist-moves,
              name: '{{cast.antagonist}} mueve ficha',
              at: 70,
              lane: plot,
              pov: cast.antagonist,
              text: 'El antagonista decide que hay que detener a {{cast.lead}}, y tiene los medios para hacerlo.',
            }
      - id: several
        label: 'Varios'
        description: 'Vidas a distintas alturas del mismo mundo.'
  - id: languages
    step: shape
    question: 'Lenguas inventadas'
    choices:
      - id: none
        label: 'Por ahora no'
      - id: some
        label: 'Algunas propias'
        extensions: [languages]
---
