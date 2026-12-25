---
id: hardboiled
kind: rewrite
title: Hardboiled
title_fr: Hardboiled
description: Rewrites the passage in a noir voice, as hard as you choose.
description_fr: Réécrit le passage dans une voix noire, aussi dure que vous le choisissez.
icon: pen
surfaces: [selection, command]
input:
  selection: required
  scope: selection
form:
  - id: grit
    type: choice
    label: How hard
    label_fr: À quel point
    options: [A touch, Hard, Very hard]
    default: Hard
  - id: simile
    type: choice
    label: Similes
    label_fr: Comparaisons
    options: [None, One from the street, As many as it needs]
    default: One from the street
---

Rewrite the passage in a hardboiled noir voice. Grit: {{form.grit}}.
Similes: {{form.simile}}. Any simile comes from the street or the trade.
Keep every name, fact, point of view and tense. Return only the passage.

The text just before, for voice:
{{before | words: 300}}

The passage:
<<<
{{selection}}
>>>
