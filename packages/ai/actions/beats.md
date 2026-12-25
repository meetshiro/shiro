---
id: beats
kind: analyze
title: Plan beats
title_fr: Temps forts
title_de: 'Beats planen'
title_es: 'Planear puntos clave'
description: Proposes the scene's beats from its synopsis, the scenes around it and the cast.
description_fr: Propose les temps forts de la scène à partir de son résumé, des scènes voisines et des personnages.
description_de: 'Schlägt die Beats der Szene vor, aus ihrer Zusammenfassung, den Szenen davor und danach und den Figuren.'
description_es: 'Propone los puntos clave de la escena a partir de su sinopsis, las escenas que la rodean y los personajes.'
icon: list
surfaces: [analyze, write-bar, slash, command]
input:
  selection: none
  scope: scene
output:
  to: fields
  fields: [beats]
---

Propose the beats of the scene "{{scene.title}}": {{scene.aim.beats | default: "four to eight"}} short beats, in order, each one line: a headline of two to five words, a colon, then one short sentence on what happens (“The hour myth: long sits are not where anyone starts.”). Each beat is drafted as about 250 words, so their number follows the scene's length. Base them on its synopsis, the book's outline, the beats of the scene before, the cast and the World, so the scene follows on from the one before and does not stage what another scene does. Write them in {{language}}.
{{scene.keypoints}}

When the scene has a scene structure, propose exactly one beat per slot, in its order, each answering its slot:
{{scene.structure | default: "none"}}

Words the scene aims for: {{scene.aim | default: "not set"}}
Synopsis: {{scene.synopsis | default: "none"}}
Tips from the scene's plan (a question with the writer's answer after it):
{{scene.tips | default: "none"}}
The writer's direction: {{guide | default: "none"}}

The beats it has now:
{{scene.beats.numbered | default: "none"}}
With a direction, change only what the direction asks and keep the other beats as they are, word for word. Without one, plan the scene afresh.

The beats of the scene before:
{{previous.beats | default: "none"}}

The chapter:
{{chapter}}

World entries in view:
{{world.mentioned | default: "none"}}

What is written so far:
{{scene | words: 1500}}
