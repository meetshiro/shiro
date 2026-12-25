---
template: scene
name: 'El coste de la tecnología'
description: 'La tecnología funciona, y el lector ve quién la paga.'
for: [science-fiction]
synopsis: '¿Qué les cuesta la tecnología a {{payer}}, y quién ve la factura?'
label: Construcción del mundo
plotlines: [El mundo]
ask:
  - id: payer
    question: '¿Quién paga?'
    into: var.payer
    choices:
      - { id: users, label: 'Quienes la usan', value: 'quienes la usan' }
      - {
          id: makers,
          label: 'Quienes la hacen funcionar',
          description: 'Los trabajadores, los mineros, las mentes dentro de la máquina.',
          value: 'quienes la hacen funcionar',
        }
      - {
          id: left-out,
          label: 'Quienes quedan fuera',
          description: 'Todos los que no pueden pagarla, o no tienen permiso para usarla.',
          value: 'quienes quedan fuera',
        }
---

> ¿Qué hace aquí la tecnología que nada más podría hacer?

> ¿Qué les cuesta a {{payer}}, y con qué frecuencia?

> ¿Quién se beneficia, y cómo mantiene el coste fuera de la vista?

> ¿A qué tendría que renunciar {{cast.lead}} para vivir sin ella?
