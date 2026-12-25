---
id: continuity
kind: analyze
title: Continuity
title_fr: Cohérence
title_de: 'Kontinuität'
title_es: 'Continuidad'
description: Contradictions with the World and earlier scenes, impossible timing, POV and tense drift.
description_fr: Contradictions avec le Monde et les scènes précédentes, chronologie impossible, dérives de point de vue et de temps.
description_de: 'Widersprüche zur Welt und zu früheren Szenen, unmögliche Zeitabläufe, Abweichungen bei Perspektive und Zeitform.'
description_es: 'Contradicciones con el Mundo y con escenas anteriores, tiempos imposibles, deslices de punto de vista y de tiempo verbal.'
icon: link
surfaces: [analyze, command]
input:
  selection: none
  scope: scene
  scopes: [scene, chapter, book]
output:
  to: comments
model:
  prefer: strong
steps:
  - id: check
    handler: continuity
    prompt: continuity.prompt.md
---
