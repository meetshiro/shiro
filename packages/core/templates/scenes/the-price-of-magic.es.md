---
template: scene
name: 'El precio de la magia'
description: 'Se usa la magia, y su precio se paga donde el lector puede verlo.'
for: [fantasy]
synopsis: '¿Qué precio paga {{payer}} esta vez por la magia?'
label: Magia
ask:
  - id: payer
    question: '¿Quién paga el precio?'
    into: var.payer
    choices:
      - { id: lead, label: 'El héroe', value: '{{cast.lead}}' }
      - {
          id: close,
          label: 'Alguien cercano',
          description: 'Un amigo, un compañero, alguien a quien el héroe quiere.',
          value: 'alguien cercano a {{cast.lead}}',
        }
      - {
          id: world,
          label: 'El mundo',
          description: 'La tierra, las cosechas, la luz: un tributo para todos.',
          value: 'el mundo que los rodea',
        }
---

> ¿Qué se le pide aquí a la magia, y por qué no hay otro camino?

> ¿Qué precio paga {{payer}}, y se devuelve alguna vez?

> ¿Cómo ve el lector que se paga: en un cuerpo, en el mundo, en un rostro?

> ¿Qué hará más difícil este uso más adelante en el libro?
