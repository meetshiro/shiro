---
id: review
kind: analyze
title: Review
title_fr: Relire
title_de: 'Testlesen'
title_es: 'Revisar'
description: A beta reader's notes on pacing, clarity, hooks, emotion and continuity, as comments.
description_fr: Les notes d’un bêta-lecteur sur le rythme, la clarté, les accroches, l’émotion et la cohérence, en commentaires.
description_de: 'Die Anmerkungen eines Testlesers zu Tempo, Klarheit, Spannungshaken, Gefühl und Kontinuität, als Kommentare.'
description_es: 'Las notas de un lector beta sobre ritmo, claridad, ganchos, emoción y continuidad, como comentarios.'
icon: comment
surfaces: [analyze, command]
input:
  selection: optional
  scope: scene
  scopes: [scene, selection, chapter]
output:
  to: comments
steps:
  - id: notes
    handler: review
    prompt: review.prompt.md
---
