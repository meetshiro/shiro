---
template: book
name: 'Sachbuch mit Exposé'
description: 'Ein Sachbuch, das über ein Exposé verkauft wird: die Teile des Exposés in der Reihenfolge, in der eine Agentur sie liest, dann das Probekapitel.'
fiction: false
target: 60000
start: chapters
# Das Buch folgt von Anfang an dem Prozess Exposé für ein Sachbuch
# (packages/core/processes/book-proposal.md): Die Notiz jedes Teils wird mit dem Buch angelegt, im
# eigenen Notizenordner des Prozesses, und das Probekapitel ist das erste des Manuskripts. Welche
# Art von Buch es ist, bestimmt die Abschnitte, in denen diese Art geschrieben wird.
process: book-proposal
ask:
  - id: kind
    question: 'Das Buch'
    why: 'Es bringt die Abschnittsvorlagen mit, in denen diese Art von Buch geschrieben wird.'
    default: teaches
    choices:
      - id: teaches
        label: 'Vermittelt, wie es geht'
        description: 'Schritte, Methoden, Übungen: Der Leser kann danach etwas.'
        subtemplates: { scenes: [how-to-section, case-study, exercise, key-points] }
      - id: tells
        label: 'Erzählt eine wahre Geschichte'
        description: 'Ereignisse aus den Quellen, als Geschichte erzählt.'
        subtemplates: { scenes: [scene-from-the-record, the-context, reflection] }
      - id: argues
        label: 'Vertritt eine Idee'
        description: 'Eine Behauptung, ihre Belege, und was daraus folgt.'
        subtemplates: { scenes: [the-argument, case-study, reflection] }
---
