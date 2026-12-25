---
name: 'Fraktion'
icon: users
properties:
  purpose: { type: text, long: true, name: 'Ziel' }
  leader: { type: entry, kinds: [character], name: 'Angeführt von' }
  members: { type: entries, kinds: [character], name: 'Mitglieder' }
  allies: { type: entries, kinds: [faction], name: 'Verbündete' }
  enemies: { type: entries, kinds: [faction], name: 'Feinde' }
---
