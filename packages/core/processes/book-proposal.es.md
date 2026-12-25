---
process: publishing
name: Propuesta de libro
description: 'Las partes de una propuesta de no ficción, en el orden en que las lee un agente, y después un capítulo de muestra.'
for: [non-fiction]
steps:
  - id: overview
    name: Presentación
    prompts:
      [
        '¿De qué trata el libro, en una frase?',
        '¿Por qué ahora?',
        '¿Qué sabrá o sabrá hacer el lector al terminar?',
      ]
  - id: audience
    name: Público
    prompts:
      [
        '¿Quién comprará este libro, y dónde buscan ya esos lectores lo que ofrece?',
        '¿Cuántos son, y cómo lo sabes?',
      ]
  - id: comparables
    name: Títulos comparables
    prompts:
      [
        '¿Qué tres a cinco libros recientes estarán a su lado en la estantería?',
        'Para cada uno: ¿qué hace bien, y qué aporta el tuyo que él no aporta?',
      ]
  - id: platform
    name: Tu plataforma
    prompts:
      ['¿Por qué eres tú quien debe escribir este libro?', '¿Quién te escucha ya, y cuántos son?']
  - id: marketing
    name: Promoción
    prompts:
      [
        '¿Qué harás tú para llegar a los lectores cuando salga el libro?',
        '¿Qué personas, grupos o medios te ayudarán, y por qué?',
      ]
  - id: chapters
    name: Resúmenes de los capítulos
    prompts: ['¿Qué hace cada capítulo, en un párrafo?']
  - id: sample
    name: Capítulo de muestra
    into: manuscript
    words: 5000
    prompts: ['Escribe un capítulo tal como estará en el libro.']
---
