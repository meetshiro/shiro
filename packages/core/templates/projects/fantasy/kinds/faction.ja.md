---
name: '勢力'
icon: users
properties:
  purpose: { type: text, long: true, name: '目的' }
  leader: { type: entry, kinds: [character], name: '指導者' }
  members: { type: entries, kinds: [character], name: '構成員' }
  allies: { type: entries, kinds: [faction], name: '同盟' }
  enemies: { type: entries, kinds: [faction], name: '敵対勢力' }
---
