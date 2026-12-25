---
id: possessions
kind: tracker
version: 1
title: Possessions
title_fr: Possessions
title_de: 'Besitz'
title_es: 'Pertenencias'
icon: box
facts:
  - id: carries
    name: Carries
    name_fr: Porte
    name_de: 'Trägt bei sich'
    name_es: 'Lleva'
    kinds: [character]
    many: true
    value: { type: text }
    order: story
views:
  - type: matrix
    rows: entries character
    columns: scenes
    cell: facts carries
run:
  on: settle
  scope: scene
output:
  to: facts
  facts: [carries]
model:
  prefer: fast
---

List each thing a character in this scene takes, is given or starts to carry, and each thing they lose, give away or put down. For one they no longer have, give the same wording as when they got it and set `until`.

What they carry so far:
{{facts.carries}}

{{scene | numbered}}
