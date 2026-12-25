---
template: scene
name: 'Primer contacto'
description: 'El primer encuentro con una mente que no es humana, y lo que cada lado malinterpreta.'
for: [science-fiction]
synopsis: '¿Qué quiere cada lado de este primer encuentro con {{other}}?'
pov: cast.lead
label: Trama principal
plotlines: [La trama]
ask:
  - id: other
    question: '¿Con quién, o con qué, se encuentran?'
    into: var.other
    choices:
      - { id: alien, label: 'Un alienígena', value: 'el alienígena' }
      - { id: machine, label: 'Una mente artificial', value: 'la máquina' }
      - {
          id: strangers,
          label: 'Otros humanos',
          description: 'Un pueblo aislado tanto tiempo que se ha vuelto extraño.',
          value: 'los extraños',
        }
---

> ¿Cómo sabe {{cast.lead}} por primera vez que {{other}} es alguien, y no algo?

> ¿Cuál es el primer intercambio: una señal, un regalo, una amenaza?

> ¿Qué malinterpreta cada lado del otro?

> ¿Qué decide {{cast.lead}} no contarle a nadie después?
