---
template: scene
name: 'Reacción'
description: 'La escena después de un gran momento, desde el punto de vista del otro protagonista.'
for: [romance, romantasy]
synopsis: '¿Cómo vive el otro lo que acaba de pasar?'
plotlines: ['La historia de amor']
ask:
  - id: pov
    question: '¿Desde el punto de vista de quién?'
    into: pov
    default: lead-2
    choices:
      - { id: lead-2, label: 'Protagonista 2', value: cast.lead-2 }
      - { id: lead-1, label: 'Protagonista 1', value: cast.lead-1 }
---

> ¿Qué repasa primero, y qué entiende mal?

> ¿Qué sintió que no admitirá, ni siquiera ante sí mismo?

> ¿Qué regla suya rompió el momento?

> ¿Qué decide hacer ahora, y por qué es justo lo equivocado?
