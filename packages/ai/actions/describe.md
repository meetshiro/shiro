---
id: describe
kind: rewrite
title: Describe
title_fr: Décrire
title_de: 'Beschreiben'
title_es: 'Describir'
description: Adds description inside the passage.
description_fr: Ajoute de la description dans le passage.
description_de: 'Fügt Beschreibung in die Passage ein.'
description_es: 'Añade descripción dentro del pasaje.'
icon: pen
surfaces: [selection, command]
input:
  selection: required
  scope: selection
---

Rewrite the passage. Weave in description of what the point-of-view character sees, hears and feels, inside the passage, without adding events.
Keep its meaning, point of view, tense, names and every citation. Match the voice of the text around it.

The text just before, for voice:
{{before | words: 300}}

The passage:
<<<
{{selection}}
>>>
