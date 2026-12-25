---
process: planning
name: Método del copo de nieve
description: 'Planifica una novela paso a paso, de una frase a una lista de escenas, según Randy Ingermanson.'
for: [fiction]
steps:
  - id: sentence
    name: Una frase
    prompts: ['¿De qué trata el libro, en una frase de quince palabras o menos?']
  - id: paragraph
    name: Un párrafo
    prompts: ['¿Cómo empieza?', '¿Cuáles son los tres desastres?', '¿Cómo termina?']
  - id: characters
    name: Los personajes
    prompts:
      [
        '¿Quiénes son los personajes principales, y cuál es la línea argumental de cada uno, en una frase?',
        '¿Qué quiere cada uno en abstracto, y qué objetivo concreto se deriva de ello?',
        '¿Qué se interpone en el camino de cada uno, y qué aprende cada uno?',
      ]
  - id: page
    name: Una página
    prompts: ['Convierte cada frase del párrafo en un párrafo propio.']
  - id: synopses
    name: Sinopsis de personajes
    prompts:
      ['Cuenta la historia desde el punto de vista de cada personaje principal, en una página.']
  - id: four-pages
    name: Cuatro páginas
    prompts: ['Convierte cada párrafo de la sinopsis de una página en una página.']
  - id: charts
    name: Fichas de personajes
    prompts:
      [
        'Todo sobre cada personaje: historia, voz, lo que quiere y lo que necesita. Cada uno puede convertirse en una ficha del Mundo.',
      ]
  - id: scenes
    name: Lista de escenas
    prompts:
      [
        'Una línea por escena: quién tiene el punto de vista y qué ocurre. Después añade las escenas al archivador y escribe.',
      ]
---
