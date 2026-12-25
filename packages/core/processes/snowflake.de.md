---
process: planning
name: Schneeflockenmethode
description: 'Plane einen Roman Schritt für Schritt, von einem Satz bis zu einer Szenenliste, nach Randy Ingermanson.'
for: [fiction]
steps:
  - id: sentence
    name: Ein Satz
    prompts: ['Worum geht es in dem Buch, in einem Satz mit höchstens fünfzehn Wörtern?']
  - id: paragraph
    name: Ein Absatz
    prompts: ['Wie fängt es an?', 'Was sind die drei Katastrophen?', 'Wie endet es?']
  - id: characters
    name: Die Figuren
    prompts:
      [
        'Wer sind die Hauptfiguren, und was ist der Handlungsstrang jeder einzelnen, in einem Satz?',
        'Was will jede im Großen, und welches konkrete Ziel folgt daraus?',
        'Was steht jeder im Weg, und was lernt jede?',
      ]
  - id: page
    name: Eine Seite
    prompts: ['Mach aus jedem Satz des Absatzes einen eigenen Absatz.']
  - id: synopses
    name: Figuren-Synopsen
    prompts: ['Erzähl die Geschichte aus der Sicht jeder Hauptfigur, auf einer Seite.']
  - id: four-pages
    name: Vier Seiten
    prompts: ['Mach aus jedem Absatz der einseitigen Synopse eine Seite.']
  - id: charts
    name: Figurenbögen
    prompts:
      [
        'Alles über jede Figur: Vorgeschichte, Stimme, was sie will und was sie braucht. Jede kann ein Eintrag in der Welt werden.',
      ]
  - id: scenes
    name: Szenenliste
    prompts:
      [
        'Eine Zeile pro Szene: aus wessen Perspektive, und was geschieht. Füge die Szenen dann in den Binder ein und schreib los.',
      ]
---
