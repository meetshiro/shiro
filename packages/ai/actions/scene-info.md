---
id: scene-info
kind: analyze
version: 2
title: Scene information
title_fr: Informations de la scène
title_de: 'Szenenangaben'
title_es: 'Información de la escena'
description: Fills each scene's point of view, cast, place and story time when it settles.
description_fr: Remplit le point de vue, les personnages, le lieu et le moment de chaque scène quand elle se pose.
description_de: 'Füllt Erzählperspektive, Figuren, Ort und Erzählzeit jeder Szene aus, wenn sie zur Ruhe kommt.'
description_es: 'Rellena el punto de vista, los personajes, el lugar y el tiempo de la historia de cada escena cuando se asienta.'
icon: info
surfaces: [command]
input:
  selection: none
  scope: scene
  scopes: [scene, chapter]
run:
  on: settle
  scope: scene
output:
  to: fields
  fields: [pov, cast, mentioned, location, story_time]
  write: fill
model:
  prefer: fast
---

Fill this scene's information: the point of view character (pov), the people in the scene (cast), the people only talked about (mentioned), where it takes place (location) and when it happens in the story's own timeline (story_time): a day, date or time of day such as "Day 3, dusk", never the tense the scene is written in; leave it empty when the text does not say. Use the World's names exactly when the person or place is in the World.

End of the previous scene: {{previous | paragraphs: 1 | default: "none"}}

{{scene | numbered}}
