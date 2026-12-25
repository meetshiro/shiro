---
id: world-rules
kind: analyze
version: 1
title: World rules
title_fr: Règles du monde
title_de: 'Regeln der Welt'
title_es: 'Reglas del mundo'
description: Reads the scenes that name a rule of the World, and finds the passages that break it.
description_fr: Lit les scènes qui nomment une règle du monde, et trouve les passages qui l’enfreignent.
description_de: 'Liest die Szenen, die eine Regel der Welt nennen, und findet die Stellen, die sie brechen.'
description_es: 'Lee las escenas que nombran una regla del Mundo y encuentra los pasajes que la rompen.'
icon: eye
surfaces: []
input:
  selection: none
  scope: chapter
run:
  on: manual
  scope: chapter
output:
  to: findings
model:
  prefer: strong
---

The rule of this story's world, with its limits and costs:
{{world.rule}}

Report each passage below where the rule, a limit or a cost is broken: something happens that the rule forbids, or the rule is used without its cost being paid when the text shows it was not paid. Do not report a passage that only speaks of the rule, a character who is wrong about it, or a rule broken on purpose and shown as a surprise in the story. Quote the passage exactly. Write each message in {{language}}, one sentence saying what happens and what the rule says.

{{scope}}
