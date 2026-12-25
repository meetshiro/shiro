---
id: resources
kind: tracker
version: 1
title: Resources
title_fr: Ressources
title_de: 'Ressourcen'
title_es: 'Recursos'
icon: coins
facts:
  - id: money
    name: Money
    name_fr: Argent
    name_de: 'Geld'
    name_es: 'Dinero'
    kinds: [character]
    value: { type: number }
    order: story
checks:
  - template: within
    id: not-in-debt
    title: Never below zero
    title_fr: Jamais sous zéro
    title_de: 'Nie unter null'
    title_es: 'Nunca por debajo de cero'
    fact: money
    min: 0
run:
  on: settle
  scope: scene
output:
  to: facts
  facts: [money]
model:
  prefer: fast
---

When the scene says how much money a character has after something they gain or spend, give that amount as a number. Only amounts the text gives or that follow plainly from it.

Kept so far:
{{facts.money}}

{{scene | numbered}}
