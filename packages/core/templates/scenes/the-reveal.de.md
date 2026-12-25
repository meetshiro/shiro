---
template: scene
name: 'Die Auflösung'
description: 'Die Ermittlerin nennt den Täter, mit Hinweisen, die der Leser schon gesehen hat.'
for: [mystery, cozy-mystery]
synopsis: 'Wie beweist {{cast.detective}}, dass {{cast.culprit}} es war?'
pov: cast.detective
label: Hinweis aufgelöst
plotlines: [Die Ermittlung]
values:
  reveal: true
field_defs:
  - {
      key: reveal,
      name: 'Auflösung',
      type: checkbox,
      card: true,
      help: 'Angehakt, wenn die Szene den Täter nennt und zeigt, wie die Hinweise zusammenpassen.',
    }
---

> Wer ist dabei, und warum will {{cast.detective}} sie dabeihaben?

> Welche Hinweise führt die Lösung an, und wo hat der Leser jeden davon gesehen?

> Was ist das eine Detail, das alles wendet, das der Leser hatte und übersah?

> Was tut {{cast.culprit}}, wenn es keinen Ausweg mehr gibt?
