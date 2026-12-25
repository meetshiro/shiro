---
template: scene
name: 'Der Hinweis'
description: 'Ein echter Hinweis, dem Leser fair vorgelegt und vor aller Augen versteckt.'
for: [mystery, cozy-mystery]
synopsis: 'Was sieht der Leser hier, das die Lösung brauchen wird?'
label: Hinweis gelegt
plotlines: [Die Ermittlung]
ask:
  - id: points-to
    question: 'Worauf weist er hin?'
    into: var.points_to
    choices:
      - { id: who, label: 'Wer es war', value: '{{cast.culprit}}' }
      - { id: when, label: 'Wann es geschah', value: 'die Stunde des Verbrechens' }
      - { id: how, label: 'Wie es geschah', value: 'die Vorgehensweise' }
      - { id: why, label: 'Warum es geschah', value: 'das Motiv' }
---

> Wie sieht der Leser ihn, ohne zu sehen, dass er wichtig ist?

> Was Lauteres in der Szene lenkt den Blick davon ab?

> Was glauben vorerst alle, dass er bedeutet?

> Was wird er bei der Auflösung über {{points_to}} beweisen?
