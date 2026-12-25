---
template: chapter
name: 'Método'
description: 'Cómo se hizo la investigación, para que otra persona pudiera repetirla.'
for: [academic]
ask:
  - { id: title, question: 'Título del capítulo', type: text, into: title, default: 'Método' }
scenes:
  - {
      title: 'Enfoque',
      template: section-with-sources,
      label: Método,
      synopsis: '¿Qué enfoque adopta esta tesis, y por qué este y no otro?',
    }
  - {
      title: 'Datos y fuentes',
      label: Método,
      synopsis: '¿Qué se estudió, cómo se eligió y cómo se recogió?',
    }
  - { title: 'Análisis', label: Método, synopsis: '¿Cómo se analizó el material, paso a paso?' }
  - {
      title: 'Limitaciones y ética',
      label: Método,
      synopsis: '¿Qué no podía ver este método, y qué aprobación necesitó?',
    }
---

> ¿Podría otro investigador repetir esto a partir de lo que está escrito aquí?

> ¿Qué decisión de método cuestionará primero el tribunal, y dónde se defiende?
