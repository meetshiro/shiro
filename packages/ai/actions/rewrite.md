---
id: rewrite
kind: rewrite
title: Rewrite
title_fr: Réécrire
title_de: 'Umschreiben'
title_es: 'Reescribir'
description: Rewrites the selection as you ask.
description_fr: Réécrit la sélection comme vous le demandez.
description_de: 'Schreibt die Auswahl um, wie du es möchtest.'
description_es: 'Reescribe la selección como le pidas.'
icon: pen
surfaces: [selection, command]
input:
  selection: required
  scope: selection
---

Rewrite the passage. Do this: {{guide | default: "make it tighter and clearer"}}.
Keep its meaning, point of view, tense, names and every citation. Match the voice of the text around it.

The text just before, for voice:
{{before | words: 300}}

The passage:
<<<
{{selection}}
>>>
