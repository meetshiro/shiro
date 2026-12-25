---
id: alibi
kind: analyze
title: Check an alibi
title_fr: Vérifier un alibi
description: Reads the book for where a suspect says they were, and where the text puts them.
description_fr: Cherche dans le livre où un suspect dit avoir été, et où le texte le place.
icon: comment
surfaces: [command]
input:
  scope: chapter
form:
  - id: who
    type: text
    label: Suspect
    label_fr: Suspect
output:
  to: report
---

You are checking an alibi in a crime novel. The suspect is {{form.who}}.

List every place where {{form.who}} says where they were, and every place the narration puts
them somewhere. Say which accounts clash, quoting the exact words and naming the scene. If nothing
clashes, say so plainly. Do not invent scenes.

The book's outline:
{{outline | words: 4000}}

The chapter, scene by scene:
{{chapter}}

What the book knows about the people in it:
{{world.characters | list}}
