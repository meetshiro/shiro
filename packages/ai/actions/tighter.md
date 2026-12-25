---
id: tighter
kind: rewrite
title: Tighten
title_fr: Resserrer
title_de: 'Straffen'
title_es: 'Ajustar'
description: Cuts what does not earn its place.
description_fr: Coupe ce qui n’apporte rien.
description_de: 'Streicht, was sich seinen Platz nicht verdient.'
description_es: 'Recorta lo que no se gana su lugar.'
icon: pen
surfaces: [selection, command]
input:
  selection: required
  scope: selection
---

Rewrite the passage. Make it tighter: cut what does not earn its place, keep the voice.
Keep its meaning, point of view, tense, names and every citation. Match the voice of the text around it.

The text just before, for voice:
{{before | words: 300}}

The passage:
<<<
{{selection}}
>>>
