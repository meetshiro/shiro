---
template: scene
name: 'El primer encuentro'
description: 'El primer encuentro de una historia de amor.'
for: [romance, romantasy]
synopsis: '¿Dónde se conocen {{cast.lead-1}} y {{cast.lead-2}}, y qué sale mal?'
plotlines: ['La historia de amor']
values: { tension: 2, heat: 1 }
field_defs:
  - {
      key: tension,
      name: 'Tensión',
      type: rating,
      help: 'Cuánta tensión tiene la escena, de 1 (calma) a 5 (sin aliento).',
    }
  - {
      key: heat,
      name: 'Picante',
      type: rating,
      help: 'Cuán sensual es la escena, de 1 (una mirada) a 5 (todo en la página).',
    }
---

> ¿Dónde están, y por qué están allí los dos?

> ¿Qué primera impresión causa cada uno, y cuánto se equivoca?

> ¿Qué chispa, y qué roce?

> ¿Qué piensa cada uno al marcharse?
