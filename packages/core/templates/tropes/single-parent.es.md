---
trope: single-parent
name: 'Madre o padre soltero'
for: [romance]
description: 'Enamorarse cuando otra persona va primero.'
expect: 'Un niño con voz propia, un padre o una madre que no puede arriesgarse y una familia que va tomando forma.'
fresh: 'Dale al niño un arco propio.'
cast:
  - {
      name: 'El niño',
      template: the-child,
      slot: cast.child,
      relations: [{ to: cast.lead-1, kind: 'hijo de' }],
    }
beats:
  - {
      id: meeting-the-child,
      name: 'Conocer al niño',
      at: 28,
      lane: romance,
      text: 'El otro protagonista conoce al niño, y nada sale como nadie había planeado.',
      promise: true,
    }
group: past
pairs: [second-chance, grumpy-sunshine, slow-burn]
---
