---
template: entry
name: 'Pretendiente rival'
description: 'Otra persona que quiere a uno de los protagonistas, y que sería la opción segura.'
kind: character
for: [romance, romantasy]
relation:
  label: 'pretendiente de'
  ask: '¿A quién quiere?'
  prompts:
    role: '¿Desde cuándo quiere a {{to}}?'
    wrong: '¿Por qué no es para {{to}}, por amable que sea?'
fields:
  role: '¿A quién quiere, y desde cuándo?'
  offers: '¿Qué ofrece que el otro protagonista no ofrece?'
  wrong: '¿Por qué no es la persona adecuada, por amable que sea?'
---
