---
trope: forced-proximity
name: 'Proximidad forzada'
for: [romance, romantasy]
description: 'Atrapados por la nieve, obligados a convivir, compartiendo un espacio que ninguno puede dejar.'
expect: 'Un lugar del que no pueden escapar, ningún sitio donde esconder lo que sienten y pequeñas intimidades domésticas.'
fresh: 'Haz que el lugar compartido diga algo de los dos.'
cast:
  - { name: 'El lugar compartido', template: place, kind: place, slot: cast.shared-place }
beats:
  - {
      id: stuck-together,
      name: 'Atrapados juntos',
      at: 20,
      lane: romance,
      text: 'La puerta se cierra, la carretera se corta, el contrato está firmado: no tienen escapatoria.',
      promise: true,
    }
  - {
      id: close-quarters,
      name: 'Sin espacio',
      at: 35,
      lane: romance,
      text: 'Vivir uno encima del otro les muestra quién es el otro en casa.',
    }
group: closeness
pairs: [grumpy-sunshine, enemies-to-lovers, only-one-bed]
---
