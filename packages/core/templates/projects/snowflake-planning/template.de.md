---
template: book
name: 'Schneeflockenplanung'
description: 'Die Schneeflockenmethode ab der ersten Seite: eine Notiz für jeden ihrer Schritte, der Reihe nach auszufüllen, die Figuren, nach denen sie fragt, und eine Gliederung auf ihren drei Katastrophen.'
fiction: true
structure: three-act
scene_structure: goal-conflict-outcome
target: 90000
start: chapters
# Das Buch folgt von Anfang an dem Schneeflocken-Prozess (packages/core/processes/snowflake.md): Die
# Notiz jedes Schritts wird mit dem Buch angelegt, im eigenen Notizenordner des Prozesses, und der
# Detailbereich führt der Reihe nach durch sie. Die Vorlage ergänzt, was die Notizen allein nicht
# fassen: eine Seite in der Welt für jede Hauptfigur, und die Gliederung, die der Absatz skizziert.
process: snowflake
subtemplates:
  entries: [snowflake-character, character-interview, goal-motivation-conflict]
defaults:
  role:
    lead: snowflake-character
---
