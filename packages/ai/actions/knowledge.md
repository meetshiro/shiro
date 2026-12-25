---
id: knowledge
kind: tracker
version: 1
title: Knowledge
title_fr: Savoirs
title_de: 'Wissen'
title_es: 'Conocimiento'
description: Who learns what in each scene, what they act on, and what the reader learns, when the scene settles.
description_fr: Qui apprend quoi dans chaque scène, ce dont chacun se sert, et ce que le lecteur apprend, quand la scène se pose.
description_de: 'Wer in jeder Szene was erfährt, wonach er handelt und was der Leser erfährt, wenn die Szene zur Ruhe kommt.'
description_es: 'Quién se entera de qué en cada escena, según qué actúa y qué descubre el lector, cuando la escena se asienta.'
icon: eye
facts:
  - id: knows
    name: Knows
    name_fr: Sait
    name_de: 'Weiß'
    name_es: 'Sabe'
    kinds: [character, person]
    many: true
    held: true
    keep: scene
    order: story
  - id: uses
    name: Uses
    name_fr: Se sert de
    name_de: 'Nutzt'
    name_es: 'Usa'
    kinds: [character, person]
    many: true
    held: true
    keep: scene
    order: story
checks:
  - template: known-before-used
    id: known-before-used
    title: Known before used
    title_fr: Su avant d’être utilisé
    title_de: 'Gewusst, bevor es genutzt wird'
    title_es: 'Sabido antes de usarse'
input:
  selection: none
  scope: scene
run:
  on: settle
  scope: scene
output:
  - to: facts
    facts: [knows, uses]
  - to: marks
    marks: [mistaken]
model:
  prefer: fast
merge: scene-info
---

Read who learns what in this scene, from this scene alone.

- knows: each thing a character learns here (subject: who; value: the secret's name when it is one of the secrets below, else a short statement; how: told, saw, read, overheard, inferred or dreamt; stance: knows, or suspects when they only guess, believes when what they take for true is false, pretends when they know and act as if not). What the text reveals to the reader is a knows with the subject "reader".
- uses: each time a character acts on a thing they know, speaks of it or reveals it (subject: who; value: as for knows).
- marks: a mistaken mark on a passage where a character believes something one of the secrets says is false.

A character who tells the scene in the first person is "I": give "I" as the subject. Only what this scene says: nothing the characters knew before.

Characters in this scene:
{{knowledge.cast}}

Secrets:
{{knowledge.secrets}}

{{scene | numbered}}
