---
template: book
name: 'No ficción con propuesta'
description: 'Un libro de no ficción que se vende con una propuesta: las partes de la propuesta en el orden en que las lee un agente, y después el capítulo de muestra.'
fiction: false
target: 60000
start: chapters
# El libro sigue el proceso Propuesta de libro (packages/core/processes/book-proposal.md) desde el
# principio: la nota de cada parte se crea con el libro, en la propia carpeta de Notas del proceso,
# y el capítulo de muestra es el primero del manuscrito. El tipo de libro trae las secciones con las
# que se escribe ese tipo.
process: book-proposal
ask:
  - id: kind
    question: 'El libro'
    why: 'Trae las plantillas de sección con las que se escribe ese tipo de libro.'
    default: teaches
    choices:
      - id: teaches
        label: 'Enseña a hacer algo'
        description: 'Pasos, métodos, ejercicios: el lector termina sabiendo hacer algo.'
        subtemplates: { scenes: [how-to-section, case-study, exercise, key-points] }
      - id: tells
        label: 'Cuenta una historia real'
        description: 'Hechos documentados, contados como una historia.'
        subtemplates: { scenes: [scene-from-the-record, the-context, reflection] }
      - id: argues
        label: 'Defiende una idea'
        description: 'Una afirmación, sus pruebas y lo que se deriva de ella.'
        subtemplates: { scenes: [the-argument, case-study, reflection] }
---
