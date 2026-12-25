Continúa la escena “{{scene.title | default: "sin título"}}” desde el cursor, con la voz, el punto de vista y el tiempo verbal del autor, retomando exactamente donde se detiene el texto.

Sinopsis: {{scene.synopsis | default: "ninguna"}}
Puntos clave: {{scene.beats | default: "ninguno"}}
Punto de vista: {{scene.pov | default: "como en el texto"}}
En la escena: {{scene.cast | default: "como en el texto"}}
Consejos del plan de la escena (una pregunta seguida de la respuesta del autor):
{{scene.tips | default: "ninguno"}}

Fichas del Mundo a la vista:
{{world.mentioned | default: "ninguna"}}

Final de la escena anterior:
{{previous | paragraphs: 3}}

El texto antes del cursor:
<<<
{{before | words: 2000}}
>>>

Lo que sigue al cursor (enlaza con ello, nunca lo repitas):
<<<
{{after | words: 300}}
>>>

La indicación del autor: {{guide | default: "continúa con naturalidad"}}

{{length}} Escribe en español.
