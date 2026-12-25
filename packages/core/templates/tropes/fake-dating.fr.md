---
trope: fake-dating
name: 'Faux couple'
for: [romance, romantasy]
description: 'Ils font semblant d’être ensemble, jusqu’à ne plus avoir à faire semblant.'
expect: 'Des règles dites à voix haute, une règle qui sera brisée, et un public à tromper.'
fresh: 'Donnez aux deux un vrai besoin de mentir, et que le public compte pour l’intrigue extérieure.'
cast:
  - {
      name: 'Le public',
      template: the-audience,
      slot: cast.audience,
      relations: [{ to: cast.lead-1, kind: 'cible de' }, { to: cast.lead-2, kind: 'cible de' }],
    }
notes:
  - { title: 'Les règles', template: the-rules, slot: note.the-rules }
beats:
  - {
      id: the-deal,
      name: 'Le marché',
      at: 14,
      lane: romance,
      text: 'Ils acceptent de faire semblant, chacun pour une raison à demi avouée.',
      expect: 'Des règles dites à voix haute, et une règle qui sera brisée.',
      trap: 'Un marché qu’aucune personne sensée n’accepterait.',
      pivot: 'Que quelqu’un d’autre le propose pour eux.',
      promise: true,
    }
  - {
      id: forgetting-its-fake,
      name: 'Oublier que c’est faux',
      at: 45,
      lane: romance,
      text: 'Un moment tendre, sans aucun public.',
      promise: true,
    }
  - {
      id: deal-revealed,
      name: 'Le marché éclate',
      at: 76,
      lane: romance,
      text: 'Le public apprend la vérité, au pire moment.',
    }
group: secret
pairs: [grumpy-sunshine, workplace, forced-proximity]
clashes:
  - {
      with: marriage-of-convenience,
      why: 'Deux arrangements à la fois : le second brouille les règles du premier.',
    }
  - {
      with: secret-identity,
      why: 'Deux mensonges à la fois : les lecteurs risquent de ne plus croire aucun des deux.',
    }
---
