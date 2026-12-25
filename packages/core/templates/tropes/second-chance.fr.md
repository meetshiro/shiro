---
trope: second-chance
name: 'Seconde chance'
for: [romance, romantasy]
description: 'Ils se sont aimés autrefois, et c’est fini. Les voilà face à face.'
expect: 'Un passé qui fait encore mal, les retrouvailles, et la vérité sur la fin.'
fresh: 'Que chacun se soit trompé sur la rupture, de façon différente.'
notes:
  - { title: 'Le passé', template: the-past, slot: note.the-past }
beats:
  - {
      id: meeting-again,
      beat: 'Rencontre',
      name: 'Les retrouvailles',
      at: 10,
      lane: romance,
      text: 'Ils se retrouvent, et le passé entre avec eux.',
      expect: 'La vieille étincelle et la vieille blessure, à la fois.',
      trap: 'Tout expliquer du passé dans la première scène.',
      pivot: 'Qu’ils fassent semblant de ne pas se connaître.',
      template: the-reunion,
      promise: true,
    }
  - {
      id: what-went-wrong,
      name: 'Ce qui a mal tourné',
      at: 55,
      lane: romance,
      text: 'La vraie histoire de la première rupture, enfin dite.',
      promise: true,
    }
group: past
pairs: [single-parent, slow-burn, forced-proximity]
subtemplates: { scenes: [the-reunion] }
---
