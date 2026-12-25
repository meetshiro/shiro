---
template: scene
name: 'La pista'
description: 'Una pista verdadera, puesta ante el lector con juego limpio y escondida a la vista de todos.'
for: [mystery, cozy-mystery]
synopsis: '¿Qué ve aquí el lector que necesitará la solución?'
label: Pista sembrada
plotlines: [La investigación]
ask:
  - id: points-to
    question: '¿A qué apunta?'
    into: var.points_to
    choices:
      - { id: who, label: 'Quién lo hizo', value: '{{cast.culprit}}' }
      - { id: when, label: 'Cuándo se hizo', value: 'la hora del crimen' }
      - { id: how, label: 'Cómo se hizo', value: 'cómo se hizo' }
      - { id: why, label: 'Por qué se hizo', value: 'el móvil' }
---

> ¿Cómo la ve el lector sin ver que importa?

> ¿Qué cosa más llamativa de la escena aparta la mirada de ella?

> ¿Qué creen todos por ahora que significa?

> ¿Qué demostrará sobre {{points_to}} en la revelación?
