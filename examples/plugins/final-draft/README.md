# Final Draft export

Shiro exports scripts to Final Draft itself: a screenplay or stage-play book has a Final Draft
edition in Publish, read from Fountain with dual dialogue, transitions and title page
(docs/script). This plugin stays as a short example of an exporter, for a book written in prose
paragraphs rather than Fountain.

An example exporter. In a screenplay project, Cmd+K › Export as Final Draft (.fdx) writes every
scene as Final Draft paragraphs: a line starting with `INT.` or `EXT.` is a scene heading, a line
in capitals is a character cue, the next line is their dialogue (a line in brackets is a
parenthetical), and the rest is action. A scene without a heading gets one from its title.

Permissions: `read`.
