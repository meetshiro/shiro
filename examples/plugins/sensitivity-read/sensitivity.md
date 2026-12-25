---
id: sensitivity
kind: analyze
title: Sensitivity read
title_fr: Lecture de sensibilité
description: Flags stereotypes, slurs and flattened portrayals, with a note on each.
description_fr: Signale stéréotypes, insultes et portraits réducteurs, avec une note pour chacun.
icon: comment
surfaces: [analyze, command]
input:
  selection: optional
  scope: scene
form:
  - id: focus
    type: longtext
    label: Anything to look at closely
    label_fr: Un point à regarder de près
    placeholder: A character's disability, a culture, a period
output:
  to: comments
---

Read the scene as a careful sensitivity reader. Look for stereotypes, slurs, exoticism, a
character reduced to one trait, and harm played for effect without weight. Characters may hold
ugly views; flag the text only where the book itself seems to endorse or flatten them.

The writer asks you to look closely at: {{form.focus | default: "nothing in particular"}}.

For each issue, quote the exact words, say what a reader might feel and why, and suggest one
way to keep the intent while avoiding the harm. Leave out anything you are not sure of. Five
comments at most.

What the book knows about the people in the scene:
{{world.mentioned | list}}

The scene:
{{scene}}
