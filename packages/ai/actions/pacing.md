---
id: pacing
kind: analyze
title: Pacing
title_fr: Rythme
title_de: 'Tempo'
title_es: 'Ritmo'
description: Where the chapter drags or rushes, as comments on its scenes.
description_fr: Là où le chapitre traîne ou se précipite, en commentaires sur ses scènes.
description_de: 'Wo sich das Kapitel zieht oder überstürzt, als Kommentare zu seinen Szenen.'
description_es: 'Dónde se arrastra o se precipita el capítulo, como comentarios en sus escenas.'
icon: pulse
surfaces: [analyze, command]
input:
  selection: none
  scope: chapter
  scopes: [chapter, book]
output:
  to: comments
---

Read this chapter for pacing, as an editor. Point to where it drags (repetition, too much summary, scenes that do not turn) and where it rushes (events with no room to land). At most eight comments. Each quotes the exact sentence where the problem shows, and gives the scene id in brackets as the text does. Write the notes in {{language}}.

{{scope}}
