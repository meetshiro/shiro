---
template: scene
name: 'Meet Cute'
description: 'Die erste Begegnung einer Liebesgeschichte.'
for: [romance, romantasy]
synopsis: 'Wo begegnen sich {{cast.lead-1}} und {{cast.lead-2}} zum ersten Mal, und was geht schief?'
plotlines: ['Die Liebesgeschichte']
values: { tension: 2, heat: 1 }
field_defs:
  - {
      key: tension,
      name: 'Spannung',
      type: rating,
      help: 'Wie angespannt sich die Szene anfühlt, von 1 (ruhig) bis 5 (zum Luftanhalten).',
    }
  - {
      key: heat,
      name: 'Spice',
      type: rating,
      help: 'Wie sinnlich die Szene ist, von 1 (ein Blick) bis 5 (alles auf der Seite).',
    }
---

> Wo sind sie, und warum sind beide dort?

> Welchen ersten Eindruck macht jeder der beiden, und wie falsch ist er?

> Welcher Funke, und welche Reibung?

> Was denkt jeder der beiden, als sie auseinandergehen?
