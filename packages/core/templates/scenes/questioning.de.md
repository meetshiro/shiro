---
template: scene
name: 'Verhör'
description: 'Die Ermittlerin befragt eine verdächtige Person oder einen Zeugen, und jemand lügt.'
for: [mystery, cozy-mystery]
synopsis: 'Was braucht {{cast.detective}} aus diesem Gespräch, und was weiß {{questioned}}?'
pov: cast.detective
plotlines: [Die Ermittlung]
ask:
  - id: who
    question: 'Wer wird befragt?'
    into: var.questioned
    choices:
      - { id: suspect-1, label: 'Verdächtiger 1', value: '{{cast.suspect-1}}' }
      - { id: suspect-2, label: 'Verdächtiger 2', value: '{{cast.suspect-2}}' }
      - { id: suspect-3, label: 'Verdächtiger 3', value: '{{cast.suspect-3}}' }
      - { id: suspect-4, label: 'Verdächtiger 4', value: '{{cast.suspect-4}}' }
      - {
          id: culprit,
          label: 'Der Täter',
          description: 'Befragt wie die anderen, und lügt gut.',
          value: '{{cast.culprit}}',
        }
      - { id: witness, label: 'Ein Zeuge', value: 'der Zeuge' }
---

> Was will {{questioned}} den Ermittelnden weismachen?

> Was ist die Lüge, und welches kleine wahre Detail wird sie später verraten?

> Was lässt {{questioned}} über jemand anderen durchblicken?

> Was fragt {{cast.detective}} nicht, und warum?
