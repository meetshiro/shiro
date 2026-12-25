---
trope: second-chance
name: 'Segunda oportunidad'
for: [romance, romantasy]
description: 'Se quisieron una vez, y se acabó. Ahora vuelven a encontrarse.'
expect: 'Un pasado que todavía duele, el reencuentro y la verdad sobre por qué terminó.'
fresh: 'Que los dos se hayan equivocado sobre la ruptura, cada uno a su manera.'
notes:
  - { title: 'El pasado', template: the-past, slot: note.the-past }
beats:
  - {
      id: meeting-again,
      beat: 'El primer encuentro',
      name: 'El reencuentro',
      at: 10,
      lane: romance,
      text: 'Vuelven a encontrarse, y el pasado entra con ellos.',
      expect: 'La vieja chispa y la vieja herida, a la vez.',
      trap: 'Explicar el pasado en la primera escena.',
      pivot: 'Haz que finjan no conocerse.',
      template: the-reunion,
      promise: true,
    }
  - {
      id: what-went-wrong,
      name: 'Qué salió mal',
      at: 55,
      lane: romance,
      text: 'La verdadera historia de la primera ruptura, dicha por fin en voz alta.',
      promise: true,
    }
group: past
pairs: [single-parent, slow-burn, forced-proximity]
subtemplates: { scenes: [the-reunion] }
---
