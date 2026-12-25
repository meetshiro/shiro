---
template: scene
name: 'Erstkontakt'
description: 'Die erste Begegnung mit einem Geist, der nicht menschlich ist, und was jede Seite missversteht.'
for: [science-fiction]
synopsis: 'Was wollen {{cast.lead}} und {{other}} von dieser ersten Begegnung?'
pov: cast.lead
label: Haupthandlung
plotlines: [Die Handlung]
ask:
  - id: other
    question: 'Wer, oder was, wird getroffen?'
    into: var.other
    choices:
      - { id: alien, label: 'Ein Alien', value: 'das Alien' }
      - { id: machine, label: 'Eine Maschinenintelligenz', value: 'die Maschine' }
      - {
          id: strangers,
          label: 'Andere Menschen',
          description: 'Ein Volk, so lange abgeschnitten, dass es fremd geworden ist.',
          value: 'die Fremden',
        }
---

> Woran erkennt {{cast.lead}} zuerst, dass {{other}} jemand ist und nicht etwas?

> Was ist der erste Austausch: ein Zeichen, ein Geschenk, eine Drohung?

> Was versteht jede Seite an der anderen falsch?

> Was beschließt {{cast.lead}}, danach niemandem zu erzählen?
