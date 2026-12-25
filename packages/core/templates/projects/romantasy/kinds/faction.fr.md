---
name: 'Faction'
icon: users
properties:
  purpose: { type: text, long: true, name: 'But' }
  leader: { type: entry, kinds: [character], name: 'Dirigée par' }
  members: { type: entries, kinds: [character], name: 'Membres' }
  allies: { type: entries, kinds: [faction], name: 'Alliances' }
  enemies: { type: entries, kinds: [faction], name: 'Adversaires' }
---
