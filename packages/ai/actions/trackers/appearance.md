---
id: appearance
kind: tracker
version: 1
title: Appearance
title_fr: Apparence
title_de: 'Aussehen'
title_es: 'Apariencia'
icon: user
facts:
  - id: looks
    name: Looks
    name_fr: Apparence
    name_de: 'Aussehen'
    name_es: 'Aspecto'
    kinds: [character]
    many: true
    value: { type: text }
    order: story
run:
  on: settle
  scope: scene
output:
  to: facts
  facts: [looks]
model:
  prefer: fast
---

List what this scene says of how each character looks: hair, eyes, height, scars, clothes that matter. Only what the text says, in a few words each.

{{scene | numbered}}
