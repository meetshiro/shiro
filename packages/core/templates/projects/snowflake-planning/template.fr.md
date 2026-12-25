---
template: book
name: 'Méthode du flocon'
description: 'La méthode du flocon dès la première page : une note pour chacune de ses étapes, à remplir dans l’ordre, les personnages qu’elle demande, et un plan sur ses trois désastres.'
fiction: true
structure: three-act
scene_structure: goal-conflict-outcome
target: 90000
start: chapters
# Le livre suit la méthode du flocon (packages/core/processes/snowflake.fr.md) dès le départ : la
# note de chacune de ses étapes est faite avec le livre, dans le dossier de Notes de la méthode,
# et le tiroir les parcourt dans l’ordre. Le modèle ajoute ce que les notes ne peuvent pas tenir :
# une fiche du Monde pour chaque personnage principal, et le plan qu’esquisse le paragraphe.
process: snowflake
subtemplates:
  entries: [snowflake-character, character-interview, goal-motivation-conflict]
defaults:
  role:
    lead: snowflake-character
---
