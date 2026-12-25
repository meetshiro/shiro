---
template: chapter
name: 'Resultados'
description: 'Lo que encontró la investigación, mostrado antes de interpretarlo.'
for: [academic]
ask:
  - { id: title, question: 'Título del capítulo', type: text, into: title, default: 'Resultados' }
scenes:
  - {
      title: 'Panorama',
      label: Resultados,
      synopsis: '¿Cuáles son los resultados principales, en el orden en que los presenta este capítulo?',
    }
  - {
      title: 'Primer resultado',
      label: Resultados,
      synopsis: '¿Qué muestran los datos, con la figura o la cita que lo muestra?',
    }
  - {
      title: 'Segundo resultado',
      label: Resultados,
      synopsis: '¿Qué muestra el siguiente dato, y qué añade al primero?',
    }
  - {
      title: 'Resumen',
      label: Resultados,
      synopsis: '¿Qué resultado responde a qué parte de la pregunta de investigación?',
    }
---

> ¿A qué parte de la pregunta de investigación responde este capítulo?

> ¿Hay aquí algo que ya es interpretación y pertenece a la discusión?
