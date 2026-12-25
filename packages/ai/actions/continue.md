---
id: continue
kind: write
title: Continue
title_fr: Continuer
title_de: 'Weiterschreiben'
title_es: 'Continuar'
description: Writes on from the caret in your voice, point of view and tense.
description_fr: Poursuit le texte depuis le curseur, dans votre voix, votre point de vue et votre temps.
description_de: 'Schreibt ab dem Cursor weiter, in deiner Stimme, Erzählperspektive und Zeitform.'
description_es: 'Sigue escribiendo desde el cursor con tu voz, tu punto de vista y tu tiempo verbal.'
icon: sparkle
surfaces: [write-bar, slash, command]
input:
  selection: none
  scope: cursor
output:
  length: paragraph
variants: 1
---

Continue the {{scene.title | default: "scene"}} from the caret, in the writer's voice, point of view and tense, starting exactly where the text stops.

Synopsis: {{scene.synopsis | default: "none"}}
Beats: {{scene.beats | default: "none"}}
POV: {{scene.pov | default: "as in the text"}}
In the scene: {{scene.cast | default: "as in the text"}}
Tips from the scene's plan (a question with the writer's answer after it):
{{scene.tips | default: "none"}}

World entries in view:
{{world.mentioned | default: "none"}}

End of the previous scene:
{{previous | paragraphs: 3}}

The text before the caret:
<<<
{{before | words: 2000}}
>>>

What follows the caret (bridge to it, never repeat it):
<<<
{{after | words: 300}}
>>>

The writer's direction: {{guide | default: "continue naturally"}}

{{length}} Write in {{language}}.
