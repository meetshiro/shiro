---
id: summarize
kind: analyze
title: Summarize
title_fr: Résumer
title_de: 'Zusammenfassen'
title_es: 'Resumir'
description: Writes the scene's synopsis.
description_fr: Écrit le résumé de la scène.
description_de: 'Schreibt die Zusammenfassung der Szene.'
description_es: 'Escribe la sinopsis de la escena.'
icon: text
surfaces: [analyze, command]
input:
  selection: none
  scope: scene
  scopes: [scene, chapter]
output:
  to: fields
  fields: [synopsis]
model:
  prefer: fast
---

Write a synopsis of this scene in one or two sentences, present tense, naming who and what happens. Write it in {{language}}.

{{scene}}
