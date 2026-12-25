---
id: rate
kind: analyze
version: 1
title: Filled by Shiro
title_fr: Rempli par Shiro
title_de: 'Von Shiro ausgefüllt'
title_es: 'Rellenado por Shiro'
description: Fills one scene field from a question, when the scene settles. A field's "Filled by Shiro" makes a copy of it.
description_fr: Remplit un champ de scène à partir d’une question, quand la scène se pose. « Rempli par Shiro » sur un champ en fait une copie.
description_de: 'Füllt ein Szenenfeld anhand einer Frage aus, wenn die Szene zur Ruhe kommt. „Von Shiro ausgefüllt“ an einem Feld legt eine Kopie davon an.'
description_es: 'Rellena un campo de la escena a partir de una pregunta, cuando la escena se asienta. “Rellenado por Shiro” en un campo crea una copia de esta acción.'
icon: sparkle
surfaces: []
input:
  selection: none
  scope: scene
  scopes: [scene, chapter]
run:
  on: off
  scope: scene
settings:
  - id: question
    type: longtext
    label: Question
    label_fr: Question
    label_de: 'Frage'
    label_es: 'Pregunta'
output:
  to: fields
  fields: [tension]
  write: fill
model:
  prefer: fast
---

Answer this question about the scene "{{scene.title}}": {{settings.question}} Answer only from what the scene shows. Write in {{language}}. Its quote is the words of the scene that show the answer most.

{{scene | numbered}}
