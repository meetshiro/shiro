---
id: easier
kind: rewrite
title: Make it easier to read
title_fr: Rendre plus facile à lire
title_de: 'Leichter lesbar machen'
title_es: 'Hacer más fácil de leer'
description: Rewrites the passage at the book’s reading level, for its readers.
description_fr: Réécrit le passage au niveau de lecture du livre, pour ses lecteurs.
description_de: 'Schreibt die Passage auf dem Leseniveau des Buchs um, für seine Leser.'
description_es: 'Reescribe el pasaje al nivel de lectura del libro, para sus lectores.'
icon: pen
surfaces: [selection, command]
input:
  selection: required
  scope: selection
temperature: 0.5
---

Rewrite the passage so the book's readers read it easily.
{{readers}}
Aim at US school grade {{reading.band}} on the Flesch-Kincaid scale: shorter sentences, everyday words, one idea at a time. You may split it into several sentences. {{guide}}
Keep its meaning, its voice, every name, the tense and the person (I, you, he, she, we, they) as they are. Add no fact, detail or image that is not in the passage, and leave out nothing it says. Keep every citation. Write in {{language}}.

The paragraph it sits in, for context only (do not rewrite the rest of it):
<<<
{{paragraph}}
>>>

The passage:
<<<
{{selection}}
>>>
