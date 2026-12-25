---
id: romance-chemistry
kind: tracker
version: 1
title: Longing and what keeps them apart
title_fr: Désir et ce qui les sépare
icon: heart
facts:
  - id: longing
    name: Longing
    name_fr: Désir
    kinds: [character]
    many: true
    value: { type: text }
    order: reading
  - id: barrier
    name: What keeps them apart
    name_fr: Ce qui les sépare
    kinds: [character]
    many: true
    value: { type: text }
    order: story
run:
  on: settle
  scope: scene
  where: scenes where cast is not empty
output:
  to: facts
  facts: [longing, barrier]
model:
  prefer: fast
---

This is a scene of a romance. For each of the two leads in it, list:

- `longing`: what they want from the other in this scene, in a few words ("his approval", "to touch her hair"), only when the scene shows it.
- `barrier`: what keeps them from it, in a few words ("the fake engagement", "she is his boss"). When a barrier falls in this scene, give the same wording as when it was first named and set `until`.

Barriers kept so far:
{{facts.barrier}}

{{scene | numbered}}
