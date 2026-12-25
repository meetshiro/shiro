---
template: scene
name: 'La acusación'
description: 'Se acusa a alguien, y parece el final del caso.'
for: [mystery, cozy-mystery]
synopsis: '¿Por qué parece acertado acusar a {{accused}}?'
plotlines: [La investigación]
ask:
  - id: accused
    question: '¿A quién se acusa?'
    into: var.accused
    choices:
      - {
          id: suspect-1,
          label: 'Sospechoso 1',
          description: 'La respuesta equivocada, y convincente.',
          value: '{{cast.suspect-1}}',
        }
      - {
          id: suspect-2,
          label: 'Sospechoso 2',
          description: 'La respuesta equivocada, y convincente.',
          value: '{{cast.suspect-2}}',
        }
      - {
          id: culprit,
          label: 'El culpable, demasiado pronto',
          description: 'La respuesta correcta, sin pruebas, y se viene abajo.',
          value: '{{cast.culprit}}',
        }
---

> ¿Quién acusa a {{accused}}, y con qué pruebas?

> ¿Qué hace que parezca el final del caso, también para el lector?

> ¿Qué nota {{cast.detective}} que no encaja?

> ¿Qué le cuesta a {{accused}}, incluso cuando todo se viene abajo?
