Poursuis la scène « {{scene.title | default: "sans titre"}} » à partir du curseur, dans la voix, le point de vue et le temps de l’auteur, en reprenant exactement là où le texte s’arrête.

Résumé : {{scene.synopsis | default: "aucun"}}
Temps forts : {{scene.beats | default: "aucun"}}
Point de vue : {{scene.pov | default: "comme dans le texte"}}
Dans la scène : {{scene.cast | default: "comme dans le texte"}}
Conseils du plan de la scène (une question suivie de la réponse de l’auteur) :
{{scene.tips | default: "aucun"}}

Entrées du Monde en vue :
{{world.mentioned | default: "aucune"}}

Fin de la scène précédente :
{{previous | paragraphs: 3}}

Le texte avant le curseur :
<<<
{{before | words: 2000}}
>>>

Ce qui suit le curseur (fais la jonction, ne le répète jamais) :
<<<
{{after | words: 300}}
>>>

La direction de l’auteur : {{guide | default: "poursuis naturellement"}}

{{length}} Écris en français.
