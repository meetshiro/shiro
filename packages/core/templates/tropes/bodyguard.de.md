---
trope: bodyguard
name: 'Bodyguard'
for: [romance, romantasy]
description: 'Einer wird dafür bezahlt, den anderen zu beschützen.'
expect: 'Eine echte Bedrohung, einen Beschützer, der sich nicht binden darf, und einen Moment, in dem Pflicht und Liebe zusammenprallen.'
fresh: 'Lass die beschützte Person einmal den Beschützer retten.'
beats:
  - {
      id: the-assignment,
      name: 'Der Auftrag',
      at: 8,
      lane: outside,
      text: 'Die Bedrohung, der Job und die Regel: niemals zu nah kommen.',
    }
  - {
      id: threat-closes-in,
      name: 'Die Bedrohung rückt näher',
      at: 46,
      lane: outside,
      text: 'Die Gefahr kommt nah, und das Beschützen wird persönlich.',
    }
  - {
      id: duty-or-love,
      name: 'Pflicht oder Liebe',
      at: 85,
      lane: romance,
      text: 'Sie zu beschützen heißt, sie zu verlassen, oder umgekehrt.',
      promise: true,
    }
group: closeness
pairs: [forced-proximity, forbidden-love, only-one-bed]
---
