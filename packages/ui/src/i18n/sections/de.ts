// What the interface says in a book whose scenes are sections (Settings › Book › Names, `bookNames`
// in core), key by key: each string here stands in for the one at that key while such a book is
// open (`setSceneWord` in messages.ts). Only strings that name scenes are here; test/i18n-sections.test.ts holds
// that every new one is.

export default {
  'start.outlineRated.one':
    'Ich habe außerdem jeden Abschnitt von 1 bis 10 nach „{name}“ bewertet, damit du siehst, wie sich das im Lauf des Buchs verändert. Bitte mich, die Bewertung zu entfernen, wenn du sie nicht brauchst.',
  'start.outlineRated.two':
    'Ich habe außerdem jeden Abschnitt von 1 bis 10 nach „{a}“ und nach „{b}“ bewertet, damit du siehst, wie sich das im Lauf des Buchs verändert. Bitte mich, eine der Bewertungen zu entfernen, wenn du sie nicht brauchst.',
  'shell.closeBlocked.body':
    'Shiro konnte sie nicht speichern und versucht es weiter. Schließe noch einmal, um trotzdem zu schließen: Eine Wiederherstellungskopie bleibt erhalten, und die Wörter sind wieder da, wenn du den Abschnitt öffnest.',
  'shiro.start.outlined': '{n} Abschnitte geplant · {m} geschrieben',
  'shiro.start.barProse': '{n} von {total} Abschnitten haben Text',
  'start.voice.keepingCount': 'Ich lege die Gliederung ins Buch: {done} von {total} Abschnitten',
  'shiro.start.barPass': '{n} von {total} Abschnitten in diesem Durchgang erledigt',
  'shiro.addContext': 'Kontext hinzufügen: einen Abschnitt, einen Eintrag, eine Notiz',
  'shiro.mention': 'Abschnitt oder Eintrag erwähnen',
  'shiro.voice.sortPrompt':
    'Sortiere, was ich gerade gesagt habe, ins Buch ein: Gliederungspunkte für die Abschnitte und die Handlung, Welt-Einträge für die Menschen, Orte und Dinge, die ich beschrieben habe, und eine Notiz für den Rest. Sag mir dann kurz, was wohin gekommen ist.',
  'shiro.changes.check.tenses': 'Der Abschnitt steht im {scene}, dies hier im {edit}',
  'shiro.changes.created': 'Neuer Abschnitt',
  'shiro.changes.fields': 'Abschnittsfelder',
  'shiro.cards.addScenes': 'Abschnitt hinzufügen | Die {n} Abschnitte hinzufügen',
  'shiro.kinds.scene': 'Abschnitt',
  'count.first.why':
    'Jedes Wort, das du hinzufügst, zählt, getippt oder eingefügt, in jedem deiner eigenen Bücher. Importierte Bücher, die Beispiele und Shiros Wörter zählen nicht, deshalb kann die Zahl unter der Zählung des Abschnitts liegen.',
  'count.target': 'Fortschritt zum Ziel des Abschnitts',
  'suggestions.none': 'Keine Vorschläge in diesem Abschnitt.',
  'sceneIndex.label': 'In diesem Abschnitt',
  'cleanImages.hint':
    'Nichts im Projekt verwendet diese Bilder noch: kein Abschnitt, keine Notiz, kein Welt-Eintrag, kein Schnappschuss und kein früherer Entwurf. Hake die an, die in den Papierkorb sollen.',
  'comments.removedScene': 'Ein entfernter Abschnitt',
  'palette.readScene': 'Abschnitt vorlesen',
  'settings.privacy.spotlightHint':
    'Deine Abschnitte und Figuren erscheinen, wenn du auf deinem iPhone oder iPad suchst. Sie bleiben nur auf diesem Gerät.',
  'palette.phonePlaceholder': 'Abschnitt, Name oder Notiz finden',
  'palette.placeholderScope.scenes': 'Abschnitte und Notizen durchsuchen',
  'palette.replaceHint':
    'Öffnet Suchen und Ersetzen des Projekts mit diesen Wörtern, um sie in jedem Abschnitt zu ändern, in dem sie vorkommen.',
  'palette.askHint':
    'Beginnt eine neue Unterhaltung mit dieser Frage und hängt die oben gefundenen Abschnitte an.',
  'palette.category.scene': 'Abschnitt',
  'palette.scenes': 'Abschnitte und Notizen',
  'palette.newScene': 'Neuer Abschnitt',
  'palette.splitScene': 'Abschnitt an der Einfügemarke teilen',
  'palette.mergeScene': 'Mit nächstem Abschnitt zusammenführen',
  'palette.trashScene': 'Abschnitt in den Papierkorb legen',
  'inspect.docs.title': 'Gesendete Abschnitte und Notizen',
  'replace.scopes.scene': 'Dieser Abschnitt',
  'replace.replaced':
    '{n} Treffer ersetzt. Der Abschnitt hat einen Schnappschuss von direkt davor. | {n} Treffer ersetzt. Jeder geänderte Abschnitt hat einen Schnappschuss von direkt davor.',
  'replace.skippedLocked':
    'Ein gesperrter Abschnitt blieb, wie er war. | {n} gesperrte Abschnitte blieben, wie sie waren.',
  'inbox.to.scene': 'Neuer Abschnitt in',
  'inbox.filed.scene': 'Als Abschnitt „{title}“ abgelegt.',
  'history.scenes': '{n} Abschnitt | {n} Abschnitte',
  'progress.partEmpty': '{percent} %, {n} Abschnitt leer | {percent} %, {n} Abschnitte leer',
  'progress.shareHint':
    'Sein Anteil an {part}: {words} Wörter auf {n} Abschnitt. Den eigenen Zielwert des Abschnitts legst du in seinem Detailbereich fest. | Sein Anteil an {part}: {words} Wörter auf {n} Abschnitten. Den eigenen Zielwert eines Abschnitts legst du in seinem Detailbereich fest.',
  'progress.aimLabel': '{words} der {aim} Wörter, die dieser Abschnitt anpeilt',
  'sprint.onScene': 'Sprint an diesem Abschnitt, {minutes} Min.',
  'sprint.noteHint':
    'Wo du aufgehört hast, was als Nächstes kommt. Sie erscheint, wenn du diesen Abschnitt wieder öffnest.',
  'sprint.onSceneLeft': 'Sprint an diesem Abschnitt, {minutes} Min., noch {n} Wörter',
  'whiteboard.scenes': 'Abschnitte und Notizen',
  'whiteboard.empty':
    'Ein leeres Whiteboard. Füge Notizen, Abschnitte, Einträge und Bilder hinzu, zieh Pfeile zwischen ihnen und übernimm dann die Reihenfolge ins Manuskript.',
  'whiteboard.everyScene': 'Alle Abschnitte auslegen',
  'whiteboard.makeScene': 'Zum Abschnitt machen',
  'whiteboard.madeScene': '{title} ist jetzt ein Abschnitt in {chapter}.',
  'whiteboard.sceneCardAt': '{title}, Abschnitt {n} von Kapitel {chapter}. {synopsis}',
  'whiteboard.sceneCardLoose': '{title}, Abschnitt {n}. {synopsis}',
  'whiteboard.positionLoose': 'Abschnitt {n}',
  'whiteboard.missingScenes':
    '{n} Abschnitt ist nicht auf dem Whiteboard. | {n} Abschnitte sind nicht auf dem Whiteboard.',
  'whiteboard.sceneTitle': 'Abschnittstitel',
  'whiteboard.sceneCreate': 'Abschnitt erstellen',
  'whiteboard.sceneCard': '{title}, Abschnitt. {synopsis}',
  'whiteboard.picker.docs': 'Abschnitte und Notizen hinzufügen',
  'whiteboard.commitView.intro':
    'Abschnittskarten legen die Reihenfolge ihrer Abschnitte im Buch fest. Eine Gruppe, die nach einem Kapitel benannt ist, schickt ihre Abschnitte an den Anfang dieses Kapitels, und eine Gruppe mit neuem Namen wird zu einem neuen Kapitel. Abschnitte, die nicht auf dem Whiteboard sind, bleiben, wo sie sind.',
  'whiteboard.commitView.moves':
    '{n} Abschnitt wird verschoben. | {n} Abschnitte werden verschoben.',
  'whiteboard.commitView.noScenes': 'Noch keine Abschnittskarten auf dem Whiteboard.',
  'whiteboard.commitView.done':
    'Reihenfolge des Manuskripts aktualisiert: {n} Abschnitt verschoben. | Reihenfolge des Manuskripts aktualisiert: {n} Abschnitte verschoben.',
  'board.start.blankText': 'Ein Kapitel und ein Abschnitt. Plane beim Schreiben.',
  'board.start.shiroText': 'Sag, worum es im Buch geht. Shiro schlägt Kapitel und Abschnitte vor.',
  'board.outline.scenes': '{n} Abschnitt | {n} Abschnitte',
  'board.splitAtBreak': 'Am Abschnittsumbruch teilen',
  'board.splitHelp':
    'Hier bricht der Text um. Teile ihn in zwei Abschnitte; vorher wird ein Schnappschuss angelegt.',
  'board.gaps.away':
    '{who} fehlt {n} Abschnitt lang nach „{title}“ | {who} fehlt {n} Abschnitte lang nach „{title}“',
  'board.gaps.pov':
    'Kein Abschnitt aus der Perspektive von {who}, {n} Abschnitt lang nach „{title}“ | Kein Abschnitt aus der Perspektive von {who}, {n} Abschnitte lang nach „{title}“',
  'board.gaps.flat':
    '{n} ruhiger Abschnitt in Folge ab „{title}“ | {n} ruhige Abschnitte in Folge ab „{title}“',
  'board.gaps.still':
    '{n} Abschnitt, in dem nichts kippt, ab „{title}“ | {n} Abschnitte in Folge, in denen nichts kippt, ab „{title}“',
  'board.suggest.discussAsk': 'Welcher Abschnitt fehlt nach {title}?',
  'board.suggest.ask': 'Abschnitte vorschlagen',
  'board.suggest.busy': 'Abschnitte werden vorgeschlagen…',
  'board.suggest.card': 'Vorgeschlagener Abschnitt: {title}',
  'board.suggest.add': 'Abschnitt hinzufügen',
  'board.suggest.failed.model': 'Wähle ein Modell, um Abschnitte vorzuschlagen.',
  'board.suggest.failed.none': 'Shiro hat keinen fehlenden Abschnitt gefunden.',
  'board.suggest.failed.error':
    'Shiro konnte keine Abschnitte vorschlagen. Versuch es noch einmal.',
  'board.reading.showScenes': 'Abschnitte anzeigen',
  'board.reading.name': 'Kapitel oder Abschnitt',
  'board.charts.empty': 'Für diese Abschnitte gibt es noch nichts zu zeichnen.',
  'board.charts.at': 'Abschnitt oder Kapitel',
  'board.charts.marks.cast': 'Im Abschnitt',
  'board.chosen': '{n} Abschnitte ausgewählt',
  'board.onScenes': 'Bei {n} Abschnitten',
  'board.empty': 'Noch keine Abschnitte. Drück {keys}, um einen zu beginnen.',
  'board.emptyPlain': 'Noch keine Abschnitte.',
  'board.cannotMove':
    'Deine Rolle erlaubt dir nicht, diesen Abschnitt nach {chapter} zu verschieben.',
  'board.mergeNotAllowed': 'Deine Rolle erlaubt dir nicht, diese Abschnitte zusammenzuführen.',
  'board.scenes': '{n} Abschnitt | {n} Abschnitte',
  'board.toolsTitle': 'Werkzeuge, die die Eigenschaften der Abschnitte lesen',
  'board.toolInfo.timeline': 'Abschnitte in der Reihenfolge, in der die Dinge geschehen',
  'board.toolInfo.grid': 'Ein Beat pro Handlungsstrang, Abschnitt für Abschnitt',
  'board.noMatch': 'Kein Abschnitt passt zu diesen Filtern.',
  'board.newScene': 'Abschnitt',
  'board.newSceneIn': 'Neuer Abschnitt in {chapter}',
  'board.newSceneTitle': 'Titel des neuen Abschnitts in {chapter}',
  'board.composerHint':
    'Enter fügt den Abschnitt hinzu und beginnt einen weiteren; ohne Titel nummeriert Shiro ihn. Umschalt und Enter fügen ihn hinzu und zeigen seine Details. Escape bricht ab.',
  'board.statusLine': 'Abschnitte nach Status in {chapter}: {list}',
  'board.cardHelp':
    'Enter öffnet den Abschnitt. Umschalt und Leertaste zeigen eine Vorschau. Die Leertaste nimmt ihn auf, um ihn mit den Pfeiltasten zu verschieben. Ein Klick zeigt ihn im Bereich, und Escape schließt den Bereich.',
  'board.drag.landsMany': '{n} Abschnitte landen in {chapter}',
  'board.drag.movedMany': '{n} Abschnitte nach {chapter} verschoben',
  'board.drag.pickedMany': '{n} Abschnitte mit {title} aufgenommen.',
  'board.insertHere': 'Neuer Abschnitt hier',
  'board.insertAfter': 'Neuer Abschnitt nach {title}',
  'board.mergeNext': 'Mit nächstem Abschnitt zusammenführen',
  'board.merged':
    '{title} enthält jetzt den Text von {n} Abschnitten. Die anderen liegen im Papierkorb.',
  'board.mergeLocked': 'Ein gesperrter Abschnitt kann nicht zusammengeführt werden.',
  'board.allScenes': 'Alle Abschnitte',
  'board.gridView.filter': 'Nur die Abschnitte dieses Handlungsstrangs anzeigen',
  'board.gridView.showAll': 'Alle Abschnitte anzeigen',
  'board.gridView.idle': 'Dieser Abschnitt bringt keinen Handlungsstrang voran',
  'board.gridView.taken': 'Dieser Abschnitt hat schon einen Beat in diesem Handlungsstrang.',
  'board.gridView.hint':
    'Klicke auf eine Zelle, um einen Beat zu schreiben. Zieh einen Beat oder drück Alt mit den Pfeiltasten, um ihn in einen anderen Abschnitt zu verschieben. Leere einen Beat, um ihn zu entfernen.',
  'board.timelineView.pathHint':
    'Eine Linie durch die Abschnitte in der Reihenfolge des Buchs. Wo sie zurückläuft, springt das Buch in der Zeit zurück.',
  'board.timelineView.empty':
    'Gib jedem Abschnitt eine Erzählzeit, etwa 1912-04-14, 1912-04-14 22:00 oder Tag 3, dann zeichnet die Zeitleiste das Buch so, wie es geschieht, nicht so, wie es gelesen wird.',
  'board.timelineView.fillHint':
    'Shiro liest jeden Abschnitt ohne Erzählzeit mit KI und trägt eine ein, wo der Text sagt, wann er spielt. Auch Perspektive, Figuren und Ort füllt Shiro aus, wo sie leer sind.',
  'board.timelineView.sample.alt':
    'Eine Beispiel-Zeitleiste: zwei Bahnen, Ana und Tom, über vier Tage. Abschnitt 4 ist eine Rückblende, die Jahre früher spielt; Abschnitt 6 hat noch keine Erzählzeit und wartet nach Abschnitt 5.',
  'board.timelineView.sample.points.placed':
    'Ein Abschnitt ohne Erzählzeit wartet gestrichelt nach dem Abschnitt, der im Buch vor ihm steht.',
  'board.timelineView.setFirst': 'Erzählzeit des ersten Abschnitts festlegen',
  'board.timelineView.noneShown': 'Keiner der gefilterten Abschnitte hat eine Erzählzeit.',
  'board.timelineView.placed':
    '{title}, noch ohne Erzählzeit, nach dem Abschnitt, der im Buch davor steht',
  'board.timelineView.placedOther':
    '{title}, {time}, anders datiert als die meisten Abschnitte, nach dem Abschnitt, der im Buch davor steht',
  'board.timelineView.hint':
    'Zieh einen Abschnitt zu einem anderen Moment oder drück Alt mit den Pfeiltasten, um seine Erzählzeit zu ändern. Enter öffnet ihn.',
  'board.timelineView.placedHint':
    'Ein gestrichelter Abschnitt hat noch keine Erzählzeit: Er wartet nach dem Abschnitt, der im Buch davor steht.',
  'board.table.label': 'Abschnitte des Buchs',
  'board.table.help':
    'Die Pfeiltasten wechseln zwischen Zellen. Enter oder Tippen bearbeitet eine Zelle, Escape verlässt sie. Die Leertaste zeigt den Abschnitt im Bereich; auf seiner Nummer nimmt die Leertaste den Abschnitt zum Verschieben auf. Alt und die Pfeiltasten verschieben einen Abschnitt. Umschalt und die Pfeiltasten wählen mehrere Abschnitte aus, deren Zellen sich dann gemeinsam ändern.',
  'board.table.many': 'Ändert {n} Abschnitte',
  'board.table.sortedNote': 'Abschnitte werden in der Reihenfolge des Buchs verschoben.',
  'board.table.sortedNoMove': 'Zurück zur Reihenfolge des Buchs, um Abschnitte zu verschieben.',
  'board.table.scenes': '{n} Abschnitt | {n} Abschnitte',
  'board.table.total': '{n} Abschnitt | {n} Abschnitte',
  'board.table.newPlaceholder': 'Titel des neuen Abschnitts, oder Enter zum Nummerieren',
  'board.table.composerHint':
    'Tippe den Titel des Abschnitts, oder lass ihn leer, damit Shiro ihn nummeriert. Enter fügt ihn hinzu und beginnt einen weiteren, Tab fügt ihn hinzu und springt zur Beschreibung, Umschalt und Enter fügen ihn hinzu und zeigen seine Details, Escape bricht ab.',
  'board.table.setMany': '{column} bei {n} Abschnitten gesetzt',
  'scene.details': 'Abschnittsdetails',
  'scene.formatSoonPoetry':
    'Lyrik hat noch keinen eigenen Editor. Bis dahin wird dieser Abschnitt als Prosa geschrieben.',
  'scene.castShort': 'Im Abschnitt',
  'scene.synopsisPlaceholder': 'Was passiert in diesem Abschnitt?',
  'scene.help.status':
    'Wo der Abschnitt in deiner Arbeit steht, von der ersten Idee bis zur Endfassung. Die Schritte wählst du in den Eigenschaften.',
  'scene.help.label':
    'Eine eigene Farbe, um Abschnitte auf einen Blick zu unterscheiden: ein Nebenstrang, ein Faden, ein Tag.',
  'scene.help.keywords':
    'Freie Tags, um Abschnitte später zu finden und zu filtern. Füge so viele hinzu, wie du willst.',
  'scene.help.inBook':
    'Ob der Abschnitt zum Buch gehört. Ausgeschaltet bleibt er im Projekt, wird aber beim Exportieren oder Veröffentlichen ausgelassen.',
  'scene.help.pov': 'Die Figur, durch deren Augen wir den Abschnitt sehen.',
  'scene.help.cast': 'Die Figuren, die im Abschnitt anwesend sind.',
  'scene.help.mentioned': 'Figuren, über die im Abschnitt gesprochen wird, die aber nicht da sind.',
  'scene.help.location': 'Wo der Abschnitt spielt.',
  'scene.help.storyTime':
    'Wann der Abschnitt in der Zeit der Geschichte spielt: „Tag 3, nachts“, „12. Mai 1944“. Die Zeitleiste ordnet die Abschnitte danach.',
  'scene.help.frame':
    'Ob der Abschnitt in der Gegenwart der Geschichte spielt oder eine Rückblende, ein Traum, eine Geschichte in der Geschichte ist…',
  'scene.help.sees':
    'Was Shiro von diesem Abschnitt lesen darf: bei jeder Nachricht, nur wenn nötig oder nie.',
  'scene.help.words': 'Wie viele Wörter der Abschnitt jetzt hat.',
  'scene.help.target': 'Wie viele Wörter du für diesen Abschnitt anpeilst.',
  'scene.help.beat': 'Der Beat der Buchstruktur, der in diesem Abschnitt beginnt.',
  'scene.help.format':
    'Wie der Abschnitt geschrieben ist: Prosa, Drehbuch, Theaterstück oder Lyrik.',
  'scene.sync.why':
    'Shiro liest den Abschnitt und aktualisiert das, während du schreibst. Bearbeitest du es, gehört es dir.',
  'scene.sync.reading': 'Shiro liest diesen Abschnitt…',
  'scene.sync.stopHere': 'Nur in diesem Abschnitt',
  'scene.sync.stopHereHint': 'Andere Abschnitte bleiben synchron.',
  'scene.sync.stopEverywhere': 'In jedem Abschnitt',
  'read.readScene': 'Abschnitt vorlesen',
  'read.scene': 'Abschnitt',
  'read.inChapter': '{chapter} · Abschnitt {n} von {total}',
  'read.inBook': 'Das Buch · Abschnitt {n} von {total}',
  'write.menuGroups.scene': 'Abschnitt',
  'write.untitled': 'Abschnitt ohne Titel',
  'write.titleLabel': 'Abschnittstitel',
  'write.newScene': 'Neuer Abschnitt',
  'write.outlineNew.scene': 'Abschnitt',
  'write.new.main.scene': 'Neuer Abschnitt',
  'write.new.aliases.scene': 'neuer Abschnitt, neue Szene, new section, new scene',
  'write.upload.marker': 'Zeile für Abschnittswechsel',
  'write.upload.asScenes': 'Es kommt als Abschnitte in ein Kapitel, in dem du schreiben darfst.',
  'write.firstScene': 'Abschnitt 1',
  'write.changedOutside': 'Dieser Abschnitt wurde außerhalb von Shiro geändert und neu geladen.',
  'write.pickScene': 'Zum Abschnitt gehen',
  'write.snapshotsTaken': 'Schnappschüsse von {n} Abschnitten angelegt.',
  'write.snapshotMany': 'Schnappschuss von {n} Abschnitten',
  'write.step.nav': 'Abschnitte davor und danach',
  'write.step.prevLabel': 'Vorheriger Abschnitt: {title}',
  'write.step.nextLabel': 'Nächster Abschnitt: {title}',
  'write.step.position': 'Abschnitt {at} von {of}',
  'write.lastScene': 'Das ist der letzte Abschnitt des Buchs.',
  'write.firstSceneReached': 'Das ist der erste Abschnitt des Buchs.',
  'write.loadFailed':
    'Shiro konnte diesen Abschnitt nicht vollständig öffnen ({got} von {expected} Wörtern), daher ist er schreibgeschützt und die Datei bleibt, wie sie war.',
  'write.conflict.title':
    'Dieser Abschnitt wurde außerhalb von Shiro geändert, während du geschrieben hast. Das Speichern ist pausiert.',
  'write.coMerged': 'Anderswo vorgenommene Änderungen wurden in diesen Abschnitt übernommen.',
  'write.longScene.title':
    'Dieser Abschnitt enthält {words} Wörter, ein ganzes Buch: Bei dieser Länge wird das Tippen langsamer. In einen Abschnitt pro Kapitel teilen? Nichts geht verloren, und ein Schnappschuss bewahrt ihn als Ganzes.',
  'write.longScene.noChapters':
    'Dieser Abschnitt enthält {words} Wörter, ein ganzes Buch: Bei dieser Länge wird das Tippen langsamer. Beginne jedes Kapitel mit einer Überschrift (# Kapitel eins), dann kann Shiro ihn in einen Abschnitt pro Kapitel teilen.',
  'write.longScene.split': 'In {n} Abschnitte teilen',
  'write.longScene.done':
    'In {n} Abschnitte geteilt, einen pro Kapitel. Der ganze Abschnitt liegt in seinen Schnappschüssen.',
  'write.longScene.failed': 'Der Abschnitt konnte nicht geteilt werden. Nichts wurde geändert.',
  'write.saveStatus.hint.paused':
    'Dieser Abschnitt wurde anderswo geändert. Wähle über dem Text, welche Version du behältst.',
  'write.menu': 'Abschnittsoptionen',
  'write.noSnapshots': 'Noch keine Schnappschüsse dieses Abschnitts.',
  'write.merged': '{title} in diesen Abschnitt übernommen. Seine Datei liegt im Papierkorb.',
  'write.noNextScene': 'In seinem Kapitel folgt kein Abschnitt auf diesen.',
  'write.restructureLocked':
    'Dieser Abschnitt ist gesperrt. Entsperre ihn, um ihn zu teilen oder zusammenzuführen.',
  'write.cloudHistoryHint':
    'Schnappschüsse dieses Abschnitts, die Shiro Cloud 90 Tage lang aufbewahrt hat.',
  'world.threadsPage.lede':
    'Die Rätsel, Versprechen und Beziehungen, denen Leser von Buch zu Buch folgen, mit dem Abschnitt, der jeden Faden aufnimmt, und dem, der ihn auflöst. Sie gehören der Reihe, also sieht jedes Buch sie.',
  'world.scan.lede':
    'Neue Einträge und Fakten, die Shiro in deinen Abschnitten gefunden hat, jeweils mit dem Satz, aus dem sie stammen. In der Welt ändert sich nichts, bis du sie annimmst.',
  'world.scan.ledeAuto':
    'Im Automodus fügt Shiro neue Einträge und Fakten aus deinen Abschnitten hinzu, sobald es sie findet. Sie stehen hier, damit du sie prüfen kannst.',
  'world.scan.scanning': 'Geänderte Abschnitte werden gelesen',
  'world.scan.failed': 'Shiro konnte die Abschnitte nicht lesen. Versuch es noch einmal.',
  'world.rule.hint':
    'Shiro liest die Abschnitte, die diesen Eintrag oder einen seiner Aliasnamen nennen, und meldet die Stellen, die gegen die Regel verstoßen, wenn du in Welt › Prüfungen danach fragst.',
  'world.trackers.editHint':
    'Der Front Matter nennt Fakten, Prüfungen und Ansichten; der Text darunter ist der Prompt, mit dem Shiro jeden Abschnitt liest. Ein Tracker ohne Prompt enthält, was du von Hand einträgst.',
  'world.trackers.try': 'An diesem Abschnitt ausprobieren',
  'world.trackers.scene': 'Abschnitt',
  'world.trackers.nothing': 'In diesem Abschnitt findet er nichts.',
  'world.continuity.rulesReading': 'Die Abschnitte, die sie nennen, werden gelesen…',
  'world.map.asOf': 'Stand Abschnitt {n}: {title}',
  'world.map.asOfScene': 'Stand: Abschnitt {n}',
  'world.map.scenes': '{n} Abschnitt | {n} Abschnitte',
  'world.map.together': '{n} gemeinsamer Abschnitt | {n} gemeinsame Abschnitte',
  'world.map.focus.showScenes': 'Abschnitte zeigen',
  'world.map.focus.hideScenes': 'Abschnitte ausblenden',
  'world.map.time.valueScene': '{where}, Abschnitt {s} von {n}',
  'world.map.time.follow': 'Dem Abschnitt folgen, an dem ich schreibe',
  'world.map.time.marks':
    'Punkte markieren Abschnitte, in denen eine Beziehung beginnt, sich ändert oder endet',
  'world.map.changed.open': 'Abschnitt öffnen',
  'world.map.suggest.text':
    '{a} und {b} teilen {n} Abschnitte, sind auf der Karte aber nicht verbunden.',
  'world.map.suggest.label': '{n} gemeinsame Abschnitte',
  'world.map.start.intro':
    'Shiro hat diese Namen in deinen Abschnitten gefunden. Hak die wichtigen an, und sie kommen auf die Karte.',
  'world.calendarMonths.iso':
    'Die Abschnitte des Buchs sind mit ISO-Daten versehen: Hier stehen sie im gregorianischen Kalender. Ein eigener Kalender der Welt hat seine Monate auf seiner eigenen Seite, sobald das Buch seine Erzählzeiten darin liest.',
  'world.calendarMonths.monthScenes':
    '{month}, keine Abschnitte | {month}, ein Abschnitt | {month}, {n} Abschnitte',
  'world.calendarMonths.days':
    'Ein Abschnitt ist in Erzähltagen datiert und hat keinen Tag im Kalender. | {n} Abschnitte sind in Erzähltagen datiert und haben keinen Tag im Kalender.',
  'world.panel.scenes': 'Abschnitte',
  'world.panel.scenesHere':
    'In {n} Abschnitt dieses Buchs genannt. | In {n} Abschnitten dieses Buchs genannt.',
  'world.panel.nothingFound':
    'Für diesen Eintrag liegt nichts an. „Welt abgleichen“ liest geänderte Abschnitte.',
  'world.panel.noChanges':
    'Für diesen Eintrag ändert sich im Lauf des Buchs nichts. Auf der Seite fügt ⋯ › Änderungen ab einem Abschnitt… bei einem Feld einen Schritt hinzu.',
  'world.panel.strip.pov':
    'Erzählperspektive in {n} Abschnitt. | Erzählperspektive in {n} Abschnitten.',
  'world.panel.strip.setHere': 'Spielt hier in {n} Abschnitt. | Spielt hier in {n} Abschnitten.',
  'world.panel.strip.named': 'in {n} Abschnitt genannt | in {n} Abschnitten genannt',
  'world.panel.strip.cardScenes': '{hits} von {total} Abschnitt | {hits} von {total} Abschnitten',
  'world.panel.lines.comments': '{n} offen in seinen Abschnitten | {n} offen in seinen Abschnitten',
  'world.panel.tips.scenes': 'Die Abschnitte, die diesen Eintrag nennen.',
  'world.panel.tips.changes':
    'Was sich für diesen Eintrag im Lauf des Buchs ändert, und ab welchem Abschnitt.',
  'world.panel.tips.shiro':
    'Fakten, die Shiro in deinen Abschnitten gefunden hat und die darauf warten, dass du sie annimmst.',
  'world.panel.tips.comments': 'Kommentare in den Abschnitten, die diesen Eintrag nennen.',
  'world.scenesN': '{n} Abschnitt | {n} Abschnitte',
  'world.asOf.scene': 'Abschnitt {n}: {title}',
  'world.changes.fromScene': 'Änderungen ab einem Abschnitt…',
  'world.changes.scene': 'Ab dem Abschnitt',
  'world.maps.noJourney': 'Kein Abschnitt bis hierher hat einen Ort für diese Figur.',
  'world.rename.body':
    '{name} wird in diesem Buch {n}-mal genannt. Auch im Text in {to} ändern? Von jedem geänderten Abschnitt wird vorher ein Schnappschuss angelegt. | {name} wird in diesem Buch {n}-mal genannt. Auch im Text in {to} ändern? Von jedem geänderten Abschnitt wird vorher ein Schnappschuss angelegt.',
  'authorship.panel.here': 'Dieser Abschnitt',
  'authorship.dock.scene': 'Dieser Abschnitt',
  'authorship.replay.lede':
    'Das Schreiben dieses Abschnitts, wiedergegeben aus der Aufzeichnung der Urheberschaft.',
  'authorship.replay.empty':
    'Für diesen Abschnitt ist noch nichts erfasst. Sein Schreiben erscheint hier, während du daran arbeitest.',
  'authorship.publish.scenes': 'Abschnitte',
  'authorship.publish.noScenes': 'Noch keine Abschnitte.',
  'authorship.publish.reportLede':
    'Eine Aufzeichnung, wie dieses Buch geschrieben wurde, für Leser, einen Verlag oder ein Programm für menschliche Urheberschaft: der Anteil jeder Herkunft, die Schreibsitzungen und ein Fingerabdruck des Texts jedes Abschnitts. Shiro signiert ihn auf diesem Gerät.',
  'authorship.publish.matches': '{n} von {of} Abschnitten haben in diesem Buch denselben Text.',
  'authorship.publish.clearHint':
    'Löscht die Aufzeichnung der Urheberschaft für jeden Abschnitt dieses Projekts. Der Text bleibt, wie er ist.',
  'authorship.publish.clearConfirm':
    'Herkunft und Schreibverlauf jedes Abschnitts werden gelöscht. Sein Text bleibt erhalten und gilt ab jetzt als nicht erfasst.',
  'authorship.publish.scene': 'Abschnitt',
  'authorship.publish.verifyHow':
    'Die JSON-Version dieses Berichts trägt eine Signatur. Öffne sie in Shiro (Veröffentlichen, Aufzeichnung der Urheberschaft) oder führe shiro verify darauf aus, um zu prüfen, dass sie nicht verändert wurde. Der Fingerabdruck jedes Abschnitts ist der SHA-256 seines reinen Texts.',
  'publish.storyTime.hint':
    'Der Kalender, in dem Erzählzeiten gelesen werden. Ohne Kalender bekommen Abschnitte ISO-Daten (1912-04-14) oder Erzähltage (Tag 3). Gilt für alle Mitautoren.',
  'publish.export.sceneBreak': 'Abschnittswechsel',
  'publish.export.copies.hints.zip':
    'Ein ZIP des Markdown-Ordners mit allem, was Shiro aufbewahrt: Kapitel und Abschnitte, Notizen, {notebook}, das Board, Verlauf, Kommentare und Einstellungen. Importieren holt es vollständig zurück, hier oder auf einem anderen Computer, und jeder Editor kann es öffnen.',
  'publish.export.copies.hints.outline':
    'Kapitel und Abschnitte mit Wörtern, Status, Label und Beschreibung.',
  'publish.export.design.sceneBreak': 'Zwischen Abschnitten',
  'publish.export.design.element.break': 'Abschnittswechsel',
  'publish.translate.estimate':
    '{words} Wörter zu übersetzen in {scenes} Abschnitten, mit {model}. Etwa {cost}.',
  'publish.translate.estimateFree':
    '{words} Wörter zu übersetzen in {scenes} Abschnitten, mit {model}. Kostenlos auf diesem Computer.',
  'publish.translate.working': 'Wird übersetzt, {done} von {total} Abschnitten.',
  'publish.translate.hint':
    'Absätze, die Shiro schreibt, zählen als KI-generierter Text dieser Sprache, auch wenn du sie umschreibst; der Bericht zur KI-Nutzung des Originals lässt Übersetzungen außen vor. Abschnitte, die vor Shiro verborgen sind, werden nie gesendet.',
  'publish.translate.view.updateAll': '{n} in diesem Abschnitt aktualisieren',
  'publish.translate.view.translateScene': 'Diesen Abschnitt übersetzen',
  'publish.translate.view.prev': 'Vorheriger Abschnitt',
  'publish.translate.view.next': 'Nächster Abschnitt',
  'publish.translate.view.hidden':
    'Dieser Abschnitt ist vor Shiro verborgen: Schreib seine Übersetzung selbst.',
  'publish.translate.view.empty': 'Dieser Abschnitt hat noch keinen Text.',
  'publish.aiReport.scenes': 'Nach Abschnitt',
  'publish.aiReport.scene': 'Abschnitt',
  'publish.ai.lede':
    'Shiro liest jeden Abschnitt, sobald er zur Ruhe kommt, und füllt aus, was du nicht ausgefüllt hast: Beschreibung, Erzählperspektive, Figuren, Ort und Zeit. Jeder Wert behält die Wörter, aus denen er stammt. Diese Einstellungen gehören zu diesem Projekt und werden mit ihm synchronisiert. Deine Modelle findest du unter Shiro AI › Modelle.',
  'publish.trash.kinds.scene': 'Abschnitt',
  'publish.review.noChapters': 'Dieses Buch hat noch keine Kapitel mit Abschnitten.',
  'import.split': 'In Abschnitte teilen an',
  'import.splits.marker': 'Abschnittstrennern (* * * oder #)',
  'starts.outline.done':
    'Ich habe eine Gliederung aufs Board gelegt: {chapters} Kapitel und {scenes} Abschnitte, als gestrichelte Karten. Nichts kommt ins Buch, bevor du es behältst. Sag mir, was ich ändern soll.',
  'ideas.chapter.label': 'Namen für dieses Kapitel, aus seinen Abschnitten',
  'plugins.board.divider':
    '{title}, {detail}. Zieh es auf einen Abschnitt oder drück Alt mit einer Pfeiltaste, um zu verschieben, wo es beginnt.',
  'plugins.board.changed':
    '{plugin} hat {n} Abschnitt geändert. | {plugin} hat {n} Abschnitte geändert.',
  'templates.skipped':
    'Im neuen Abschnitt weggelassen, da dieses Buch kein Feld und keinen Handlungsstrang dieses Namens hat: {names}.',
  'templates.project.groups.outline.hint':
    'Was der Binder enthält und wie Abschnitte geordnet werden: Titel, Handlungsstränge, Felder, Labels und Schlagwörter.',
  'templates.project.keep.binder':
    'Binder: Titel von Teilen, Kapiteln und Abschnitten, die eigene Vorlage jedes Kapitels und die Notizen nach Titel',
  'templates.project.keep.synopses':
    'Abschnittszusammenfassungen und Beats, als Leitfragen für das nächste Buch',
  'templates.project.keep.details':
    'Das Layout der Abschnittsdetails: seine Kategorien und was jede zeigt',
  'templates.project.keep.templatesNone':
    'Die Standards dieses Buchs für neue Abschnitte, Einträge und Notizen',
  'templates.project.never':
    'Text, Inhalt von Notizen, Kommentare, Inhalt von Einträgen und Abschnittswerte werden nie übernommen.',
  'templates.newScene': 'Neuer Abschnitt aus Vorlage',
  'templates.folderDefault.menu': 'Neue Abschnitte hier verwenden…',
  'templates.folderDefault.current': 'Neue Abschnitte hier verwenden {name}',
  'templates.folderDefault.currentBook': 'Neue Abschnitte hier verwenden den Standard des Buchs',
  'templates.save.title.scene': 'Diesen Abschnitt als Vorlage speichern',
  'templates.save.hint.chapter':
    'Die Titel seiner Abschnitte bleiben erhalten, mit dem, was du von ihren Erzählperspektiven und Details ankreuzt. Ihr Text nie.',
  'templates.save.keep.synopsis': 'Beschreibung, als Leitfrage für die des nächsten Abschnitts',
  'templates.addFromTemplate.keeps': 'Deine Kapitel, Abschnitte und Texte bleiben, wie sie sind.',
  'templates.addFromTemplate.makes':
    'Dieses Buch ist noch leer: Die Vorlage legt es an, samt Kapiteln und Abschnitten.',
  'templates.addFromTemplate.defaultsHint':
    'Was Neuer Abschnitt, Neuer Eintrag und Neue Notiz in diesem Buch verwenden. Entferne ein Häkchen, um es zu lassen, wie es ist.',
  'templates.addFromTemplate.defaultTargets.scene': 'Neue Abschnitte',
  'templates.settings.intro':
    'Die Kapitel-, Abschnitts-, Eintrags- und Notizvorlagen, die dieses Buch in seinem Ordner Vorlagen aufbewahrt. Sie stehen in Neues Kapitel, Neuer Abschnitt, Neuer Eintrag und Neue Notiz an erster Stelle, der Standard ganz oben.',
  'templates.settings.kinds.scene': 'Abschnittsvorlagen',
  'templates.settings.kindOne.scene': 'Abschnitt',
  'templates.settings.defaultFor.scene': 'Standard für neue Abschnitte',
  'templates.settings.rowHint':
    'Die Abschnitts-, Eintrags- und Notizvorlagen dieses Buchs und die, die Neuer Abschnitt, Neuer Eintrag und Neue Notiz verwenden.',
  'templates.editing.hint':
    'Eine Vorlage enthält keinen Text: Die Leitfragen eines Abschnitts kommen aus seiner Abschnittsvorlage, unter Einstellungen › Buch › Vorlagen.',
  'templates.share.kinds.scene': 'Eine Abschnittsvorlage',
  'templates.chapter.scenes': 'Kein Abschnitt. | Ein Abschnitt. | {n} Abschnitte.',
  'templates.questions.title.scene': 'Neuer Abschnitt aus {name}',
  'templates.questions.scenes': 'Abschnitte',
  'templates.questions.confirm.scene': 'Abschnitt erstellen',
  'labelMenu.empty':
    'Ein Label gibt dem Abschnitt seine Farbe auf dem Board. Gib einen Namen ein, um eins zu erstellen.',
  'labelMenu.used':
    'Von {count} Abschnitt verwendet. Er hat dann kein Label. | Von {count} Abschnitten verwendet. Sie haben dann kein Label.',
  'values.labelsHint':
    'Farbcodierte Kategorien für Abschnitte. Wenn du ein Label umbenennst oder löschst, ändert sich jeder Abschnitt, der es verwendet.',
  'values.statusesHint':
    'Wo jeder Abschnitt in deinem Arbeitsablauf steht, der Reihe nach. Neue Abschnitte beginnen mit dem ersten Status.',
  'values.keywordsHint':
    'Schlagwörter, von denen ein Abschnitt mehrere haben kann, etwa ein Thema, ein Motiv oder ein Faden. Wenn du eins umbenennst oder löschst, ändert sich jeder Abschnitt, der es hat.',
  'values.updated':
    'Gespeichert. {n} Abschnitt aktualisiert. | Gespeichert. {n} Abschnitte aktualisiert.',
  'values.deleteText.label':
    '{n} Abschnitt verwendet das Label „{name}“. Wähle ein Label für ihn. | {n} Abschnitte verwenden das Label „{name}“. Wähle ein Label für sie.',
  'values.deleteText.status':
    '{n} Abschnitt hat den Status „{name}“. Wähle einen Status für ihn. | {n} Abschnitte haben den Status „{name}“. Wähle einen Status für sie.',
  'values.deleteText.keyword':
    '{n} Abschnitt hat das Schlagwort „{name}“. Wähle stattdessen ein anderes Schlagwort oder keins. | {n} Abschnitte haben das Schlagwort „{name}“. Wähle stattdessen ein anderes Schlagwort oder keins.',
  'drag.kind.scene': 'Abschnitt',
  'drag.kind.chapter': 'Kapitel · {n} Abschnitt | Kapitel · {n} Abschnitte',
  'drag.lastScene': 'Als {name} nach {notebook} kopiert. Das Buch behält seinen letzten Abschnitt.',
  'notebook.about.people':
    'Figuren oder reale Menschen und Gruppen. Erzählperspektive, Im Abschnitt und Erwähnt in Abschnitten. Die Beziehungskarte.',
  'notebook.about.places': 'Orte und der Ort jedes Abschnitts.',
  'notebook.about.timeline':
    'Ereignisse und Kalender, Erzählzeit und Rahmen in Abschnitten. Prüfungen und Tracker.',
  'notebook.offScenes':
    '{n} Abschnitt hat Werte für ihre Details. | {n} Abschnitte haben Werte für ihre Details.',
  'notebook.offClean': 'Ausschalten und Abschnittswerte löschen',
  'properties.tabs.scene': 'Abschnitte',
  'fields.defaultOn': 'Für neue Abschnitte an',
  'fields.defaultHint':
    'Womit neue Abschnitte beginnen. Bestehende Abschnitte behalten ihren Wert.',
  'fields.inDetails': 'In den Abschnittsdetails zeigen',
  'fields.hint':
    'Jedes Feld, das ein Abschnitt haben kann, gruppiert wie in den Abschnittsdetails. Ziehe ein Feld, um es zu verschieben. Die Listenansicht zeigt jedes Feld als Spalte.',
  'fields.synced': 'Wird von Shiro in jedem Abschnitt aktuell gehalten. Klicke, um das zu beenden.',
  'fields.unsynced':
    'Wird nicht aktuell gehalten. Klicke, damit Shiro es in jedem Abschnitt aktuell hält.',
  'fields.hide': 'In den Abschnittsdetails ausblenden',
  'fields.list': 'Abschnittsdetails',
  'fields.deleteText':
    '{n} Abschnitt hat einen Wert für {name}. Wenn du das Feld löschst, wird er aus diesem Abschnitt entfernt. | {n} Abschnitte haben einen Wert für {name}. Wenn du das Feld löschst, wird er aus diesen Abschnitten entfernt.',
  'fields.deleteChoice':
    '{n} Abschnitt hat {name} als {field}. Er hat dann keinen Wert. | {n} Abschnitte haben {name} als {field}. Sie haben dann keinen Wert.',
  'fields.filterLabel': 'Nach Abschnittsfeldern filtern',
  'fields.filledBy': 'Von Shiro ausgefüllt, sobald ein Abschnitt steht',
  'fields.question': 'Was soll Shiro für {name} in jedem Abschnitt beantworten?',
  'fields.filledOn': 'Shiro füllt {name} aus, sobald ein Abschnitt steht',
  'settings.notifications.peopleHints.takes':
    'Eine Alternative eines Abschnitts von einem Agenten, unter „In deinem Buch“.',
  'settings.editor.viewHint':
    'Das ganze Buch als ein Text oder ein Abschnitt nach dem anderen. Ein Buch kann unter Veröffentlichen, bei Schreiben, eine eigene Wahl treffen.',
  'settings.editor.viewValues.scene': 'Ein Abschnitt',
  'settings.editor.focusAnywhereHint':
    'Schreibmaschinenmodus und Abblenden auch im Abschnitt und in der fortlaufenden Ansicht.',
  'settings.editor.continueHint': 'Am Ende eines Abschnitts Weiterschreiben anbieten',
  'settings.editor.liveCountHint':
    'Wörter im Abschnitt, der Auswahl, dem Kapitel und dem Buch, und der Zielwert des Abschnitts.',
  'settings.actions.builtin.draft-notes.hint':
    'Bereitet jeden Abschnitt eines ersten Entwurfs vor und hält das Buch bisher fest',
  'settings.actions.builtin.suggested-scenes.title': 'Vorgeschlagene Abschnitte',
  'settings.actions.builtin.suggested-scenes.hint': 'Abschnitte, die der Gliederung fehlen könnten',
  'settings.actions.builtin.reading.title': 'Abschnittslektüre',
  'settings.actions.builtin.reading.hint':
    'Füllt Abschnittsdetails aus, sobald ein Abschnitt steht',
  'settings.actions.drawer.wholeScene': 'Ein ganzer Abschnitt läuft über {model}.',
  'settings.actions.runOn.settle': 'Sobald ein Abschnitt steht',
  'settings.actions.readsValues.scene': 'Der Abschnitt',
  'settings.actions.resultValues.data': 'Abschnittsdaten',
  'settings.actions.toValues.fields': 'Abschnittsfelder',
  'settings.shortcuts.keepGhostAlternative':
    'Text von Shiro als Alternative des Abschnitts behalten',
  'settings.shortcuts.find': 'Im Abschnitt suchen',
  'settings.shortcuts.findReplace': 'Im Abschnitt suchen und ersetzen',
  'settings.shortcuts.nextScene': 'Nächster Abschnitt',
  'settings.shortcuts.previousScene': 'Vorheriger Abschnitt',
  'settings.shortcuts.print': 'Abschnitt drucken',
  'settings.shortcuts.tabFind': 'Zu einem Abschnitt, einer Notiz oder einem Eintrag',
  'settings.skills.learn.intro':
    'Shiro liest Abschnitte, die du geschrieben hast, und entwirft einen Stimm-Skill: Wortwahl, Rhythmus, Erzählperspektive und Zeitform, Dialoge und die Wörter, die du nie verwendest. Schreiben und Umschreiben folgen ihm, und Stimmabweichung prüft Abschnitte daran. Du kannst ihn vor dem Speichern bearbeiten.',
  'settings.skills.learn.bookHint':
    'Wird in jedem Abschnitt verwendet, der keine eigene Stimme hat.',
  'settings.skills.learn.povHint':
    'Wird nur in Abschnitten aus der Perspektive von {name} verwendet, statt der Stimme des Buchs.',
  'settings.skills.learn.noScenes':
    'Noch keine Abschnitte mit Text. Füge unten Text ein oder lade welchen hoch.',
  'settings.skills.learn.cap': 'Shiro liest bis zu {n} Wörter, einen Teil jedes Abschnitts.',
  'settings.skills.learn.learning': 'Deine Abschnitte werden gelesen',
  'settings.skills.learn.empty':
    'Nichts mehr übrig, woraus gelernt werden kann. Wähle Abschnitte, die du selbst geschrieben hast, oder füge Text hinzu.',
  'settings.skills.editor.povHint':
    'Perspektivfiguren, durch Kommas getrennt. Ihre Abschnitte verwenden diese Stimme statt der des Buchs.',
  'settings.skills.editor.measured':
    'Gemessen an {n} deiner Wörter. Stimmabweichung bewertet Abschnitte anhand dieser Werte.',
  'settings.plugins.templateKinds.template-scenes': 'Abschnitte',
  'settings.ai.tasks.analysis': 'Abschnittsdetails im Hintergrund ausfüllen',
  'settings.ai.tasks.analysisHint':
    'Liest jeden Abschnitt, wenn du aufhörst zu schreiben, und füllt leere Felder: Beschreibung, Erzählperspektive, Ort, Zeit.',
  'settings.ai.tasks.meaningHint':
    'Liest jeden Abschnitt einmal, danach nur, was sich ändert, damit ⌘K und Shiro Passagen nach Bedeutung finden.',
  'analysis.on.settle': 'Sobald ein Abschnitt steht',
  'analysis.reread.ask':
    'Deine Analyse {name} hat sich geändert. Den Abschnitt erneut lesen? Etwa {words} Wörter. | Deine Analyse {name} hat sich geändert. Die {n} Abschnitte erneut lesen? Etwa {words} Wörter.',
  'analysis.clear.done': 'Gelöscht. Abschnitte werden erneut gelesen, sobald sie sich ändern.',
  'analysis.sign.many': '{n} Abschnitte werden gelesen',
  'analysis.sign.offline':
    'Ein Abschnitt wartet, bis du online bist | {n} Abschnitte warten, bis du online bist',
  'analysis.sign.why': 'Damit der Detailbereich des Abschnitts zum Text passt.',
  'analysis.sign.stopped':
    'Lesen gestoppt. Abschnitte werden erneut gelesen, wenn sie sich ändern.',
  'inline.length.scene': 'Rest des Abschnitts',
  'inline.length.scenes': 'Nächste Abschnitte',
  'inline.noBeats': 'Dieser Abschnitt hat noch keine Beats.',
  'inline.alternativeHint': 'Als Alternative des Abschnitts behalten; das Buch bleibt, wie es ist',
  'inline.scopes.scene': 'Dieser Abschnitt',
  'inline.followBeats': 'Den Beats des Abschnitts folgen',
  'inline.notice.proposed':
    'Shiro liest es anders. Seine Lesart wartet in den Details des Abschnitts. | Shiro liest {n} Felder anders. Seine Lesarten warten in den Details des Abschnitts.',
  'inline.next.title': 'Die nächsten Abschnitte schreiben',
  'inline.next.hint':
    'Shiro entwirft die leeren Abschnitte, die eine Beschreibung oder Beats haben; die nächsten {n} sind angehakt, und du kannst weitere anhaken. Jeder Entwurf wartet in seinem Abschnitt, bis du ihn übernimmst.',
  'inline.next.none':
    'Nach diesem Abschnitt kommt kein leerer Abschnitt mit Beschreibung oder Beats.',
  'inline.next.start': '1 Abschnitt schreiben | {n} Abschnitte schreiben',
  'inline.next.state.running': '{total} Abschnitte werden geschrieben · {n} von {total}',
  'inline.next.state.done':
    '{done} von {total} Entwürfen geschrieben. Öffne einen Abschnitt, um seinen Entwurf zu lesen.',
  'inline.next.state.doneFailed':
    '{done} von {total} Entwürfen geschrieben; 1 Abschnitt konnte nicht geschrieben werden. Öffne einen Abschnitt, um seinen Entwurf zu lesen. | {done} von {total} Entwürfen geschrieben; {n} Abschnitte konnten nicht geschrieben werden. Öffne einen Abschnitt, um seinen Entwurf zu lesen.',
  'scenePlan.step.hint':
    'Ein Schritt von {name}. Ein Schritt gehört zu einem Abschnitt: Hier gewählt, verlässt er jeden anderen.',
  'scenePlan.step.at': 'Dieser Abschnitt: bei {pc} %',
  'scenePlan.step.add': 'Diesen Abschnitt zu einem Schritt von {name} machen',
  'scenePlan.step.off': 'Von diesem Abschnitt entfernen',
  'scenePlan.aimPrompt': 'Was muss dieser Abschnitt leisten?',
  'scenePlan.newTip': 'Ein Tipp für diesen Abschnitt',
  'beatsCard.hint': 'Ein Kernpunkt pro Zeile. Shiro hakt jeden ab, sobald der Abschnitt ihn trägt.',
  'beatsCard.structure': 'Abschnittsstruktur',
  'notes.pin': 'Neben dem Abschnitt anheften',
  'notes.linkScene': 'Mit diesem Abschnitt verknüpfen',
  'notes.unlinkScene': 'Von diesem Abschnitt lösen',
  'notes.linkSearch': 'Abschnitt oder Eintrag suchen',
  'notes.linkedScene': 'Dieser Abschnitt',
  'notes.quickAdd': 'Notiz zu diesem Abschnitt hinzufügen',
  'notes.added': '{title} wurde zu diesem Abschnitt hinzugefügt.',
  'links.scene': 'Abschnitt',
  'bookmarks.empty':
    'Noch nichts markiert. Markiere einen Abschnitt, eine Notiz oder einen Eintrag über seine Kopfzeile mit einem Stern.',
  'bookmarks.scene': 'Abschnitt',
  'here.nobody': 'Noch ist niemand in diesem Abschnitt. Füge die Figuren seiner Besetzung hinzu.',
  'here.card': 'Was {name} bis zu diesem Abschnitt weiß',
  'here.noChanges': 'In diesem Abschnitt ändert sich keine Tatsache.',
  'here.noFindings': 'Keine Befunde in diesem Abschnitt.',
  'projectSnapshots.hint':
    'Shiro Cloud bewahrt das ganze Projekt so auf, wie es zu jeder Stunde und an jedem Tag war. Wähle einen Tag, um alles auf diesen Stand zurückzuholen: Abschnitte, Notizen, Welt, Dateien und Einstellungen. Ein kostenloses Konto reicht bis gestern zurück, Shiro Cloud bis zu 90 Tage.',
  'projectSnapshots.hintStore':
    'Shiro Cloud bewahrt das ganze Projekt so auf, wie es zu jeder Stunde und an jedem Tag war. Wähle einen Tag, um alles auf diesen Stand zurückzuholen: Abschnitte, Notizen, Welt, Dateien und Einstellungen.',
  'projectSnapshots.confirmMessage':
    'Jeder Abschnitt, jede Notiz, jeder Eintrag und jede Datei kehrt auf allen Geräten zu diesem Stand zurück. Was seitdem hinzukam, landet im Papierkorb, und das Projekt, wie es jetzt ist, bleibt erhalten, sodass du dahin zurückkannst.',
  'versions.outlineLede':
    'Jede Änderung an der Gliederung, die neueste zuerst. Mach jede beliebige rückgängig: Was danach kam, bleibt. Änderungen am Text findest du im Verlauf jedes Abschnitts.',
  'bookPage.cast.scenes': 'Ein Abschnitt | {n} Abschnitte',
  'scenePage.showScene': 'Zurück zu {name}, dem Abschnitt an der Einfügemarke',
  'scenePage.sceneTab': 'Abschnitt',
  'scenePage.alternativesScenes':
    'Ein Abschnitt mit Alternativen | {n} Abschnitte mit Alternativen',
  'scenePage.scene': 'Dieser Abschnitt',
  'scenePage.tips.note': 'Ihre Details und die Abschnitte, mit denen sie verknüpft ist.',
  'scenePage.tips.findings': 'Markierungen und was Shiro in diesem Abschnitt gefunden hat.',
  'scenePage.tips.versions': 'Früherer Text dieses Abschnitts und jede Änderung daran.',
  'scenePage.tips.alternatives':
    'Andere Fassungen dieses Abschnitts, alle aufbewahrt. Eine davon ist im Buch.',
  'scenePage.tips.structure':
    'Die Struktur des Buchs, seine Akte und die Abschnitte, die jeden Beat tragen.',
  'scenePage.tips.cast':
    'Die Figuren und Orte der Welt, danach, in wie vielen Abschnitten sie vorkommen.',
  'agentNews.changed': '{by} hat diesen Abschnitt geändert',
  'agentNews.changedWords': '{by} hat diesen Abschnitt geändert: {words} Wörter',
  'agentNews.board.changed': '{by}: {n} Abschnitt geändert | {by}: {n} Abschnitte geändert',
  'alternatives.hint':
    'Fassungen dieses Abschnitts, alle aufbewahrt. Die im Buch wird zusammengestellt und gezählt; öffne eine andere, um darin zu schreiben.',
  'alternatives.empty':
    'Probier eine andere Fassung dieses Abschnitts, eine andere Perspektive oder ein anderes Ende, ohne diese zu verlieren.',
  'alternatives.overview': 'Abschnitte mit Alternativen und die, die jeweils im Buch ist.',
  'alternatives.noneHere': 'Noch hat kein Abschnitt hier Alternativen.',
  'alternatives.proposeHint':
    'Du machst in diesem Abschnitt Vorschläge: Die neue Alternative geht als Vorschlag an den Eigentümer.',
  'alternatives.settleText': 'Der Abschnitt hat dann wieder nur einen Text: diesen, im Buch.',
  'alternatives.taken': 'Dieser Abschnitt hat schon eine Alternative mit diesem Namen.',
  'alternatives.limit':
    'Ein Abschnitt hat höchstens {n} Alternativen. Entscheide dich zuerst oder lösche eine.',
  'alternatives.notAllowed':
    'Deine Rolle erlaubt dir nicht, die Alternativen dieses Abschnitts zu ändern.',
  'alternatives.compile.option': '{name}, ein Abschnitt | {name}, {n} Abschnitte',
  'alternatives.compile.label': 'Alternativen der Abschnitte',
  'alternatives.compile.inBook': 'Die im Buch, Abschnitt für Abschnitt',
  'alternatives.compile.hint':
    'Abschnitte ohne Alternative dieses Namens nehmen die im Buch. Für eine andere Ausgabe oder ein Leseexemplar.',
  'alternatives.compile.none': 'Noch hat kein Abschnitt Alternativen.',
  'beside.noAlternativeText':
    'Dieser Abschnitt hat nur den Text im Buch. Der Bereich zeigt die nächste Alternative, sobald du zu einem Abschnitt scrollst, der eine hat.',
  'beside.keepThis': 'Diesen Abschnitt daneben behalten',
  'beside.search': 'Abschnitt, Notiz, Eintrag oder Datei suchen',
  'beside.groups.scenes': 'Abschnitte',
  'beside.kinds.scene': 'Abschnitt',
  'beside.editedThere': 'Schreibgeschützt: Der Text zeigt diesen Abschnitt ebenfalls',
  'itemMenu.newSceneHere': 'Neuer Abschnitt in diesem Kapitel',
  'itemMenu.renameScene': 'Abschnitt umbenennen',
  'itemMenu.scenes': '{n} Abschnitt | {n} Abschnitte',
  'itemMenu.trashScenes': '{n} Abschnitt in den Papierkorb | {n} Abschnitte in den Papierkorb',
  'itemMenu.trashed': '{n} Abschnitte in den Papierkorb verschoben.',
  'tabs.search': 'Abschnitt, Notiz oder Eintrag suchen oder neu anlegen',
  'tabs.groups.scenes': 'Abschnitte',
  'tabs.kindScene': 'Abschnitt',
  'live.settingHint':
    'Jeder offene Abschnitt zeigt, was die anderen gerade tippen, und ihnen, was du tippst. Aus: Änderungen kommen an, wenn ein Abschnitt gespeichert wird.',
  'continuous.scene': 'Abschnitt',
  'continuous.thisSceneAlone': 'Nur diesen Abschnitt',
  'continuous.scenes': '{n} Abschnitt | {n} Abschnitte',
  'continuous.empty': 'Hier gibt es noch keine Abschnitte.',
  'continuous.locked': 'Ein Abschnitt hier ist gesperrt, daher ist dieser Text schreibgeschützt.',
  'continuous.blocked':
    'Eine Bearbeitung kann nicht von einem Abschnitt in den nächsten reichen. Wähle innerhalb eines Abschnitts aus.',
  'continuous.changedOutside': 'Abschnitte wurden außerhalb von Shiro geändert und neu geladen.',
  'continuous.someReadOnly':
    'Einige Abschnitte hier sind schreibgeschützt; die anderen lassen sich bearbeiten.',
  'continuous.loadFailed':
    'Shiro konnte einen Abschnitt hier nicht vollständig öffnen, daher ist diese Ansicht schreibgeschützt und die Datei bleibt, wie sie war. | Shiro konnte {n} Abschnitte hier nicht vollständig öffnen, daher ist diese Ansicht schreibgeschützt und die Dateien bleiben, wie sie waren.',
  'slash.groups.scene': 'Abschnitt und Kapitel',
  'slash.commands.rest-of-scene.title': 'Rest des Abschnitts',
  'slash.commands.rest-of-scene.description':
    'Schreibt bis zum Ende des Abschnitts weiter, Beat für Beat.',
  'slash.commands.next-scenes.title': 'Nächste Abschnitte',
  'slash.commands.next-scenes.description':
    'Entwirft die folgenden leeren Abschnitte aus ihrer Beschreibung und ihren Beats.',
  'slash.commands.new-scene.title': 'Neuer Abschnitt',
  'slash.commands.new-scene.description': 'Beginnt einen Abschnitt nach diesem.',
  'slash.commands.split-scene.title': 'Abschnitt hier teilen',
  'slash.commands.split-scene.description':
    'Verschiebt den Text nach der Einfügemarke in einen neuen Abschnitt.',
  'slash.commands.merge-scene.title': 'Mit nächstem Abschnitt zusammenführen',
  'slash.commands.merge-scene.description':
    'Hängt den nächsten Abschnitt dieses Kapitels an diesen an.',
  'slash.commands.new-chapter.description':
    'Beginnt ein Kapitel nach diesem, mit einem ersten Abschnitt.',
  'slash.commands.section-break.description':
    'Ein Einschnitt innerhalb des Abschnitts, für einen Sprung in Zeit oder Ort.',
  'slash.commands.snapshot.description':
    'Bewahrt eine Kopie dieses Abschnitts auf, wie er jetzt ist.',
  'slash.commands.scene-index.title': 'In diesem Abschnitt',
  'slash.commands.snapshot-view.description':
    'Ein benannter Schnappschuss jedes gezeigten Abschnitts, zum Vergleichen oder Zurückkehren.',
  'slash.commands.fix-typography.description':
    'Anführungszeichen, Striche, Auslassungspunkte und Leerzeichen, in der Auswahl oder im Abschnitt.',
  'prose.rules.overused':
    'Wörter, die hier viel häufiger vorkommen als im Rest des Buchs. Verglichen mit allen Abschnitten dieses Projekts.',
  'revise.list.everyScene': 'jeder Abschnitt ({n})',
  'revise.list.keepsCopy': 'Bewahrt vorher eine Kopie jedes Abschnitts auf.',
  'revise.clearConfirm':
    'Die Farben von {name} und den gelöschten Text in jedem Abschnitt entfernen? Der Text bleibt, wie er ist.',
  'revise.cleared':
    'Farben von {name} in 1 Abschnitt entfernt. | Farben von {name} in {n} Abschnitten entfernt.',
  'revise.panel.doneNext': 'Erledigt, nächster Abschnitt',
  'revise.panel.next': 'Nächster Abschnitt',
  'revise.panel.allDone': 'Jeder Abschnitt in diesem Durchgang ist erledigt.',
  'revise.panel.progress': '{done} von {total} Abschnitten erledigt',
  'revise.panel.checklist': 'In diesem Abschnitt',
  'revise.panel.noScene': 'Öffne einen Abschnitt, um seine Checkliste abzuhaken.',
  'revise.panel.notInPass': 'Dieser Abschnitt ist nicht in {name}.',
  'revise.panel.step': 'Dieser Abschnitt im Durchgang',
  'revise.panel.tasks': 'Aufgaben in diesem Abschnitt',
  'revise.panel.removeConfirm':
    '{name} löschen? Seine Farben und der Stand jedes Abschnitts darin verschwinden mit. Der Text bleibt.',
  'revise.panel.emptyText':
    'Ein Durchgang ist ein konzentriertes Lesen des Buchs: Struktur, Abschnitte, Sätze, Korrektur. Jeder hat eine Checkliste und eine Farbe, und was du darin änderst, erscheint in dieser Farbe.',
  'revise.start.scope': 'Welche Abschnitte',
  'revise.start.scopeAll': 'Jeder Abschnitt ({n})',
  'revise.start.checklist': 'Was in jedem Abschnitt zu prüfen ist',
  'revise.start.sentenceLevel':
    'Frag mich, bevor Shiro einen ganzen Abschnitt verschiebt, zusammenführt oder umschreibt',
  'revise.start.snapshot':
    'Vorher eine Kopie jedes Abschnitts aufbewahren, zum Vergleichen oder Zurückkehren',
  'revise.board.through.scene':
    '{done} von {total} Abschnitt erledigt | {done} von {total} Abschnitten erledigt',
  'revise.starters.check': 'Prüf diesen Abschnitt anhand der Checkliste von {name}',
  'rhythm.notice.hour.body':
    '**Wähle die Stunde, zu der du meist schreibst**. An einem Schreibtag, an dem noch nichts gezählt hat, ==schickt Shiro dir dann eine Benachrichtigung==, mit dem Abschnitt, bei dem du aufgehört hast.',
  'tour.board.cards.text':
    'Jede Spalte ist ein Kapitel, jede Karte ein Abschnitt. Zieh eine Karte, und der Text wandert mit.',
  'tour.board.drawer.text':
    'Die Seitenleiste zeigt, was du auswählst: die Details eines Abschnitts, Notizen und Verlauf.',
  'tour.write.outline.text':
    'Kapitel und Abschnitte. Klicke zum Springen, zieh zum Umsortieren, wechsle zwischen dem ganzen Buch und einem Abschnitt.',
  'tour.write.drawer.text':
    'Was zum Abschnitt gehört, in dem du bist: Details, Notizen, Kommentare, Verlauf und Schnappschüsse.',
  'tips.list.palette.body':
    '{keys} findet alles: Bücher, Abschnitte, Einträge, Befehle und Hilfe.\nTippe ein paar Buchstaben dessen, was du suchst, und drück Enter. ==Du musst nicht wissen, wo es liegt.==',
  'tips.list.trash.body':
    'Ein gelöschter Abschnitt oder ein gelöschter Eintrag ==wartet 30 Tage== im Papierkorb des Buchs, in **Veröffentlichen**, bevor er verschwindet.\nÖffne den Papierkorb, um zu lesen, was du gestrichen hast, oder um es zurückzuholen.',
  'tips.list.lenses.body':
    'Board, Schreiben, das Notizbuch und Veröffentlichen sind ==dasselbe Buch, auf vier Arten gesehen==.\n**Eine Änderung in einer Ansicht zeigt sich in den anderen**: Verschieb eine Karte im Board, und ihr Abschnitt wandert in Schreiben mit.',
  'tips.list.cards.title': 'Einen Abschnitt über seine Karte öffnen',
  'tips.list.cards.body':
    '**Doppelklicke auf eine Karte** im Board, um ==ihren Abschnitt in Schreiben zu öffnen==.\nDas Board zeigt die Form des Buchs, Schreiben enthält die Wörter. Wechsle so oft hin und her, wie du willst.',
  'tips.list.snapshot.body':
    'Mach vor einer großen Änderung mit {keys} ==einen Schnappschuss== des Abschnitts, in dem du bist, und gib ihm einen Namen, etwa „*vor der Überarbeitung*“.\nWenn die Änderung nicht funktioniert, **ist der Schnappschuss noch da**, im Verlauf des Abschnitts, um zurückzukehren.',
  'tips.list.find.body':
    '{keys} sucht im Abschnitt, in dem du bist, oder **im ganzen Buch**.\n{replaceKeys} öffnet Ersetzen, um ==einen Namen oder eine Wendung überall auf einmal zu ändern==.',
  'tips.list.inbox.body':
    'Der **Eingang** links ==fängt einen Gedanken auf, bevor er einen Platz hat==.\nNotier ihn und kehr zum Abschnitt zurück. Sortier den Eingang später, wenn du planst.',
  'tips.list.drawer.title': 'Der Detailbereich folgt deinem Abschnitt',
  'tips.list.drawer.body':
    'Der Detailbereich ==folgt dem Abschnitt, in dem du bist==: Details, Notizen, Kommentare und Verlauf.\nWechsle zu einem anderen Abschnitt, und er wechselt mit.',
  'tips.list.board.title': 'Einen Abschnitt verschieben, indem du seine Karte verschiebst',
  'tips.list.board.body':
    '==Zieh eine Karte, um ihren Abschnitt zu verschieben==. Sein Text wandert in Schreiben mit.\n**Nichts wird kopiert oder geht verloren**: Es ist derselbe Abschnitt, an einem neuen Platz.',
  'library.kinds.scene': 'Abschnitte',
  'library.kindOf.scene': 'Abschnitt',
  'library.left.scenes': 'Ein Abschnitt nicht endgültig | {n} Abschnitte nicht endgültig',
  'itemMenu.chapterTrashedScenes':
    '„{title}“ und sein Abschnitt in den Papierkorb verschoben. | „{title}“ und seine {n} Abschnitte in den Papierkorb verschoben.',
  'review.keptMany': '{n} Abschnitt behalten | {n} Abschnitte behalten',
  'board.chosenBar.count': 'Ein Abschnitt | {n} Abschnitte',
  'board.chosenBar.statusSet':
    'Ein Abschnitt ist jetzt „{status}“. | {n} Abschnitte sind jetzt „{status}“.',
  'board.chosenBar.labelSet':
    'Ein Abschnitt trägt jetzt das Label {label}. | {n} Abschnitte tragen jetzt das Label {label}.',
  'board.chosenBar.labelCleared':
    'Ein Abschnitt hat kein Label mehr. | {n} Abschnitte haben kein Label mehr.',
  'revise.how.revise':
    'Abschnitt für Abschnitt. Was du änderst, nimmt die Farbe des Durchgangs an.',
  'revise.readStep.done':
    'Fertig gelesen · {n} Abschnitt überarbeiten | Fertig gelesen · {n} Abschnitte überarbeiten',
  'revise.readStep.doneAll':
    'oder jeden Abschnitt im Durchgang überarbeiten ({n}) | oder jeden Abschnitt im Durchgang überarbeiten ({n})',
  'revise.readStep.doneNothing':
    'Fertig gelesen · den Abschnitt überarbeiten ({n}) | Fertig gelesen · jeden Abschnitt überarbeiten ({n})',
  'revise.readStep.narrowed':
    'Du überarbeitest den {n} markierten Abschnitt. | Du überarbeitest die {n} markierten Abschnitte.',
  'revise.readStep.widen':
    'Jeden Abschnitt überarbeiten ({n}) | Jeden Abschnitt überarbeiten ({n})',
  'revise.finish.title': 'Der {name} ist durch alle Abschnitte',
  'revise.list.inScene': 'In jedem Abschnitt',
  'revise.list.flow.directHint':
    'Jeder Abschnitt im Durchgang, einer nach dem anderen, im Überarbeiten.',
  'revise.list.summary.copy.read':
    'Shiro legt zuerst eine Kopie des {n} Abschnitts an, dann wechselt Schreiben zu Lesen. | Shiro legt zuerst eine Kopie der {n} Abschnitte an, dann wechselt Schreiben zu Lesen.',
  'revise.list.summary.copy.revise':
    'Shiro legt zuerst eine Kopie des {n} Abschnitts an, dann wechselt Schreiben zu Überarbeiten. | Shiro legt zuerst eine Kopie der {n} Abschnitte an, dann wechselt Schreiben zu Überarbeiten.',
  'revise.start.bookChecksHint':
    'Was kein einzelner Abschnitt abhaken kann, wie „Die Mitte bringt die Wende“.',
  'settings.actions.builtin.pass-checks.hint':
    'Beantwortet die Punkte eines Durchgangs in einem Abschnitt',
  'revise.ask.asking': 'Shiro liest den Abschnitt…',
  'report.plan.lead':
    'Die Durchgänge, die dieser Bericht verlangt, in der Reihenfolge des Lektorats: erst der Aufbau, zuletzt die Sätze. Jeder deckt nur die Abschnitte seiner Befunde ab, und die Befunde kommen mit ihm auf die Arbeitsliste.',
  'report.plan.scenes': '{n} Abschnitt | {n} Abschnitte',
  'write.step.new': 'Neuer Abschnitt, neues Kapitel oder neuer Teil',
  'write.step.newScene': 'Neuer Abschnitt',
  'write.step.fromTemplate': 'Neuer Abschnitt aus einer Vorlage',
  'write.step.breakMade': 'Neuer Abschnitt ab dem Trenner.',
  'settings.shortcuts.splitHere': 'Abschnitt an der Schreibmarke teilen',
  'slash.commands.start-chapter.description':
    'Dieser Abschnitt und die folgenden seines Kapitels beginnen ein neues Kapitel.',
  'start.beatsPage.line':
    'Deine Gliederung ist im Buch. Shiro plant die Kernpunkte jedes Abschnitts aus dem, was er behandelt. Klicke auf einen Kernpunkt, um ihn zu ändern, verschiebe ihn mit Alt und den Pfeiltasten oder plane einen Abschnitt mit dem Ensō neben seinem Titel neu.',
  'start.beatsPage.failed': 'Shiro hat bei einem Abschnitt angehalten',
  'start.beatsPage.left': '1 Abschnitt ohne Kernpunkte | {n} Abschnitte ohne Kernpunkte',
  'start.beatsPage.someFailed':
    '1 Abschnitt konnte nicht geplant werden | {n} Abschnitte konnten nicht geplant werden',
  'start.beatsPage.noSynopsis':
    'Kernpunkte gefüllt · 1 Abschnitt hat keine Synopsis zum Planen | Kernpunkte gefüllt · {n} Abschnitte haben keine Synopsis zum Planen',
  'start.beatsPage.why': 'Shiro konnte diese Abschnitte nicht planen.',
  'start.beatsPage.ask':
    '1 Abschnitt hat noch keine Kernpunkte. Den Entwurf trotzdem schreiben? | {n} Abschnitte haben noch keine Kernpunkte. Den Entwurf trotzdem schreiben?',
  'start.beatsPage.againFailed': 'Shiro konnte diesen Abschnitt nicht neu planen.',
  'start.beatsPage.contents': 'Abschnitte',
  // A book of sections plans key points, not beats (docs/start-with-ai, "Beats").
  'start.steps.beats': 'Kernpunkte',
  'start.flow.stage.beats': 'Kernpunkte',
  'start.strip.filling': 'Kernpunkte: {done} von {total}',
  'start.beatsPage.again': 'Die Kernpunkte von {title} neu planen',
  'start.beatsPage.fill': 'Kernpunkte füllen',
  'start.beatsPage.sceneFailed': 'Shiro konnte diesen Abschnitt nicht planen.',
  'start.beatsPage.done': 'Kernpunkte gefüllt',
  'start.beatsPage.planning': 'Plant die Kernpunkte…',
  'start.beatsPage.kicker': 'Mit KI · Die Kernpunkte',
  'beatsCard.add': 'Kernpunkt hinzufügen',
  'beatsCard.replan': 'Kernpunkte neu planen',
  'beatsCard.plan': 'Kernpunkte planen',
  'beatsCard.options': 'Kernpunkt-Optionen',
  'beatsCard.goTo': 'Zu Kernpunkt {n} im Text springen',
  'beatsCard.first': 'Was kommt zuerst?',
  'beatsCard.slot': 'Kernpunkt {n}: {name}',
  'beatsCard.beat': 'Kernpunkt {n}',
  'beatsCard.title': 'Kernpunkte',
  'start.draftPage.line':
    'Shiro entwirft jeden Abschnitt aus seinen Beats, einen nach dem anderen, und hält das Buch bisher fest (wo alle stehen, was sie wissen, was noch offen ist); jedes Kapitel wird geprüft, sobald es steht. Jeder Abschnitt kommt ins Buch, während Shiro ihn schreibt, in Schreiben, wo du lesen und kommentieren kannst: eine einzige Änderung von Shiro, die der Verlauf zurücknehmen kann.',
  'start.flow.stageLine.outline': 'Kapitel und Abschnitte, mit Shiro in Kommentaren zu formen.',
  'start.flow.stageLine.beats': 'Was in jedem Abschnitt passiert, Schritt für Schritt.',
  'start.flow.stageLine.draft':
    'Jeder Abschnitt aus seinen Beats geschrieben, bereit in Schreiben.',
  'start.flow.scene': 'Abschnitt {n} von {total}',
  'start.guide.beats':
    'Deine Gliederung ist im Buch. Ich plane jetzt die Beats jedes Abschnitts: was darin passiert, Schritt für Schritt. Ändere jeden Beat auf dem Blatt.',
  'start.guide.draft':
    'Die Beats stehen. Ich schreibe den ersten Entwurf daraus, Abschnitt für Abschnitt. Nach dem ersten Kapitel halte ich an, damit du mir sagen kannst, wie er sich liest.',
  'start.guide.taste':
    'Das erste Kapitel ist geschrieben. Wie liest es sich? Kommentiere einzelne Stellen oder mit dem Knopf unten das ganze Kapitel, ich mache daraus Regeln für jeden weiteren Abschnitt.',
  'start.draftPage.progress': 'Schreibt den Entwurf: {done} von {total} Abschnitten',
  'start.draftPage.failed': 'Shiro hat bei einem Abschnitt angehalten',
  'start.draftPage.left': '1 Abschnitt ohne Entwurf | {n} Abschnitte ohne Entwurf',
  'start.why.notApplied': 'Der Text konnte nicht in den Abschnitt eingefügt werden.',
  'start.draftPage.someFailed':
    '1 Abschnitt konnte nicht geschrieben werden | {n} Abschnitte konnten nicht geschrieben werden',
  'start.draftPage.why': 'Shiro konnte diese Abschnitte nicht schreiben.',
  'start.draftPage.reading': 'Liest das Buch bis hierher',
  'start.draftPage.notesOff':
    'Shiro konnte keine Notizen zum bisherigen Buch machen und versucht es in diesem Entwurf nicht mehr. Die Abschnitte gehen nach ihrem Plan weiter.',
  'start.stop.taste.sub':
    'Kommentiere einzelne Wörter oder das ganze Kapitel: Ich mache daraus Regeln für jeden folgenden Abschnitt.',
  'start.stop.left': '1 Abschnitt wartet | {n} Abschnitte warten',
  'start.ledger.intro':
    'Was Shiro nach jedem geschriebenen Abschnitt notiert hat, und woraus jeder nächste Abschnitt geschrieben wird. Ändere eine Zeile, und die nächsten Abschnitte folgen ihr.',
  'start.ledger.empty': 'Shiro hält hier das Buch fest, während es jeden Abschnitt schreibt.',
  'start.ledger.voiceHint':
    'Jeder Abschnitt behält Rhythmus und Ton dieser Passage: dein eigener Text, wenn das Buch welchen hat, sonst der erste Abschnitt, den Shiro geschrieben hat. Füge eine eigene Passage ein, um sie zu ändern.',
  'start.ledger.add.facts': 'Ein Detail, dem kein Abschnitt widersprechen darf',
  'start.plan.size': 'Etwa {words} Wörter in 1 Abschnitt | Etwa {words} Wörter in {n} Abschnitten',
  'start.ledger.payoffsHint':
    'Was der Entwurf früh anlegt und später einlöst, jeweils an einen Beat gebunden. Ändere eine Zeile, und die noch nicht geschriebenen Abschnitte folgen ihr.',
  'start.ledger.nothing':
    'Noch nichts geplant: Shiro plant es vor dem ersten Abschnitt, den es schreibt.',
  'japanese.site.scene': 'Dieser Abschnitt',
  'offline.sync.scenes': '{n} Abschnitt | {n} Abschnitte',
  'shareScene.menu': 'Diesen Abschnitt teilen…',
  'shareScene.hint':
    'Wer den Link hat, liest diesen Abschnitt im Browser, ohne Konto. Die Kommentare kommen im Shiro-Bereich an, an der Stelle im Text.',
  'shareScene.needsPlan':
    'Ein Link zu einem Abschnitt wird von Shiro Cloud bereitgestellt, mit einem bezahlten Plan.',
  'shareScene.tooLarge':
    'Das ist viel Text für einen Link. Teile den Abschnitt und gib einen Teil weiter.',
} satisfies Record<string, string>
