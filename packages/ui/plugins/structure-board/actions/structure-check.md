---
id: structure-check
kind: analyze
title: Check against a structure
title_fr: Vérifier par rapport à une structure
title_de: 'Mit einer Struktur abgleichen'
title_es: 'Comparar con una estructura'
description: Which scene carries each beat of a structure, and which beats are missing. Changes nothing.
description_fr: Quelle scène porte chaque temps fort d’une structure, et lesquels manquent. Ne change rien.
description_de: 'Welche Szene jeden Beat einer Struktur trägt und welche Beats fehlen. Ändert nichts.'
description_es: 'Qué escena contiene cada punto clave de una estructura y cuáles faltan. No cambia nada.'
icon: list
surfaces: [analyze, command]
input:
  selection: none
  scope: book
form:
  - id: structure
    type: structure
    label: Structure
    label_fr: Structure
    label_de: 'Struktur'
    label_es: 'Estructura'
output:
  to: structure
---

Read this book against the structure "{{structure.name}}", as an editor would draw up a reverse outline. A structure is only an indication: it never says what the book must be.

Its beats, each with the share of the book where it usually starts:
{{structure}}

The scenes, numbered in reading order, with their synopses:
{{outline}}

For each beat, give the number of the scene where it starts, or null when no scene carries it. Never force a beat onto a scene that does not carry it. Give one sentence per beat on how it works in this book, or what is missing. End with a summary of two or three sentences on how the draft fits. Write in {{language}}.
