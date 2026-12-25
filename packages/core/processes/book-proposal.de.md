---
process: publishing
name: Exposé für ein Sachbuch
description: 'Die Teile eines Sachbuch-Exposés, in der Reihenfolge, in der eine Agentur sie liest, dann ein Probekapitel.'
for: [non-fiction]
steps:
  - id: overview
    name: Überblick
    prompts:
      [
        'Worum geht es in dem Buch, in einem Satz?',
        'Warum jetzt?',
        'Was weiß oder kann der Leser am Ende?',
      ]
  - id: audience
    name: Zielgruppe
    prompts:
      [
        'Wer wird dieses Buch kaufen, und wo suchen diese Leser heute schon danach?',
        'Wie viele sind es, und woher weißt du das?',
      ]
  - id: comparables
    name: Vergleichstitel
    prompts:
      [
        'Welche drei bis fünf aktuellen Bücher stehen im Regal neben ihm?',
        'Zu jedem: Was macht es gut, und was bietet deines, das es nicht bietet?',
      ]
  - id: platform
    name: Deine Plattform
    prompts:
      [
        'Warum bist du die richtige Person für dieses Buch?',
        'Wer hört dir schon zu, und wie viele sind es?',
      ]
  - id: marketing
    name: Marketing
    prompts:
      [
        'Was tust du selbst, um Leser zu erreichen, wenn das Buch erscheint?',
        'Welche Menschen, Gruppen oder Medien helfen dir dabei, und warum?',
      ]
  - id: chapters
    name: Kapitelübersicht
    prompts: ['Was leistet jedes Kapitel, in einem Absatz?']
  - id: sample
    name: Probekapitel
    into: manuscript
    words: 5000
    prompts: ['Schreibe ein Kapitel so, wie es im Buch stehen wird.']
---
