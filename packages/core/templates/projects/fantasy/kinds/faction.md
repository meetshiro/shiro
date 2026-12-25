---
name: 'Faction'
icon: users
properties:
  purpose: { type: text, long: true, name: 'Purpose' }
  leader: { type: entry, kinds: [character], name: 'Led by' }
  members: { type: entries, kinds: [character], name: 'Members' }
  allies: { type: entries, kinds: [faction], name: 'Allies' }
  enemies: { type: entries, kinds: [faction], name: 'Enemies' }
---
