---
template: book
name: 'Planificación copo de nieve'
description: 'El método del copo de nieve desde la primera página: una nota para cada uno de sus pasos, para rellenar en orden, los personajes que pide y un esquema sobre sus tres desastres.'
fiction: true
structure: three-act
scene_structure: goal-conflict-outcome
target: 90000
start: chapters
# El libro sigue el proceso del copo de nieve (packages/core/processes/snowflake.md) desde el
# principio: la nota de cada paso se crea con el libro, en la propia carpeta de Notas del proceso, y
# el panel de detalles las recorre en orden. La plantilla añade lo que las notas solas no pueden
# contener: una página en el Mundo para cada personaje principal, y el esquema que esboza el
# párrafo.
process: snowflake
subtemplates:
  entries: [snowflake-character, character-interview, goal-motivation-conflict]
defaults:
  role:
    lead: snowflake-character
---
