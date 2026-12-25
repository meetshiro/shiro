---
trope: second-chance
name: 'Second chance'
for: [romance, romantasy]
description: 'They loved each other once, and it ended. Now they meet again.'
expect: 'A past that still hurts, the meeting again, and the truth about why it ended.'
fresh: 'Let both of them have been wrong about the break-up, in different ways.'
notes:
  - { title: 'The past', template: the-past, slot: note.the-past }
beats:
  - {
      id: meeting-again,
      beat: 'Meet cute',
      name: 'Meeting again',
      at: 10,
      lane: romance,
      text: 'They meet again, and the past walks in with them.',
      expect: 'The old spark, and the old hurt, at once.',
      trap: 'Explaining the past in the first scene.',
      pivot: 'Have them pretend not to know each other.',
      template: the-reunion,
      promise: true,
    }
  - {
      id: what-went-wrong,
      name: 'What went wrong',
      at: 55,
      lane: romance,
      text: 'The real story of the first break-up, said out loud at last.',
      promise: true,
    }
group: past
pairs: [single-parent, slow-burn, forced-proximity]
subtemplates: { scenes: [the-reunion] }
---
