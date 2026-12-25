---
id: allegiances
kind: tracker
version: 1
title: Titles and allegiances
title_fr: Titres et allégeances
title_de: 'Titel und Loyalitäten'
title_es: 'Títulos y lealtades'
icon: flag
facts:
  - id: allegiance
    name: Allegiance
    name_fr: Allégeance
    name_de: 'Loyalität'
    name_es: 'Lealtad'
    kinds: [character]
    value: { type: entry, kinds: [group, character] }
    order: story
  - id: title
    name: Title
    name_fr: Titre
    name_de: 'Titel'
    name_es: 'Título'
    kinds: [character]
    value: { type: text }
    order: story
run:
  on: settle
  scope: scene
output:
  to: facts
  facts: [allegiance, title]
model:
  prefer: fast
---

List each change of allegiance (whom a character now serves or sides with) and each title a character gains in this scene. Only changes: not what was already so.

Allegiances kept so far:
{{facts.allegiance}}

{{scene | numbered}}
