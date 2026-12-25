---
id: relationships
kind: tracker
version: 1
title: Relationship status
title_fr: Statut des relations
title_de: 'Beziehungsstatus'
title_es: 'Estado de las relaciones'
icon: users
facts:
  - id: relationship
    name: Relationship
    name_fr: Relation
    name_de: 'Beziehung'
    name_es: 'Relación'
    kinds: [character]
    many: true
    value: { type: text }
    order: story
run:
  on: settle
  scope: scene
output:
  to: facts
  facts: [relationship]
model:
  prefer: fast
---

List each relationship that starts, changes or ends in this scene, as a short phrase naming the other person: "engaged to Oren", "no longer speaks to Ilse". For one that ends, give the same wording as when it started and set `until`.

{{scene | numbered}}
