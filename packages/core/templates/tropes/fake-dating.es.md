---
trope: fake-dating
name: 'Relación falsa'
for: [romance, romantasy]
description: 'Fingen ser pareja, hasta que ya no tienen que fingir.'
expect: 'Condiciones dichas en voz alta, una regla que se romperá y un público al que engañar.'
fresh: 'Dales a los dos una necesidad real de mentir, y haz que el público importe para la trama exterior.'
cast:
  - {
      name: 'El público',
      template: the-audience,
      slot: cast.audience,
      relations:
        [{ to: cast.lead-1, kind: 'engañado por' }, { to: cast.lead-2, kind: 'engañado por' }],
    }
notes:
  - { title: 'Las reglas', template: the-rules, slot: note.the-rules }
beats:
  - {
      id: the-deal,
      name: 'El trato',
      at: 14,
      lane: romance,
      text: 'Acceden a fingir, cada uno por un motivo que no termina de confesar.',
      expect: 'Condiciones dichas en voz alta, y una regla que se romperá.',
      trap: 'Un trato que ninguna persona sensata aceptaría.',
      pivot: 'Que sea otra persona quien se lo proponga.',
      promise: true,
    }
  - {
      id: forgetting-its-fake,
      name: 'Olvidar que es falso',
      at: 45,
      lane: romance,
      text: 'Un momento de ternura sin nadie mirando.',
      promise: true,
    }
  - {
      id: deal-revealed,
      name: 'El trato sale a la luz',
      at: 76,
      lane: romance,
      text: 'El público descubre la verdad, en el peor momento.',
    }
group: secret
pairs: [grumpy-sunshine, workplace, forced-proximity]
clashes:
  - {
      with: marriage-of-convenience,
      why: 'Dos acuerdos a la vez: el segundo difumina las reglas del primero.',
    }
  - {
      with: secret-identity,
      why: 'Dos mentiras a la vez: los lectores pueden dejar de fiarse de ambos protagonistas.',
    }
---
