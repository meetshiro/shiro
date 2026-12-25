---
id: voice
kind: analyze
title: Voice drift
title_fr: Dérive de la voix
title_de: 'Stimmabweichung'
title_es: 'Desvío de la voz'
description: How close each scene stays to your voice, or its POV character's, with the passages that drift.
description_fr: À quel point chaque scène reste dans votre voix, ou celle de son personnage de point de vue, et les passages qui s’en écartent.
description_de: 'Wie nah jede Szene an deiner Stimme bleibt, oder an der ihrer Perspektivfigur, mit den Stellen, die abweichen.'
description_es: 'Cuánto se mantiene cada escena en tu voz, o en la de su personaje de punto de vista, con los pasajes que se desvían.'
icon: text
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
  - id: drift
    handler: voice
    prompt: voice.prompt.md
---
Check the voice.
