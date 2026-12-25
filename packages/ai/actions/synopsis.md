---
id: synopsis
kind: analyze
version: 1
title: Description
title_fr: Description
title_de: 'Beschreibung'
title_es: 'Descripción'
description: Writes each scene's description when it settles.
description_fr: Écrit la description de chaque scène quand elle se pose.
description_de: 'Schreibt die Beschreibung jeder Szene, wenn sie zur Ruhe kommt.'
description_es: 'Escribe la descripción de cada escena cuando se asienta.'
icon: text
surfaces: []
input:
  selection: none
  scope: scene
  scopes: [scene, chapter]
run:
  on: settle
  scope: scene
settings:
  - id: length
    type: choice
    label: Length
    label_fr: Longueur
    label_de: 'Länge'
    label_es: 'Longitud'
    options: [one sentence, two sentences, a short paragraph, a list of beats]
    options_fr: [une phrase, deux phrases, un court paragraphe, une liste de temps forts]
    options_de: ['ein Satz', 'zwei Sätze', 'ein kurzer Absatz', 'eine Liste von Beats']
    options_es: ['una frase', 'dos frases', 'un párrafo breve', 'una lista de puntos clave']
    default: two sentences
  - id: person
    type: choice
    label: Names or roles
    label_fr: Noms ou rôles
    label_de: 'Namen oder Rollen'
    label_es: 'Nombres o papeles'
    options: [names, roles]
    options_fr: [les noms, les rôles]
    options_de: ['den Namen', 'den Rollen']
    options_es: ['los nombres', 'los papeles']
    default: names
  - id: guide
    type: longtext
    label: Anything else
    label_fr: Autre chose
    label_de: 'Sonst noch etwas'
    label_es: 'Algo más'
output:
  to: fields
  fields: [synopsis]
  write: fill
model:
  prefer: fast
merge: scene-info
---

Write the synopsis of this scene in {{settings.length}}, present tense, naming who ({{settings.person}}) and what happens. A list of beats is one short line per beat, each starting with "- ". {{settings.guide}} Write it in {{language}}. Its quote is the words of the scene that show what happens most.

{{scene | numbered}}
