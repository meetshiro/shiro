---
trope: second-chance
name: 'Second Chance'
for: [romance, romantasy]
description: 'Sie haben sich einmal geliebt, und es ist zu Ende gegangen. Jetzt begegnen sie sich wieder.'
expect: 'Eine Vergangenheit, die noch wehtut, das Wiedersehen und die Wahrheit darüber, warum es endete.'
fresh: 'Lass beide sich in der Trennung geirrt haben, jeder auf seine Weise.'
notes:
  - { title: 'Die Vergangenheit', template: the-past, slot: note.the-past }
beats:
  - {
      id: meeting-again,
      beat: 'Meet Cute',
      name: 'Das Wiedersehen',
      at: 10,
      lane: romance,
      text: 'Sie begegnen sich wieder, und die Vergangenheit kommt mit herein.',
      expect: 'Der alte Funke und der alte Schmerz, beide zugleich.',
      trap: 'Die Vergangenheit schon in der ersten Szene zu erklären.',
      pivot: 'Lass sie so tun, als würden sie sich nicht kennen.',
      template: the-reunion,
      promise: true,
    }
  - {
      id: what-went-wrong,
      name: 'Was schiefging',
      at: 55,
      lane: romance,
      text: 'Die wahre Geschichte der ersten Trennung, endlich ausgesprochen.',
      promise: true,
    }
group: past
pairs: [single-parent, slow-burn, forced-proximity]
subtemplates: { scenes: [the-reunion] }
---
