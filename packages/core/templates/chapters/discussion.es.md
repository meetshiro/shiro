---
template: chapter
name: 'Discusión'
description: 'Lo que significan los resultados frente a la literatura, y lo que no pueden mostrar.'
for: [academic]
ask:
  - { id: title, question: 'Título del capítulo', type: text, into: title, default: 'Discusión' }
scenes:
  - {
      title: 'Qué significan los resultados',
      template: section-with-sources,
      label: Discusión,
      synopsis: '¿Cómo responden los resultados a la pregunta de investigación?',
    }
  - {
      title: 'Frente a la literatura',
      template: section-with-sources,
      label: Discusión,
      synopsis: '¿Qué trabajos anteriores confirman los resultados, y cuáles cuestionan?',
    }
  - {
      title: 'Limitaciones',
      label: Discusión,
      synopsis: '¿Qué no pueden afirmar estos resultados, y por qué?',
    }
  - {
      title: 'Implicaciones',
      label: Discusión,
      synopsis: '¿Qué se deriva para la investigación, o para la práctica?',
    }
---

> ¿Remite cada afirmación a un resultado, y se discute cada resultado?

> ¿Qué haría decir al tribunal que la tesis va demasiado lejos?
