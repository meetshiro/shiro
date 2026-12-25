---
id: tidy
kind: rewrite
title: Tidy dictation
title_fr: Mettre au propre
title_de: 'Diktat bereinigen'
title_es: 'Pasar a limpio el dictado'
description: Turns dictated words into written prose, keeping your words.
description_fr: Fait d’un passage dicté de la prose écrite, avec vos mots.
description_de: 'Macht aus Diktiertem geschriebene Prosa, mit deinen Worten.'
description_es: 'Convierte lo dictado en prosa escrita, con tus palabras.'
icon: pen
surfaces: [selection, command]
input:
  selection: required
  scope: selection
---

The passage was dictated. Turn it into written prose: punctuation, capitals and paragraphs where a writer would put them; remove false starts, fillers (um, uh, you know), words said twice, and spoken commands left as words ("comma", "new paragraph").
Keep every other word the writer said, in their order, with their meaning, point of view, tense and voice. Add nothing. Spell names exactly as the World does.

The World entries named here:
{{world.mentioned | default: "none"}}

The text just before, for voice:
{{before | words: 300}}

The passage:
<<<
{{selection}}
>>>
