---
template: book
name: 'Terror'
description: 'La angustia antes del monstruo: las reglas de la amenaza, la escalada en cada acto y el detalle que no encaja.'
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
    title: 'Las reglas'
    description: 'Qué acecha el libro, a quién acecha y qué puede y qué no puede hacer.'
    tip: 'Escribe las reglas antes del primer susto, y respétalas. El miedo nace de las reglas que el lector conoce a medias; la angustia, de la que todavía no ha aprendido.'
  - id: wrong
    title: 'Lo primero que va mal'
    description: 'Dónde empieza lo que va mal, tan pequeño que se puede explicar.'
    tip: 'Hazlo tan pequeño que una persona sensata lo pasaría por alto. El lector no lo hará.'
  - id: dread
    title: 'Angustia'
    description: 'Cómo crece el miedo, y cuánto tiempo se mantiene el monstruo fuera de la vista.'
    tip: 'Cada página en la que el monstruo no se ve, el lector lo construye por ti, y peor. Muéstralo tarde, y muestra menos de lo que esperan.'
  - id: reveal
    title: 'La revelación'
    description: 'Qué hay detrás, y la pista que señala hacia allí primero.'
    tip: 'La revelación debe explicar las reglas, no hacer desaparecer el miedo. Deja una cosa que nadie pueda explicar.'
  - id: ending
    title: 'Final y extensión'
    tip: 'Los lectores de terror perdonan un final oscuro, nunca uno barato. Lo que sobreviva debería haber pagado por ello.'
ask:
  - id: premise
    step: rules
    type: text
    question: 'La historia en una línea'
    why: 'Va a la nota de premisa del libro: la línea a la que volver cuando una escena se olvida de dar miedo.'
    placeholder: 'Una enfermera de noche acepta un trabajo en una casa donde todos los relojes se paran en el mismo minuto.'
    into: note.premise
  - id: lead
    step: rules
    type: name
    question: 'A quién le pasa'
    called: 'el protagonista'
    placeholder: 'Ada'
    into: cast.lead
  - id: threat
    step: rules
    type: name
    question: 'Qué los acecha'
    called: 'la amenaza'
    placeholder: 'El Inquilino'
    into: cast.threat
  - id: rules
    step: rules
    type: text
    question: 'Qué puede y qué no puede hacer'
    why: 'Va a la nota Las reglas. El lector le perdona todo a un monstruo, salvo que rompa sus propias reglas.'
    placeholder: 'Solo puede entrar donde lo han invitado, y recuerda cada invitación.'
    into: note.threat-rules
  - id: wrong
    step: wrong
    question: '¿Dónde empieza lo que va mal?'
    why: 'Fija la tarjeta de lo primero que va mal, y el tipo de terror que es el libro.'
    choices:
      - id: place
        label: 'En el lugar'
        description: 'Una casa, una carretera, un pueblo: algo en él se ha movido.'
        beats:
          - {
              id: first-wrong-thing,
              name: 'Lo primero que va mal',
              at: 5,
              lane: threat,
              template: the-first-wrong-thing,
              promise: true,
              text: 'Algo en el lugar no está bien: movido, abierto, ahí donde antes no estaba.',
              expect: 'Inquietud antes del miedo: algo pequeño, que se siente y se explica.',
              trap: 'Una puerta que se cierra de golpe. Demasiado fuerte, demasiado pronto.',
              pivot: 'Haz que lo pongan en su sitio, y al día siguiente vuelva a estar mal.',
            }
      - id: someone
        label: 'En alguien'
        description: 'Alguien a quien quieren dice o hace algo que nunca haría.'
        beats:
          - {
              id: first-wrong-thing,
              name: 'Lo primero que va mal',
              at: 5,
              lane: threat,
              template: the-first-wrong-thing,
              promise: true,
              text: 'Alguien cercano hace algo que nunca haría, y no lo recuerda.',
              expect: 'Inquietud antes del miedo: algo pequeño, que se siente y se explica.',
              trap: 'Alguien claramente poseído. Que siempre se pueda negar.',
              pivot: 'Que sea algo amable, hecho de forma extraña.',
            }
      - id: world
        label: 'En el mundo'
        description: 'Los animales, el tiempo, las noticias: todo un poco raro a la vez.'
        beats:
          - {
              id: first-wrong-thing,
              name: 'Lo primero que va mal',
              at: 5,
              lane: threat,
              template: the-first-wrong-thing,
              promise: true,
              text: 'Todo está un poco raro a la vez: los pájaros, la marea, los vecinos de al lado.',
              expect: 'Inquietud antes del miedo: algo pequeño, que se siente y se explica.',
              trap: 'Decir que el mundo ha cambiado. Muestra la única cosa que nadie más menciona.',
              pivot: 'Haz que un niño o un animal lo note primero.',
            }
      - id: mind
        label: 'En ellos'
        description: 'Tiempo perdido, un recuerdo que no encaja: no pueden fiarse de sí mismos.'
        beats:
          - {
              id: first-wrong-thing,
              name: 'Lo primero que va mal',
              at: 5,
              lane: threat,
              template: the-first-wrong-thing,
              promise: true,
              text: 'Un hueco en su propio día: tiempo perdido, o un recuerdo que no encaja.',
              expect: 'Inquietud antes del miedo: algo pequeño, que se siente y se explica.',
              trap: 'Decirnos que no son de fiar. Muestra el hueco y deja que el lector dude con ellos.',
              pivot: 'Haz que otra persona lo recuerde de otra manera.',
            }
  - id: dread
    step: dread
    question: '¿Cómo crece la angustia?'
    why: 'Fija hasta dónde sube la línea de la angustia en la curva de abajo, y cuándo se ve al monstruo. Llévalo más tarde: cuanto más tiempo siga fuera de la vista, peor.'
    default: creeping
    choices:
      - id: quiet
        label: 'Silenciosa'
        description: 'Inquietud y duda; puede que la amenaza nunca se vea entera.'
        moves: { monster-seen: 86 }
      - id: creeping
        label: 'Progresiva'
        description: 'Una construcción lenta, y luego el horror cae, y sigue cayendo.'
      - id: relentless
        label: 'Implacable'
        description: 'Miedo desde los primeros capítulos, y cadáveres en la página.'
        moves: { monster-seen: 60 }
        beats:
          - {
              id: first-death,
              name: 'La primera muerte',
              at: 33,
              lane: threat,
              text: 'Alguien muere, y la amenaza es real.',
              expect: 'La prueba, pronto, de que nadie está a salvo.',
              trap: 'La muerte de alguien a quien el lector no llegó a conocer. Llévate a alguien que empezaba a caerle bien.',
              pivot: 'Haz que ocurra a plena luz del día.',
            }
  - id: reveal
    step: reveal
    question: '¿Qué hay detrás?'
    why: 'Añade dos tarjetas en el carril de lo que pasó antes: un rastro sembrado pronto, y la revelación que lo resuelve.'
    choices:
      - id: past
        label: 'Algo que se hizo hace mucho'
        description: 'Un crimen, un entierro, una promesa rota, en este lugar.'
        beats:
          - {
              id: trace,
              name: 'Un rastro de lo que pasó',
              at: 35,
              lane: past,
              text: 'Una fotografía, una tumba, un nombre tachado: el pasado asoma, y nadie pregunta.',
              trap: 'Una pista que se explica sola. Que todavía no signifique nada.',
            }
          - {
              id: the-reveal,
              beat: 'Segundo punto de giro',
              name: 'Lo que pasó aquí',
              at: 75,
              lane: past,
              promise: true,
              text: 'Sale a la luz el viejo crimen, y por fin las reglas tienen sentido.',
              expect: 'La verdad que explica las reglas, y lo empeora todo.',
              trap: 'Hacer desaparecer el miedo con explicaciones. Responde al porqué, y deja el qué.',
              pivot: 'Haz que lo encuentren con su propia letra, o en su propia familia.',
            }
      - id: them
        label: 'Algo que hicieron'
        description: 'El protagonista lo trajo consigo, y lo ha estado ocultando.'
        beats:
          - {
              id: trace,
              name: 'De lo que no quieren hablar',
              at: 35,
              lane: past,
              text: 'El protagonista cambia de tema, y el lector se da cuenta.',
              trap: 'Ocultárselo al lector con un truco. Ocúltalo como lo oculta el protagonista.',
            }
          - {
              id: the-reveal,
              beat: 'Segundo punto de giro',
              name: 'Lo que hicieron',
              at: 75,
              lane: past,
              promise: true,
              text: 'Sale a la luz el secreto del protagonista: fue él quien lo trajo.',
              expect: 'La verdad que explica las reglas, y lo empeora todo.',
              trap: 'Un secreto que convierte al protagonista en otra persona. Debería ser la persona que conocíamos, vista entera.',
              pivot: 'Haz que sea la amenaza quien lo cuente.',
            }
      - id: chosen
        label: 'Fueron elegidos'
        description: 'Los quería desde el principio, por una razón que odiarán.'
        beats:
          - {
              id: trace,
              name: 'Por qué ellos',
              at: 35,
              lane: past,
              text: 'Una señal de que vino a por ellos en concreto, tomada por casualidad.',
              trap: 'Una profecía. Que sea pequeño y humano: un nombre, una fecha, un parecido.',
            }
          - {
              id: the-reveal,
              beat: 'Segundo punto de giro',
              name: 'Por qué vino a por ellos',
              at: 75,
              lane: past,
              promise: true,
              text: 'Descubren lo que quería desde el principio, y odian la razón.',
              expect: 'La verdad que explica las reglas, y lo empeora todo.',
              trap: 'Una razón que los hace especiales. Haz que los vuelva culpables, o simplemente desafortunados.',
              pivot: 'Que la razón sea algo que aman.',
            }
      - id: none
        label: 'Nada lo explica'
        description: 'Ni razón ni cura: el horror de lo que no tiene sentido.'
        beats:
          - {
              id: trace,
              name: 'Una teoría',
              at: 35,
              lane: past,
              text: 'Alguien ofrece una explicación, y casi encaja.',
              trap: 'Una teoría que el lector descarta de inmediato. Debería ser la que deseaba.',
            }
          - {
              id: the-reveal,
              beat: 'Segundo punto de giro',
              name: 'Sin respuesta',
              at: 75,
              lane: past,
              text: 'La explicación falla: no se puede entender, solo sobrevivir.',
              expect: 'El suelo desaparece: lo único a lo que podían aferrarse era falso.',
              trap: 'Encogerse de hombros. La falta de respuesta tiene que costarles algo.',
              pivot: 'Haz que la teoría funcione una vez, y luego nunca más.',
            }
  - id: ending
    step: ending
    question: '¿Cómo termina?'
    why: 'Fija la última tarjeta, y si el libro deja una última cosa que va mal en su última página.'
    default: sting
    choices:
      - id: survive
        label: 'Logran salir'
        description: 'Se acabó, y ya no son quienes eran.'
        beats:
          - {
              id: daylight,
              beat: 'Resolución',
              name: 'La luz del día',
              at: 97,
              lane: lead,
              text: 'Lo que queda de ellos, y del lugar, cuando todo termina.',
              expect: 'Alivio, y el precio, contado.',
              trap: 'Volver al punto de partida. No pueden ser quienes eran en la primera página.',
            }
      - id: sting
        label: 'No se ha acabado'
        description: 'Logran salir, y la última página dice lo contrario.'
        beats:
          - {
              id: daylight,
              beat: 'Resolución',
              name: 'La luz del día',
              at: 97,
              lane: lead,
              text: 'Lo que queda de ellos, y del lugar, cuando todo parece terminar.',
              expect: 'Alivio, y el precio, contado.',
              trap: 'Volver al punto de partida. No pueden ser quienes eran en la primera página.',
            }
          - {
              id: last-wrong-thing,
              name: 'Una última cosa que va mal',
              at: 99,
              lane: threat,
              promise: true,
              text: 'Una última cosa pequeña que va mal: no se ha acabado.',
              expect: 'El aguijón que el lector espera, un eco de lo primero que va mal.',
              trap: 'Un aguijón que deshace el final por un susto barato. Debería significar algo.',
            }
      - id: lost
        label: 'Gana'
        description: 'Nadie sale, o nadie sale entero.'
        beats:
          - {
              id: daylight,
              beat: 'Resolución',
              name: 'Lo que deja',
              at: 97,
              lane: threat,
              text: 'Tiene lo que quería, y el lector ve el precio.',
              expect: 'Un final tan oscuro como prometía el libro, y no más.',
              trap: 'Una desesperación sin sentido. Que la pérdida muestre de qué se trataba todo.',
            }
---
