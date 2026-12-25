---
id: wounds
kind: tracker
version: 1
title: Wounds and illness
title_fr: Blessures et maladies
title_de: 'Verletzungen und Krankheiten'
title_es: 'Heridas y enfermedades'
icon: heart
facts:
  - id: wounds
    name: Wounds
    name_fr: Blessures
    name_de: 'Verletzungen'
    name_es: 'Heridas'
    kinds: [character]
    many: true
    value: { type: text }
    order: story
checks:
  - template: still-holds
    id: still-hurt
    title: Fights while hurt
    title_fr: Se bat blessé
    title_de: 'Kämpft verletzt'
    title_es: 'Pelea herido'
    fact: wounds
    where: scenes where keywords has "Fight"
    message: '{{subject}} fights with a {{value}} that has not healed.'
    message_fr: '{{subject}} se bat avec {{value}}, qui n’a pas guéri.'
    message_de: '{{subject}} kämpft mit {{value}}, nicht verheilt.'
    message_es: '{{subject}} pelea con {{value}} sin curar.'
views:
  - type: matrix
    rows: entries character
    columns: scenes
    cell: facts wounds
run:
  on: settle
  scope: scene
  where: scenes where cast is not empty
output:
  to: facts
  facts: [wounds]
model:
  prefer: fast
---

List each wound, injury or illness a character in this scene suffers, and each one that heals, in a few words without an article ("broken arm"). For one that heals, give the same wording as when it was suffered and set `until`.

Wounds kept so far:
{{facts.wounds}}

{{scene | numbered}}
