---
template: scene
name: 'Reaktion'
description: 'Die Szene nach einem großen Moment, aus der Perspektive der anderen Hauptfigur.'
for: [romance, romantasy]
synopsis: 'Wie erlebt die andere Hauptfigur, was gerade geschehen ist?'
plotlines: ['Die Liebesgeschichte']
ask:
  - id: pov
    question: 'Aus wessen Perspektive?'
    into: pov
    default: lead-2
    choices:
      - { id: lead-2, label: 'Hauptfigur 2', value: cast.lead-2 }
      - { id: lead-1, label: 'Hauptfigur 1', value: cast.lead-1 }
---

> Was spielt sie zuerst im Kopf noch einmal ab, und was versteht sie daran falsch?

> Was hat sie gefühlt, das sie nicht zugeben wird, nicht einmal vor sich selbst?

> Welche ihrer Regeln hat der Moment gebrochen?

> Was beschließt sie jetzt zu tun, und warum ist es genau das Falsche?
