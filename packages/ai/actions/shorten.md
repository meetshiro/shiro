---
id: shorten
kind: rewrite
title: Shorten
title_fr: Raccourcir
title_de: 'Kürzen'
title_es: 'Acortar'
description: About half the length.
description_fr: Environ moitié plus court.
description_de: 'Etwa halb so lang.'
description_es: 'Más o menos la mitad de largo.'
icon: pen
surfaces: [selection, command]
input:
  selection: required
  scope: selection
---

Rewrite the passage. Shorten it to about half its length.
Keep its meaning, point of view, tense, names and every citation. Match the voice of the text around it.

The text just before, for voice:
{{before | words: 300}}

The passage:
<<<
{{selection}}
>>>
