---
id: knowledge-review
kind: analyze
version: 1
title: Not forgotten
title_fr: Pas oublié
title_de: 'Nicht vergessen'
title_es: 'No olvidado'
description: Reads a chapter with what its characters know at its start, and finds one acting as if unaware of something they know.
description_fr: Lit un chapitre avec ce que ses personnages savent à son début, et trouve celui qui agit comme s’il ignorait ce qu’il sait.
description_de: 'Liest ein Kapitel mit dem, was seine Figuren zu Beginn wissen, und findet eine, die handelt, als wüsste sie etwas nicht, das sie weiß.'
description_es: 'Lee un capítulo con lo que sus personajes saben al empezar y encuentra al que actúa como si ignorara algo que sabe.'
icon: eye
surfaces: []
input:
  selection: none
  scope: chapter
run:
  on: manual
  scope: chapter
output:
  to: findings
model:
  prefer: strong
---

Here is what each character knew when this chapter starts, with where they learned it. Report each passage where a character acts, speaks or thinks as if they did not know one of these things, when nothing in the story says they forgot it. Do not report a character who only pretends not to know, who believes something false, or who keeps a secret on purpose. Quote the passage exactly. Write each message in {{language}}, one sentence naming the character and what they seem to forget.

What they know at the start of the chapter:
{{knowledge.known}}

{{scope}}
