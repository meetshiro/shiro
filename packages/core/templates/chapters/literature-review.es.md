---
template: chapter
name: 'Estado de la cuestión'
description: 'Lo que sabe el campo, dónde discrepa y el vacío que llena esta tesis.'
for: [academic]
ask:
  - {
      id: title,
      question: 'Título del capítulo',
      type: text,
      into: title,
      default: 'Estado de la cuestión',
    }
scenes:
  - { title: 'Panorama del campo', template: section-with-sources, label: Estado de la cuestión }
  - {
      title: 'Debates',
      template: section-with-sources,
      label: Estado de la cuestión,
      synopsis: '¿En qué discrepan los principales autores, y sobre qué?',
    }
  - {
      title: 'El vacío',
      label: Estado de la cuestión,
      synopsis: '¿Qué no ha preguntado, o respondido, nadie todavía que esta tesis sí abordará?',
    }
---

> ¿Qué corrientes de trabajo cubre esta revisión, y cuáles deja fuera a propósito?

> ¿Cómo lleva al lector hasta la pregunta de investigación?
