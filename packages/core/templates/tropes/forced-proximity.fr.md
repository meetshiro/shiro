---
trope: forced-proximity
name: 'Proximité forcée'
for: [romance, romantasy]
description: 'Bloqués par la neige, coincés ensemble, dans un lieu que ni l’un ni l’autre ne peut quitter.'
expect: 'Un lieu dont on ne s’échappe pas, nulle part où cacher ses sentiments, et de petites intimités du quotidien.'
fresh: 'Que le lieu partagé dise quelque chose de chacun des deux.'
cast:
  - { name: 'Le lieu partagé', template: place, kind: place, slot: cast.shared-place }
beats:
  - {
      id: stuck-together,
      name: 'Coincés ensemble',
      at: 20,
      lane: romance,
      text: 'La porte se ferme, la route est coupée, le bail est signé : ils sont coincés.',
      promise: true,
    }
  - {
      id: close-quarters,
      name: 'Sous le même toit',
      at: 35,
      lane: romance,
      text: 'Vivre l’un sur l’autre montre à chacun qui est l’autre à la maison.',
    }
group: closeness
pairs: [grumpy-sunshine, enemies-to-lovers, only-one-bed]
---
