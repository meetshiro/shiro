---
id: beat-places
kind: analyze
version: 1
title: Where the beats are
title_fr: Où sont les temps forts
title_de: 'Wo die Beats stehen'
title_es: 'Dónde están los puntos clave'
description: Finds, when a scene settles, which of its planned beats the text already carries and where each one starts.
description_fr: Repère, quand la scène se pose, les temps forts prévus que le texte porte déjà et où chacun commence.
description_de: 'Findet, wenn die Szene zur Ruhe kommt, welche geplanten Beats der Text schon trägt und wo jeder beginnt.'
description_es: 'Encuentra, cuando la escena se asienta, qué puntos clave previstos contiene ya el texto y dónde empieza cada uno.'
icon: list
surfaces: []
input:
  selection: none
  scope: scene
run:
  on: settle
  scope: scene
  reads: [beats]
merge: scene-info
output:
  to: data
  keys:
    - id: beat
      max: 30
      schema:
        type: integer
        minimum: 1
        description: The number of a planned beat the text already carries.
model:
  prefer: fast
---

The writer planned these beats for the scene, in order:
{{scene.beats.numbered}}

For each planned beat the text already carries, give its number as the value, and as the quote the first words of the passage where that beat starts: a short phrase, copied exactly. Leave out the beats the text does not reach yet. A beat the text carries in another order still counts.

{{scene | numbered}}
