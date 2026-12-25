---
id: proofread
kind: rewrite
title: Proofread
title_fr: Corriger
title_de: 'Korrekturlesen'
title_es: 'Corregir'
description: Spelling, grammar, punctuation and your style sheet, one fix at a time.
description_fr: Orthographe, grammaire, ponctuation et feuille de style, une correction à la fois.
description_de: 'Rechtschreibung, Grammatik, Zeichensetzung und dein Stylesheet, eine Korrektur nach der anderen.'
description_es: 'Ortografía, gramática, puntuación y tu hoja de estilo, una corrección cada vez.'
icon: check
surfaces: [selection, command]
input:
  selection: optional
  scope: scene
output:
  mode: fixes
steps:
  - id: fixes
    handler: proofread
    prompt: proofread.prompt.md
---
