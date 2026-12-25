---
id: clues
kind: tracker
version: 1
title: Clues
title_fr: Indices
title_de: 'Hinweise'
title_es: 'Pistas'
icon: search
facts:
  - id: clue
    name: Clue
    name_fr: Indice
    name_de: 'Hinweis'
    name_es: 'Pista'
    held: true
    many: true
    value: { type: text }
    order: reading
run:
  on: settle
  scope: scene
output:
  to: facts
  facts: [clue]
model:
  prefer: fast
---

List each clue this scene puts before the reader: a detail that will matter to the solution of the mystery. The subject is "reader"; the value is the clue in a few words.

{{scene | numbered}}
