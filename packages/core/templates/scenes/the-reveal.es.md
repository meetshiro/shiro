---
template: scene
name: 'La revelación'
description: 'El detective nombra al culpable, con pistas que el lector ya ha visto.'
for: [mystery, cozy-mystery]
synopsis: '¿Cómo demuestra {{cast.detective}} que {{cast.culprit}} lo hizo?'
pov: cast.detective
label: Pista resuelta
plotlines: [La investigación]
values:
  reveal: true
field_defs:
  - {
      key: reveal,
      name: 'Revelación',
      type: checkbox,
      card: true,
      help: 'Marcada cuando la escena nombra al culpable y muestra cómo encajan las pistas.',
    }
---

> ¿Quién está presente, y por qué quiere {{cast.detective}} que estén allí?

> ¿Qué pistas cita la solución, y dónde vio el lector cada una?

> ¿Cuál es el único detalle que lo cambia todo, el que el lector tenía y pasó por alto?

> ¿Qué hace {{cast.culprit}} cuando ya no hay salida?
