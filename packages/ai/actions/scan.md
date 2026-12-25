---
id: scan
kind: analyze
title: Find characters and places
title_fr: Trouver personnages et lieux
title_de: 'Figuren und Orte finden'
title_es: 'Encontrar personajes y lugares'
description: Proposes new World entries and facts from the text, each with its quote.
description_fr: Propose de nouvelles entrées et de nouveaux faits pour le Monde, chacun avec sa citation.
description_de: 'Schlägt neue Welt-Einträge und Fakten aus dem Text vor, jeweils mit Zitat.'
description_es: 'Propone nuevas fichas y datos del Mundo a partir del texto, cada uno con su cita.'
icon: world
surfaces: [analyze, command]
input:
  selection: none
  scope: scene
  scopes: [scene, chapter, book]
output:
  to: world
steps:
  - id: scan
    handler: scan
    prompt: scan.prompt.md
---
