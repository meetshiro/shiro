---
id: mystery-clues
kind: tracker
version: 1
title: Clues and the reveal
title_fr: Indices et révélation
icon: search
facts:
  - id: clue
    name: Clue
    name_fr: Indice
    kinds: [character, item, place]
    many: true
    value: { type: text }
    order: reading
  - id: cites
    name: Cites in the reveal
    name_fr: Cite dans la révélation
    kinds: [character]
    many: true
    value: { type: text }
    order: reading
run:
  on: settle
  scope: scene
output:
  to: facts
  facts: [clue, cites]
model:
  prefer: fast
---

List each clue this scene puts before the reader: a detail that will matter to the solution. The subject is who or what the clue points to; the value is the clue in a few words, without an article ("torn glove").

If this scene is the reveal, also list each clue the detective cites to explain the solution, as `cites`: the subject is the detective, the value is the clue in the same words as when it was found.

{{scene | numbered}}
