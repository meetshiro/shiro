---
name: 'Facción'
icon: users
properties:
  purpose: { type: text, long: true, name: 'Propósito' }
  leader: { type: entry, kinds: [character], name: 'Liderada por' }
  members: { type: entries, kinds: [character], name: 'Miembros' }
  allies: { type: entries, kinds: [faction], name: 'Aliados' }
  enemies: { type: entries, kinds: [faction], name: 'Enemigos' }
---
