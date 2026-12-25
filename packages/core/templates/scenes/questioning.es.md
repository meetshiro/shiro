---
template: scene
name: 'Interrogatorio'
description: 'El detective interroga a un sospechoso o a un testigo, y alguien miente.'
for: [mystery, cozy-mystery]
synopsis: '¿Qué necesita {{cast.detective}} que le cuente {{questioned}}?'
pov: cast.detective
plotlines: [La investigación]
ask:
  - id: who
    question: '¿A quién se interroga?'
    into: var.questioned
    choices:
      - { id: suspect-1, label: 'Sospechoso 1', value: '{{cast.suspect-1}}' }
      - { id: suspect-2, label: 'Sospechoso 2', value: '{{cast.suspect-2}}' }
      - { id: suspect-3, label: 'Sospechoso 3', value: '{{cast.suspect-3}}' }
      - { id: suspect-4, label: 'Sospechoso 4', value: '{{cast.suspect-4}}' }
      - {
          id: culprit,
          label: 'El culpable',
          description: 'Interrogado como los demás, y miente bien.',
          value: '{{cast.culprit}}',
        }
      - { id: witness, label: 'Un testigo', value: 'el testigo' }
---

> ¿Qué quiere {{questioned}} que crea el detective?

> ¿Cuál es la mentira, y qué pequeño detalle verdadero la delatará más adelante?

> ¿Qué deja escapar {{questioned}} sobre otra persona?

> ¿Qué no pregunta {{cast.detective}}, y por qué?
