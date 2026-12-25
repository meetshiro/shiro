---
template: book
name: 'Non-fiction avec proposition éditoriale'
description: 'Un livre de non-fiction vendu sur proposition : les parties de la proposition dans l’ordre où un agent les lit, puis le chapitre d’exemple.'
fiction: false
target: 60000
start: chapters
# Le livre suit la méthode Proposition de livre (packages/core/processes/book-proposal.fr.md) dès
# le départ : la note de chaque partie est faite avec le livre, dans le dossier de Notes de la
# méthode, et le chapitre d’exemple est le premier du manuscrit. Le genre de livre apporte les
# sections dans lesquelles il s’écrit.
process: book-proposal
ask:
  - id: kind
    question: 'Le livre'
    why: 'Cela apporte les modèles de section dans lesquels s’écrit ce genre de livre.'
    default: teaches
    choices:
      - id: teaches
        label: 'Enseigne une pratique'
        description: 'Des étapes, des méthodes, des exercices : le lecteur en ressort capable de faire quelque chose.'
        subtemplates: { scenes: [how-to-section, case-study, exercise, key-points] }
      - id: tells
        label: 'Raconte une histoire vraie'
        description: 'Des faits attestés, racontés comme une histoire.'
        subtemplates: { scenes: [scene-from-the-record, the-context, reflection] }
      - id: argues
        label: 'Défend une idée'
        description: 'Une thèse, ses preuves, et ce qui en découle.'
        subtemplates: { scenes: [the-argument, case-study, reflection] }
---
