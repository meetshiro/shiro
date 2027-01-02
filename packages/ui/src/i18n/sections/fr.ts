// What the interface says in a book whose scenes are sections (Settings › Book › Names, `bookNames`
// in core), key by key: each string here stands in for the one at that key while such a book is
// open (`setSceneWord` in messages.ts). Only strings that name scenes are here; test/i18n-sections.test.ts holds
// that every new one is.

export default {
  'start.outlineRated.one':
    'J’ai aussi donné à chaque section une note de 1 à 10 pour « {name} », pour voir comment elle évolue au fil du livre. Demande-moi de la retirer si elle ne te sert pas.',
  'start.outlineRated.two':
    'J’ai aussi donné à chaque section deux notes de 1 à 10, pour « {a} » et pour « {b} », pour voir comment elles évoluent au fil du livre. Demande-moi d’en retirer une si elle ne te sert pas.',
  'shell.closeBlocked.body':
    'Shiro n’a pas pu les enregistrer et réessaie. Fermez de nouveau pour fermer quand même : une copie de secours est gardée, et ils reviennent à l’ouverture de la section.',
  'shiro.start.outlined': '{n} sections au plan · {m} écrites',
  'shiro.start.barProse': '{n} sections sur {total} ont du texte',
  'start.voice.keepingCount': 'Je place le plan dans le livre : {done} sections sur {total}',
  'shiro.start.barPass': '{n} sections sur {total} faites dans cette passe',
  'shiro.addContext': 'Ajouter du contexte : une section, une fiche, une note',
  'shiro.mention': 'Mentionner une section ou une fiche',
  'shiro.voice.sortPrompt':
    'Range ce que je viens de dire dans le livre : des éléments de plan pour les sections et l’intrigue, des fiches du Monde pour les personnes, les lieux et les objets que j’ai décrits, et une note pour le reste. Dis-moi ensuite brièvement ce qui est allé où.',
  'shiro.changes.check.tenses': 'La section est au {scene}, ce passage au {edit}',
  'shiro.changes.created': 'Nouvelle section',
  'shiro.changes.fields': 'Champs de la section',
  'shiro.cards.addScenes': 'Ajouter la section | Ajouter les {n} sections',
  'shiro.kinds.scene': 'Section',
  'count.first.why':
    'Chaque mot que vous ajoutez compte, tapé ou collé, dans n’importe lequel de vos livres. Les livres importés, les exemples et les mots de Shiro ne comptent pas : ce nombre peut donc être plus bas que celui de la section.',
  'count.target': 'Progression vers l’objectif de la section',
  'suggestions.none': 'Aucune suggestion dans cette section.',
  'sceneIndex.label': 'Dans cette section',
  'cleanImages.hint':
    'Plus rien dans le projet n’utilise ces images : ni section, ni note, ni fiche du Monde, ni instantané, ni brouillon. Cochez celles à mettre à la corbeille.',
  'comments.removedScene': 'Une section supprimée',
  'palette.readScene': 'Lire la section à voix haute',
  'settings.privacy.spotlightHint':
    'Vos sections et vos personnages apparaissent quand vous cherchez sur votre iPhone ou votre iPad. Ils restent sur cet appareil.',
  'palette.phonePlaceholder': 'Trouver une section, un nom, une note',
  'palette.placeholderScope.scenes': 'Rechercher dans les sections et les notes',
  'palette.replaceHint':
    'Ouvre Rechercher et remplacer du projet avec ces mots, pour les changer dans chaque section qui les contient.',
  'palette.askHint':
    'Ouvre une nouvelle conversation avec cette question, et les sections trouvées en pièces jointes.',
  'palette.category.scene': 'Section',
  'palette.scenes': 'Sections et notes',
  'palette.newScene': 'Nouvelle section',
  'palette.splitScene': 'Couper la section au curseur',
  'palette.mergeScene': 'Fusionner avec la section suivante',
  'palette.trashScene': 'Mettre la section à la corbeille',
  'inspect.docs.title': 'Sections et notes envoyées',
  'replace.scopes.scene': 'Cette section',
  'replace.replaced':
    '{n} occurrence remplacée. La section a un instantané pris juste avant. | {n} occurrences remplacées. Chaque section modifiée a un instantané pris juste avant.',
  'replace.skippedLocked':
    'Une section verrouillée n’a pas été modifiée. | {n} sections verrouillées n’ont pas été modifiées.',
  'inbox.to.scene': 'Nouvelle section dans',
  'inbox.filed.scene': 'Rangé comme la section « {title} ».',
  'history.scenes': '{n} section | {n} sections',
  'progress.partEmpty': '{percent} %, {n} section vide | {percent} %, {n} sections vides',
  'progress.shareHint':
    'Sa part de {part} : {words} mots pour {n} section. Donnez à la section sa propre cible dans son tiroir. | Sa part de {part} : {words} mots pour {n} sections. Donnez à la section sa propre cible dans son tiroir.',
  'progress.aimLabel': '{words} des {aim} mots visés pour cette section',
  'sprint.onScene': 'Sprint sur cette section, {minutes} min',
  'sprint.noteHint':
    'Où vous vous êtes arrêté, ce qui vient ensuite. Elle s’affiche quand vous rouvrez cette section.',
  'sprint.onSceneLeft': 'Sprint sur cette section, {minutes} min, {n} mots restants',
  'whiteboard.scenes': 'Sections et notes',
  'whiteboard.empty':
    'Un tableau blanc vide. Ajoutez des notes, des sections, des fiches et des images, reliez-les par des flèches, puis reportez l’ordre dans le manuscrit.',
  'whiteboard.everyScene': 'Disposer toutes les sections',
  'whiteboard.makeScene': 'En faire une section',
  'whiteboard.madeScene': '{title} est maintenant une section de {chapter}.',
  'whiteboard.sceneCardAt': '{title}, section {n} du chapitre {chapter}. {synopsis}',
  'whiteboard.sceneCardLoose': '{title}, section {n}. {synopsis}',
  'whiteboard.positionLoose': 'Section {n}',
  'whiteboard.missingScenes':
    '{n} section n’est pas sur le tableau blanc. | {n} sections ne sont pas sur le tableau blanc.',
  'whiteboard.sceneTitle': 'Titre de la section',
  'whiteboard.sceneCreate': 'Créer la section',
  'whiteboard.sceneCard': '{title}, section. {synopsis}',
  'whiteboard.picker.docs': 'Ajouter des sections et des notes',
  'whiteboard.commitView.intro':
    'Les cartes de section fixent l’ordre de leurs sections dans le livre. Un groupe qui porte le nom d’un chapitre envoie ses sections au début de ce chapitre, et un groupe au nom nouveau devient un nouveau chapitre. Les sections absentes du tableau blanc restent à leur place.',
  'whiteboard.commitView.moves': '{n} section change de place. | {n} sections changent de place.',
  'whiteboard.commitView.noScenes': 'Aucune carte de section sur le tableau blanc pour l’instant.',
  'whiteboard.commitView.done':
    'Ordre du manuscrit mis à jour : {n} section déplacée. | Ordre du manuscrit mis à jour : {n} sections déplacées.',
  'board.start.blankText': 'Un chapitre et une section. Vous planifiez au fil de l’eau.',
  'board.start.shiroText':
    'Dites de quoi parle le livre. Shiro propose des chapitres et des sections.',
  'board.outline.scenes': '{n} section | {n} sections',
  'board.splitAtBreak': 'Couper à la séparation',
  'board.splitHelp':
    'Le texte se sépare ici. Le couper en deux sections ; un instantané est pris avant.',
  'board.gaps.away':
    'Pas de {who} pendant {n} section après « {title} » | Pas de {who} pendant {n} sections après « {title} »',
  'board.gaps.pov':
    'Aucune section du point de vue de {who} pendant {n} section après « {title} » | Aucune section du point de vue de {who} pendant {n} sections après « {title} »',
  'board.gaps.flat':
    '{n} section calme à partir de « {title} » | {n} sections calmes d’affilée à partir de « {title} »',
  'board.gaps.still':
    '{n} section où rien ne bascule, à partir de « {title} » | {n} sections d’affilée où rien ne bascule, à partir de « {title} »',
  'board.suggest.discussAsk': 'Quelle section manque après {title} ?',
  'board.suggest.ask': 'Suggérer des sections',
  'board.suggest.busy': 'Suggestion en cours…',
  'board.suggest.card': 'Section suggérée : {title}',
  'board.suggest.add': 'Ajouter la section',
  'board.suggest.failed.model': 'Choisissez un modèle pour suggérer des sections.',
  'board.suggest.failed.none': 'Shiro ne voit aucune section manquante.',
  'board.suggest.failed.error': 'Shiro n’a pas pu suggérer de sections. Réessayez.',
  'board.reading.showScenes': 'Afficher les sections',
  'board.reading.name': 'Chapitre ou section',
  'board.charts.empty': 'Rien à dessiner pour ces sections pour l’instant.',
  'board.charts.at': 'Section ou chapitre',
  'board.charts.marks.cast': 'Dans la section',
  'board.chosen': '{n} sections choisies',
  'board.onScenes': 'Sur {n} sections',
  'board.empty': 'Aucune section pour l’instant. Appuyez sur {keys} pour en commencer une.',
  'board.emptyPlain': 'Aucune section pour l’instant.',
  'board.cannotMove': 'Votre rôle ne vous permet pas de déplacer cette section vers {chapter}.',
  'board.mergeNotAllowed': 'Votre rôle ne vous permet pas de fusionner ces sections.',
  'board.scenes': '{n} section | {n} sections',
  'board.toolsTitle': 'Les outils qui lisent les propriétés des sections',
  'board.toolInfo.timeline': 'Les sections dans l’ordre où les choses arrivent',
  'board.toolInfo.grid': 'Un temps fort par intrigue, section par section',
  'board.noMatch': 'Aucune section ne correspond à ces filtres.',
  'board.newScene': 'Section',
  'board.newSceneIn': 'Nouvelle section dans {chapter}',
  'board.newSceneTitle': 'Titre de la nouvelle section dans {chapter}',
  'board.composerHint':
    'Entrée ajoute la section et en commence une autre ; sans titre, Shiro la numérote. Maj et Entrée l’ajoutent et affichent ses détails. Échap annule.',
  'board.statusLine': 'Sections par état dans {chapter} : {list}',
  'board.cardHelp':
    'Entrée ouvre la section. Maj et Espace en montrent un aperçu. Espace la saisit pour la déplacer avec les flèches. Un clic l’affiche dans le panneau, et Échap ferme le panneau.',
  'board.drag.landsMany': '{n} sections vont dans {chapter}',
  'board.drag.movedMany': '{n} sections déplacées vers {chapter}',
  'board.drag.pickedMany': '{n} sections saisies avec {title}.',
  'board.insertHere': 'Nouvelle section ici',
  'board.insertAfter': 'Nouvelle section après {title}',
  'board.mergeNext': 'Fusionner avec la section suivante',
  'board.merged':
    '{title} contient maintenant le texte de {n} sections. Les autres sont dans la corbeille.',
  'board.mergeLocked': 'Une section verrouillée ne peut pas être fusionnée.',
  'board.allScenes': 'Toutes les sections',
  'board.gridView.filter': 'Afficher seulement les sections de cette intrigue',
  'board.gridView.showAll': 'Afficher toutes les sections',
  'board.gridView.idle': 'Cette section ne fait avancer aucune intrigue',
  'board.gridView.taken': 'Cette section a déjà un temps fort pour cette intrigue.',
  'board.gridView.hint':
    'Cliquez sur une case pour écrire un temps fort. Glissez-le, ou appuyez sur Alt et les flèches, pour le déplacer vers une autre section. Videz-le pour le retirer.',
  'board.timelineView.pathHint':
    'Une ligne qui suit les sections dans l’ordre du livre. Là où elle revient en arrière, le livre remonte le temps.',
  'board.timelineView.empty':
    'Donnez à chaque section une date dans l’histoire, par exemple 1912-04-14, 1912-04-14 22:00 ou Jour 3, et la Chronologie dessine le livre dans l’ordre où les choses arrivent, pas dans celui où on le lit.',
  'board.timelineView.fillHint':
    'Shiro lit avec l’IA chaque section sans date et la remplit là où le texte dit quand elle se passe. Il remplit aussi le point de vue, les personnages et le lieu, là où ils sont vides.',
  'board.timelineView.sample.alt':
    'Une Chronologie d’exemple : deux lignes, Ana et Tom, sur quatre jours. La section 4 est un retour en arrière, des années plus tôt ; la section 6 n’a pas encore de date et attend après la section 5.',
  'board.timelineView.sample.points.placed':
    'Une section encore sans date attend, en pointillés, après celle qui la précède dans le livre.',
  'board.timelineView.setFirst': 'Dater la première section',
  'board.timelineView.noneShown':
    'Aucune section affichée par le filtre n’a de date dans l’histoire.',
  'board.timelineView.placed':
    '{title}, pas encore de date, après la section qui la précède dans le livre',
  'board.timelineView.placedOther':
    '{title}, {time}, datée autrement que la plupart des sections, après la section qui la précède dans le livre',
  'board.timelineView.hint':
    'Glissez une section vers un autre moment, ou appuyez sur Alt et les flèches, pour changer sa date dans l’histoire. Entrée l’ouvre.',
  'board.timelineView.placedHint':
    'Une section en pointillés n’a pas encore de date : elle attend après la section qui la précède dans le livre.',
  'board.table.label': 'Sections du livre',
  'board.table.help':
    'Les flèches passent d’une case à l’autre. Entrée, ou taper, modifie une case ; Échap la quitte. Espace montre la section dans le panneau ; sur son numéro, Espace prend la section pour la déplacer. Alt et les flèches déplacent une section. Maj et les flèches choisissent plusieurs sections, dont les cases changent alors ensemble.',
  'board.table.many': 'Change {n} sections',
  'board.table.sortedNote': 'Les sections se déplacent dans l’ordre du livre.',
  'board.table.sortedNoMove': 'Revenez à l’ordre du livre pour déplacer des sections.',
  'board.table.scenes': '{n} section | {n} sections',
  'board.table.total': '{n} section | {n} sections',
  'board.table.newPlaceholder': 'Titre de la nouvelle section, ou Entrée pour la numéroter',
  'board.table.composerHint':
    'Tapez le titre de la section, ou laissez-le vide pour que Shiro la numérote. Entrée l’ajoute et en commence une autre, Tab l’ajoute et passe à sa description, Maj et Entrée l’ajoutent et montrent ses détails, Échap annule.',
  'board.table.setMany': '{column} donné à {n} sections',
  'scene.details': 'Détails de la section',
  'scene.formatSoonPoetry':
    'La poésie n’a pas encore d’éditeur à elle. D’ici là, cette section s’écrit comme de la prose.',
  'scene.castShort': 'Dans la section',
  'scene.synopsisPlaceholder': 'Que se passe-t-il dans cette section ?',
  'scene.help.status':
    'Où en est la section, de la première idée à la version finale. Les étapes se choisissent dans Propriétés.',
  'scene.help.label':
    'Une couleur à vous pour distinguer les sections d’un coup d’œil : une intrigue secondaire, un fil, un jour.',
  'scene.help.keywords':
    'Des mots libres pour retrouver et filtrer les sections plus tard. Ajoutez-en autant que vous voulez.',
  'scene.help.inBook':
    'Si la section fait partie du livre. Désactivée, elle reste dans le projet mais n’est ni exportée ni publiée.',
  'scene.help.pov': 'Le personnage par les yeux duquel on vit la section.',
  'scene.help.cast': 'Les personnages présents dans la section.',
  'scene.help.mentioned': 'Les personnages dont on parle dans la section sans qu’ils y soient.',
  'scene.help.location': 'Le lieu où se passe la section.',
  'scene.help.storyTime':
    'Quand la section a lieu dans le temps de l’histoire : « Jour 3, nuit », « 12 mai 1944 ». La Chronologie range les sections dans cet ordre.',
  'scene.help.frame':
    'Si la section se passe dans le présent du récit, ou si c’est un retour en arrière, un rêve, un récit dans le récit…',
  'scene.help.sees':
    'Ce que Shiro peut lire de cette section : à chaque message, seulement quand il en a besoin, ou jamais.',
  'scene.help.words': 'Le nombre de mots de la section, en ce moment.',
  'scene.help.target': 'Le nombre de mots que vous visez pour cette section.',
  'scene.help.beat': 'Le temps fort de la structure du livre qui commence dans cette section.',
  'scene.help.format': 'La forme de la section : prose, scénario, théâtre ou poésie.',
  'scene.sync.why':
    'Shiro lit la section et met ce champ à jour pendant que vous écrivez. Modifiez-le et il devient le vôtre.',
  'scene.sync.reading': 'Shiro lit cette section…',
  'scene.sync.stopHere': 'Dans cette section seulement',
  'scene.sync.stopHereHint': 'Les autres sections restent synchronisées.',
  'scene.sync.stopEverywhere': 'Dans toutes les sections',
  'read.readScene': 'Lire la section à voix haute',
  'read.scene': 'Section',
  'read.inChapter': '{chapter} · section {n} sur {total}',
  'read.inBook': 'Le livre · section {n} sur {total}',
  'write.menuGroups.scene': 'Section',
  'write.untitled': 'Section sans titre',
  'write.titleLabel': 'Titre de la section',
  'write.newScene': 'Nouvelle section',
  'write.outlineNew.scene': 'Section',
  'write.new.main.scene': 'Nouvelle section',
  'write.new.aliases.scene': 'nouvelle section, nouvelle scène, new section, new scene',
  'write.upload.marker': 'Ligne de changement de section',
  'write.upload.asScenes': 'Il arrive en sections, dans un chapitre où vous pouvez écrire.',
  'write.firstScene': 'Section 1',
  'write.changedOutside': 'Cette section a changé hors de Shiro et a été rechargée.',
  'write.pickScene': 'Aller à la section',
  'write.snapshotsTaken': 'Instantanés pris de {n} sections.',
  'write.snapshotMany': 'Instantané de {n} sections',
  'write.step.nav': 'Sections avant et après',
  'write.step.prevLabel': 'Section précédente : {title}',
  'write.step.nextLabel': 'Section suivante : {title}',
  'write.step.position': 'Section {at} sur {of}',
  'write.lastScene': 'C’est la dernière section du livre.',
  'write.firstSceneReached': 'C’est la première section du livre.',
  'write.loadFailed':
    'Shiro n’a pas pu ouvrir toute cette section ({got} mots sur {expected}). Elle reste en lecture seule et le fichier n’est pas modifié.',
  'write.conflict.title':
    'Cette section a changé hors de Shiro pendant que vous écriviez. L’enregistrement est en pause.',
  'write.coMerged': 'Des modifications faites ailleurs ont été fusionnées dans cette section.',
  'write.longScene.title':
    'Cette section compte {words} mots, un livre entier : à cette longueur, la frappe ralentit. La diviser en une section par chapitre ? Rien n’est perdu, et un instantané la garde entière.',
  'write.longScene.noChapters':
    'Cette section compte {words} mots, un livre entier : à cette longueur, la frappe ralentit. Commencez chaque chapitre par un titre (# Chapitre un) et Shiro pourra la diviser en une section par chapitre.',
  'write.longScene.split': 'Diviser en {n} sections',
  'write.longScene.done':
    'Divisée en {n} sections, une par chapitre. La section entière est dans ses instantanés.',
  'write.longScene.failed': 'La section n’a pas pu être divisée. Rien n’a changé.',
  'write.saveStatus.hint.paused':
    'Cette section a changé ailleurs. Choisissez la version à garder au-dessus du texte.',
  'write.menu': 'Options de la section',
  'write.noSnapshots': 'Aucun instantané de cette section pour l’instant.',
  'write.merged': '{title} a été fusionnée dans cette section. Son fichier est dans la corbeille.',
  'write.noNextScene': 'Aucune section ne suit celle-ci dans son chapitre.',
  'write.restructureLocked':
    'Cette section est verrouillée. Déverrouillez-la pour la couper ou la fusionner.',
  'write.cloudHistoryHint':
    'Les instantanés de cette section gardés par Shiro Cloud pendant 90 jours.',
  'world.threadsPage.lede':
    'Les mystères, les promesses et les relations que les lecteurs suivent d’un livre à l’autre, avec la section qui ouvre chacun et celle qui le résout. Ils appartiennent à la série : chaque livre les voit.',
  'world.scan.lede':
    'Les nouvelles fiches et les nouveaux faits que Shiro a trouvés dans vos sections, chacun avec sa phrase d’origine. Rien ne change dans le Monde tant que vous n’acceptez pas.',
  'world.scan.ledeAuto':
    'En mode Auto, Shiro ajoute les nouvelles fiches et les nouveaux faits dès qu’il les trouve. Ils sont listés ici pour que vous puissiez les vérifier.',
  'world.scan.scanning': 'Lecture des sections modifiées',
  'world.scan.failed': 'Shiro n’a pas pu lire les sections. Réessayez.',
  'world.rule.hint':
    'Shiro lit les sections qui nomment cette fiche ou un de ses alias, et signale les passages qui l’enfreignent, quand vous le demandez dans Monde, Vérifications.',
  'world.trackers.editHint':
    'L’en-tête nomme ses faits, ses vérifications et ses vues ; le texte en dessous est la consigne avec laquelle Shiro lit chaque section. Un suivi sans consigne garde ce que vous notez à la main.',
  'world.trackers.try': 'Essayer sur cette section',
  'world.trackers.scene': 'Section',
  'world.trackers.nothing': 'Il ne trouve rien dans cette section.',
  'world.continuity.rulesReading': 'Lecture des sections qui les nomment…',
  'world.map.asOf': 'À la section {n} : {title}',
  'world.map.asOfScene': 'à la section {n}',
  'world.map.scenes': '{n} section | {n} sections',
  'world.map.together': '{n} section ensemble | {n} sections ensemble',
  'world.map.focus.showScenes': 'Montrer les sections',
  'world.map.focus.hideScenes': 'Masquer les sections',
  'world.map.time.valueScene': '{where}, section {s} sur {n}',
  'world.map.time.follow': 'Suivre la section que j’écris',
  'world.map.time.marks':
    'Les points marquent les sections où une relation commence, change ou prend fin',
  'world.map.changed.open': 'Ouvrir la section',
  'world.map.suggest.text':
    '{a} et {b} partagent {n} sections mais ne sont pas reliés sur la carte.',
  'world.map.suggest.label': '{n} sections ensemble',
  'world.map.start.intro':
    'Shiro a trouvé ces noms dans vos sections. Cochez ceux qui comptent et ils vont sur la carte.',
  'world.calendarMonths.iso':
    'Les sections du livre sont datées en ISO : les voici sur le calendrier grégorien. Un calendrier du Monde, une fois que le livre y lit ses dates, a ses mois sur sa fiche.',
  'world.calendarMonths.monthScenes':
    '{month}, aucune section | {month}, une section | {month}, {n} sections',
  'world.calendarMonths.days':
    'Une section est datée en jours du récit et n’a pas de jour au calendrier. | {n} sections sont datées en jours du récit et n’ont pas de jour au calendrier.',
  'world.panel.scenes': 'Sections',
  'world.panel.scenesHere':
    'Nommé dans {n} section de ce tome. | Nommé dans {n} sections de ce tome.',
  'world.panel.nothingFound':
    'Rien en attente pour cette fiche. « Analyser pour le Monde » lit les sections modifiées.',
  'world.panel.noChanges':
    'Rien n’évolue pour cette fiche au fil du tome. Sur la page, ⋯ › Change à partir d’une section… sur un champ ajoute une étape.',
  'world.panel.strip.pov': 'Point de vue dans {n} section. | Point de vue dans {n} sections.',
  'world.panel.strip.setHere': 'Lieu de {n} section. | Lieu de {n} sections.',
  'world.panel.strip.named': 'nommé dans {n} section | nommé dans {n} sections',
  'world.panel.strip.cardScenes': '{hits} section sur {total} | {hits} sections sur {total}',
  'world.panel.lines.comments': '{n} ouvert dans ses sections | {n} ouverts dans ses sections',
  'world.panel.tips.scenes': 'Les sections qui nomment cette fiche.',
  'world.panel.tips.changes':
    'Ce qui évolue pour cette fiche au fil du tome, et à partir de quelle section.',
  'world.panel.tips.shiro':
    'Les faits trouvés par Shiro dans vos sections, en attente de votre accord.',
  'world.panel.tips.comments': 'Les commentaires dans les sections qui nomment cette fiche.',
  'world.scenesN': '{n} section | {n} sections',
  'world.asOf.scene': 'Section {n} : {title}',
  'world.changes.fromScene': 'Change à partir d’une section…',
  'world.changes.scene': 'À partir de la section',
  'world.maps.noJourney': 'Aucune section jusqu’ici ne lui donne de lieu.',
  'world.rename.body':
    '{name} est nommé {n} fois dans ce tome. Le remplacer aussi par {to} dans le texte ? Chaque section modifiée est d’abord sauvegardée dans un instantané. | {name} est nommé {n} fois dans ce tome. Le remplacer aussi par {to} dans le texte ? Chaque section modifiée est d’abord sauvegardée dans un instantané.',
  'authorship.panel.here': 'Cette section',
  'authorship.dock.scene': 'Cette section',
  'authorship.replay.lede': 'L’écriture de cette section, rejouée depuis le registre d’auteur.',
  'authorship.replay.empty':
    'Rien d’enregistré pour cette section pour l’instant. Son écriture apparaîtra ici à mesure que vous y travaillez.',
  'authorship.publish.scenes': 'Sections',
  'authorship.publish.noScenes': 'Pas encore de sections.',
  'authorship.publish.reportLede':
    'Une trace de la manière dont ce livre a été écrit, pour vos lecteurs, un éditeur ou un programme de certification humaine : la part de chaque origine, les sessions d’écriture et une empreinte du texte de chaque section. Shiro le signe sur cet appareil.',
  'authorship.publish.matches': '{n} sections sur {of} ont le même texte dans ce livre.',
  'authorship.publish.clearHint':
    'Supprime le registre d’auteur de toutes les sections de ce projet. Le texte reste tel quel.',
  'authorship.publish.clearConfirm':
    'Les origines et l’historique d’écriture de chaque section sont supprimés. Le texte est conservé, et compte désormais comme non enregistré.',
  'authorship.publish.scene': 'Section',
  'authorship.publish.verifyHow':
    'La version JSON de ce rapport porte une signature. Ouvrez-la dans Shiro (Publier, Registre d’auteur), ou lancez shiro verify dessus, pour vérifier qu’elle n’a pas été modifiée. L’empreinte de chaque section est le SHA-256 de son texte brut.',
  'publish.storyTime.hint':
    'Le calendrier dans lequel se lisent les temps du récit. Sans calendrier, les sections prennent des dates ISO (1912-04-14) ou des jours du récit (Jour 3). Partagé avec les coauteurs.',
  'publish.export.sceneBreak': 'Séparateur de section',
  'publish.export.copies.hints.zip':
    'Un zip du dossier Markdown, avec tout ce que garde Shiro : chapitres et sections, notes, {notebook}, le Tableau, l’historique, les commentaires et les réglages. Importer le reprend en entier, ici ou sur un autre ordinateur, et tout éditeur l’ouvre aussi.',
  'publish.export.copies.hints.outline':
    'Chapitres et sections avec mots, état, étiquette et description.',
  'publish.export.design.sceneBreak': 'Entre les sections',
  'publish.export.design.element.break': 'Séparateur de section',
  'publish.translate.estimate':
    '{words} mots à traduire dans {scenes} sections, avec {model}. Environ {cost}.',
  'publish.translate.estimateFree':
    '{words} mots à traduire dans {scenes} sections, avec {model}. Gratuit sur cet ordinateur.',
  'publish.translate.working': 'Traduction en cours, {done} sections sur {total}.',
  'publish.translate.hint':
    'Les paragraphes écrits par Shiro comptent comme texte généré par IA dans cette langue, même réécrits ; le rapport d’usage de l’IA de l’original laisse les traductions de côté. Les sections masquées ne sont jamais envoyées.',
  'publish.translate.view.updateAll': 'Mettre à jour les {n} de la section',
  'publish.translate.view.translateScene': 'Traduire cette section',
  'publish.translate.view.prev': 'Section précédente',
  'publish.translate.view.next': 'Section suivante',
  'publish.translate.view.hidden':
    'Cette section est masquée pour Shiro : écrivez sa traduction vous-même.',
  'publish.translate.view.empty': 'Cette section n’a pas encore de texte.',
  'publish.aiReport.scenes': 'Par section',
  'publish.aiReport.scene': 'Section',
  'publish.ai.lede':
    'Shiro lit chaque section une fois qu’elle se pose et remplit ce que vous n’avez pas rempli : sa description, son point de vue, ses personnages, son lieu et son moment. Chaque valeur garde les mots d’où elle vient. Ces réglages appartiennent à ce projet et se synchronisent avec lui. Vos modèles sont dans IA de Shiro › Modèles.',
  'publish.trash.kinds.scene': 'Section',
  'publish.review.noChapters': 'Ce livre n’a pas encore de chapitre avec des sections.',
  'import.split': 'Découper en sections aux',
  'import.splits.marker': 'Séparateurs de section (* * * ou #)',
  'starts.outline.done':
    'J’ai mis un plan sur le Tableau : {chapters} chapitres et {scenes} sections, en cartes pointillées. Rien n’entre dans le livre tant que vous ne le gardez pas. Dites-moi quoi changer.',
  'ideas.chapter.label': 'Noms pour ce chapitre, d’après ses sections',
  'plugins.board.divider':
    '{title}, {detail}. Glissez-le sur une section, ou appuyez sur Alt avec une flèche, pour changer là où il commence.',
  'plugins.board.changed': '{plugin} a modifié {n} section. | {plugin} a modifié {n} sections.',
  'templates.skipped':
    'Laissé de côté dans la nouvelle section, ce livre n’ayant aucun champ ni aucune intrigue de ce nom : {names}.',
  'templates.project.groups.outline.hint':
    'Ce que contient le classeur et comment les sections se rangent : titres, intrigues, champs, étiquettes et mots-clés.',
  'templates.project.keep.binder':
    'Classeur : titres des parties, chapitres et sections, le modèle propre à chaque chapitre, et les notes par leur titre',
  'templates.project.keep.synopses':
    'Les synopsis et temps forts des sections, comme pistes pour le livre suivant',
  'templates.project.keep.details':
    'La disposition des détails de la section : ses catégories et ce que chacune montre',
  'templates.project.keep.templatesNone':
    'Les choix par défaut de ce livre pour les nouvelles sections, fiches et notes',
  'templates.project.never':
    'Le texte, ce que disent les notes, les commentaires, ce que contiennent les fiches et les valeurs des sections ne sont jamais inclus.',
  'templates.newScene': 'Nouvelle section à partir d’un modèle',
  'templates.folderDefault.menu': 'Les nouvelles sections ici utilisent…',
  'templates.folderDefault.current': 'Les nouvelles sections ici utilisent {name}',
  'templates.folderDefault.currentBook':
    'Les nouvelles sections ici utilisent le modèle par défaut du livre',
  'templates.save.title.scene': 'Enregistrer cette section comme modèle',
  'templates.save.hint.chapter':
    'Les titres de ses sections sont gardés, avec ce que vous cochez de leurs points de vue et de leurs détails. Leur texte, jamais.',
  'templates.save.keep.synopsis': 'Description, comme question pour celle de la section suivante',
  'templates.addFromTemplate.keeps':
    'Vos chapitres, vos sections et votre texte restent tels quels.',
  'templates.addFromTemplate.makes':
    'Ce livre est encore vide : le modèle le crée, ses chapitres et ses sections compris.',
  'templates.addFromTemplate.defaultsHint':
    'Ce qu’utilisent Nouvelle section, Nouvelle fiche et Nouvelle note dans ce livre. Décochez-en un pour le laisser tel quel.',
  'templates.addFromTemplate.defaultTargets.scene': 'Nouvelles sections',
  'templates.settings.intro':
    'Les modèles de chapitre, de section, de fiche et de note que ce livre garde dans son dossier Templates. Ils viennent en premier dans Nouveau chapitre, Nouvelle section, Nouvelle fiche et Nouvelle note, celui par défaut en tête.',
  'templates.settings.kinds.scene': 'Modèles de section',
  'templates.settings.kindOne.scene': 'Section',
  'templates.settings.defaultFor.scene': 'Par défaut pour les nouvelles sections',
  'templates.settings.rowHint':
    'Les modèles de section, de fiche et de note de ce livre, et ceux qu’utilisent Nouvelle section, Nouvelle fiche et Nouvelle note.',
  'templates.editing.hint':
    'Un modèle ne garde aucun texte : les invites d’une section viennent de son modèle de section, dans Réglages › Livre › Modèles.',
  'templates.share.kinds.scene': 'Un modèle de section',
  'templates.chapter.scenes': 'Aucune section. | Une section. | {n} sections.',
  'templates.questions.title.scene': 'Nouvelle section à partir de {name}',
  'templates.questions.scenes': 'Sections',
  'templates.questions.confirm.scene': 'Créer la section',
  'labelMenu.empty':
    'Une étiquette donne sa couleur à la section sur le Tableau. Tapez un nom pour en créer une.',
  'labelMenu.used':
    'Utilisée par {count} section. Elle n’aura plus d’étiquette. | Utilisée par {count} sections. Elles n’auront plus d’étiquette.',
  'values.labelsHint':
    'Des catégories de couleur pour les sections. Renommer ou supprimer une étiquette modifie toutes les sections qui l’utilisent.',
  'values.statusesHint':
    'L’avancement de chaque section, dans l’ordre. Les nouvelles sections commencent au premier statut.',
  'values.keywordsHint':
    'Des repères dont une section peut avoir plusieurs, comme un thème, un motif ou un fil. Renommer ou supprimer un mot-clé modifie toutes les sections qui l’ont.',
  'values.updated': 'Enregistré. {n} section modifiée. | Enregistré. {n} sections modifiées.',
  'values.deleteText.label':
    '{n} section utilise l’étiquette « {name} ». Choisissez-lui une étiquette. | {n} sections utilisent l’étiquette « {name} ». Choisissez-leur une étiquette.',
  'values.deleteText.status':
    '{n} section a le statut « {name} ». Choisissez-lui un statut. | {n} sections ont le statut « {name} ». Choisissez-leur un statut.',
  'values.deleteText.keyword':
    '{n} section a le mot-clé « {name} ». Choisissez-lui un autre mot-clé, ou aucun. | {n} sections ont le mot-clé « {name} ». Choisissez-leur un autre mot-clé, ou aucun.',
  'drag.kind.scene': 'Section',
  'drag.kind.chapter': 'Chapitre · {n} section | Chapitre · {n} sections',
  'drag.lastScene': 'Copié dans {notebook} : {name}. Le livre garde sa dernière section.',
  'notebook.about.people':
    'Personnages ou personnes réelles, et groupes. Point de vue, Dans la section et Mentionnés dans les sections. La carte des relations.',
  'notebook.about.places': 'Les lieux, et le Lieu de chaque section.',
  'notebook.about.timeline':
    'Événements et calendriers, Temps du récit et Cadre dans les sections. Vérifications et suivis.',
  'notebook.offScenes':
    '{n} section a des valeurs pour ses détails. | {n} sections ont des valeurs pour ses détails.',
  'notebook.offClean': 'Désactiver et effacer les valeurs des sections',
  'properties.tabs.scene': 'Sections',
  'fields.defaultOn': 'Activé pour les nouvelles sections',
  'fields.defaultHint':
    'Ce que les nouvelles sections reçoivent. Les sections existantes gardent le leur.',
  'fields.inDetails': 'Afficher dans Détails de la section',
  'fields.hint':
    'Tous les champs qu’une section peut avoir, regroupés comme Détails de la section les montre. Faites glisser un champ pour le déplacer. Le mode Liste montre chaque champ en colonne.',
  'fields.synced': 'Shiro le tient à jour dans chaque section. Cliquez pour arrêter.',
  'fields.unsynced':
    'Pas synchronisé. Cliquez pour que Shiro le tienne à jour dans chaque section.',
  'fields.hide': 'Masquer dans Détails de la section',
  'fields.list': 'Détails de la section',
  'fields.deleteText':
    '{n} section a une valeur pour {name}. Supprimer le champ la retire de cette section. | {n} sections ont une valeur pour {name}. Supprimer le champ la retire de ces sections.',
  'fields.deleteChoice':
    '{n} section a {name} pour {field}. Elle n’en aura plus. | {n} sections ont {name} pour {field}. Elles n’en auront plus.',
  'fields.filterLabel': 'Filtrer par champs de section',
  'fields.filledBy': 'Rempli par Shiro quand chaque section se pose',
  'fields.question': 'À quelle question Shiro répond-il pour {name} dans chaque section ?',
  'fields.filledOn': 'Shiro remplit {name} quand chaque section se pose',
  'settings.notifications.peopleHints.takes':
    'Une alternative d’une section faite par un agent, sous Dans votre livre.',
  'settings.editor.viewHint':
    'Tout le livre d’un seul tenant, ou une section à la fois. Un livre peut choisir le sien dans Publier, sous Écriture.',
  'settings.editor.viewValues.scene': 'Une section',
  'settings.editor.focusAnywhereHint':
    'Défilement machine à écrire et atténuation dans la section et la vue continue aussi.',
  'settings.editor.continueHint': 'Proposer Continuer en fin de section',
  'settings.editor.liveCountHint':
    'Les mots de la section, de la sélection, du chapitre et du livre, et l’objectif de la section.',
  'settings.actions.builtin.draft-notes.hint':
    'Prépare chaque section d’un premier jet et tient le fil du livre',
  'settings.actions.builtin.suggested-scenes.title': 'Sections suggérées',
  'settings.actions.builtin.suggested-scenes.hint': 'Les sections qui manquent peut-être au plan',
  'settings.actions.builtin.reading.title': 'Lecture des sections',
  'settings.actions.builtin.reading.hint': 'Remplit les détails de chaque section une fois posée',
  'settings.actions.drawer.wholeScene': 'Une section entière utilise {model}.',
  'settings.actions.runOn.settle': 'Quand une section se pose',
  'settings.actions.readsValues.scene': 'La section',
  'settings.actions.resultValues.data': 'Des données de section',
  'settings.actions.toValues.fields': 'Les champs de la section',
  'settings.shortcuts.keepGhostAlternative':
    'Garder le texte de Shiro comme alternative de la section',
  'settings.shortcuts.find': 'Rechercher dans la section',
  'settings.shortcuts.findReplace': 'Rechercher et remplacer dans la section',
  'settings.shortcuts.nextScene': 'Section suivante',
  'settings.shortcuts.previousScene': 'Section précédente',
  'settings.shortcuts.print': 'Imprimer la section',
  'settings.shortcuts.tabFind': 'Aller à une section, une note ou une fiche',
  'settings.skills.learn.intro':
    'Shiro lit des sections que vous avez écrites et en tire une compétence de voix : vocabulaire, rythme, point de vue et temps, dialogue, et les mots que vous n’employez jamais. Écrire et Réécrire la suivent, et Dérive de la voix y compare vos sections. Vous pouvez la modifier avant de l’enregistrer.',
  'settings.skills.learn.bookHint': 'Utilisée dans chaque section qui n’a pas de voix à elle.',
  'settings.skills.learn.povHint':
    'Utilisée seulement dans les sections du point de vue de {name}, à la place de la voix du livre.',
  'settings.skills.learn.noScenes':
    'Aucune section avec du texte. Collez ou importez un texte ci-dessous.',
  'settings.skills.learn.cap': 'Shiro lit jusqu’à {n} mots, une part de chaque section.',
  'settings.skills.learn.learning': 'Lecture de vos sections',
  'settings.skills.learn.empty':
    'Plus rien à apprendre. Choisissez des sections écrites par vous, ou ajoutez du texte.',
  'settings.skills.editor.povHint':
    'Personnages de point de vue, séparés par des virgules. Leurs sections utilisent cette voix au lieu de celle du livre.',
  'settings.skills.editor.measured':
    'Mesurée sur {n} de vos mots. Dérive de la voix compare les sections à ces mesures.',
  'settings.plugins.templateKinds.template-scenes': 'Sections',
  'settings.ai.tasks.analysis': 'Remplir les détails des sections en arrière-plan',
  'settings.ai.tasks.analysisHint':
    'Lit chaque section quand vous arrêtez d’écrire et remplit les champs vides : description, point de vue, lieu, moment.',
  'settings.ai.tasks.meaningHint':
    'Lit chaque section une fois, puis seulement ce qui change, pour que ⌘K et Shiro retrouvent les passages par le sens.',
  'analysis.on.settle': 'Quand une section se pose',
  'analysis.reread.ask':
    'Votre analyseur {name} a changé. Relire la section ? Environ {words} mots. | Votre analyseur {name} a changé. Relire les {n} sections ? Environ {words} mots.',
  'analysis.clear.done': 'Effacé. Les sections sont relues à mesure qu’elles changent.',
  'analysis.sign.many': 'Lecture de {n} sections',
  'analysis.sign.offline':
    'Une section attend que vous soyez en ligne | {n} sections attendent que vous soyez en ligne',
  'analysis.sign.why': 'Pour garder le tiroir de la section à jour avec le texte.',
  'analysis.sign.stopped': 'Lecture arrêtée. Les sections sont relues quand elles changent.',
  'inline.length.scene': 'La fin de la section',
  'inline.length.scenes': 'Les sections suivantes',
  'inline.noBeats': 'Cette section n’a pas encore de temps forts.',
  'inline.alternativeHint': 'Garder comme alternative de la section ; le livre reste tel quel',
  'inline.scopes.scene': 'Cette section',
  'inline.followBeats': 'Suivre les temps forts de la section',
  'inline.notice.proposed':
    'Shiro le lit autrement. Sa lecture attend dans les détails de la section. | Shiro lit {n} champs autrement. Ses lectures attendent dans les détails de la section.',
  'inline.next.title': 'Écrire les sections suivantes',
  'inline.next.hint':
    'Shiro rédige les sections vides qui ont une description ou des temps forts ; les {n} suivantes sont cochées, et vous pouvez en cocher d’autres. Chaque brouillon attend dans sa section que vous l’acceptiez.',
  'inline.next.none':
    'Aucune section vide avec une description ou des temps forts ne suit celle-ci.',
  'inline.next.start': 'Écrire 1 section | Écrire {n} sections',
  'inline.next.state.running': 'Écriture de {total} sections · {n} sur {total}',
  'inline.next.state.done':
    '{done} brouillons sur {total} écrits. Ouvrez une section pour lire son brouillon.',
  'inline.next.state.doneFailed':
    '{done} brouillons sur {total} écrits ; 1 section n’a pas pu être écrite. Ouvrez une section pour lire son brouillon. | {done} brouillons sur {total} écrits ; {n} sections n’ont pas pu être écrites. Ouvrez une section pour lire son brouillon.',
  'scenePlan.step.hint':
    'Une étape de {name}. Une étape appartient à une seule section : la choisir ici la retire de toute autre.',
  'scenePlan.step.at': 'Cette section : à {pc} %',
  'scenePlan.step.add': 'Faire de cette section une étape de {name}',
  'scenePlan.step.off': 'La retirer de cette section',
  'scenePlan.aimPrompt': 'Que doit faire cette section ?',
  'scenePlan.newTip': 'Un conseil pour cette section',
  'beatsCard.hint': 'Un point clé par ligne. Shiro coche chacun dès que la section le porte.',
  'beatsCard.structure': 'Structure de section',
  'notes.pin': 'Épingler à côté de la section',
  'notes.linkScene': 'Lier à cette section',
  'notes.unlinkScene': 'Délier de cette section',
  'notes.linkSearch': 'Chercher une section ou une fiche',
  'notes.linkedScene': 'Cette section',
  'notes.quickAdd': 'Ajouter une note à cette section',
  'notes.added': '{title} ajoutée à cette section.',
  'links.scene': 'Section',
  'bookmarks.empty':
    'Aucun favori pour l’instant. Ajoutez une section, une note ou une fiche depuis son en-tête.',
  'bookmarks.scene': 'Section',
  'here.nobody': 'Personne n’est encore dans cette section. Ajoutez-les à ses personnages.',
  'here.card': 'Ce que {name} sait, à cette section',
  'here.noChanges': 'Aucun fait ne change dans cette section.',
  'here.noFindings': 'Rien à signaler dans cette section.',
  'projectSnapshots.hint':
    'Shiro Cloud garde le projet entier tel qu’il était chaque heure et chaque jour. Choisissez un jour pour tout y ramener : sections, notes, Monde, fichiers et réglages. Un compte gratuit remonte jusqu’à hier, Shiro Cloud jusqu’à 90 jours.',
  'projectSnapshots.hintStore':
    'Shiro Cloud garde le projet entier tel qu’il était chaque heure et chaque jour. Choisissez un jour pour tout y ramener : sections, notes, Monde, fichiers et réglages.',
  'projectSnapshots.confirmMessage':
    'Chaque section, note, fiche et fichier revient tel qu’il était, sur chaque appareil. Ce qui a été ajouté depuis va à la corbeille, et le projet tel qu’il est maintenant est gardé, pour pouvoir y revenir.',
  'versions.outlineLede':
    'Chaque changement du plan, du plus récent au plus ancien. Annulez-en un : ce qui a suivi reste. Les changements du texte sont dans l’Historique de chaque section.',
  'bookPage.cast.scenes': 'Une section | {n} sections',
  'scenePage.showScene': 'Revenir à {name}, la section au curseur',
  'scenePage.sceneTab': 'Section',
  'scenePage.alternativesScenes':
    'Une section avec des alternatives | {n} sections avec des alternatives',
  'scenePage.scene': 'Cette section',
  'scenePage.tips.note': 'Ses détails et les sections auxquelles elle est liée.',
  'scenePage.tips.findings': 'Les marques et ce que Shiro a trouvé dans cette section.',
  'scenePage.tips.versions': 'Le texte précédent de cette section, et chacun de ses changements.',
  'scenePage.tips.alternatives':
    'D’autres variantes de cette section, toutes gardées. Une seule est dans le livre.',
  'scenePage.tips.structure':
    'La structure du livre, ses actes et les sections qui portent chaque temps fort.',
  'scenePage.tips.cast':
    'Les personnages et les lieux du Monde, selon le nombre de sections qui les nomment.',
  'agentNews.changed': '{by} a changé cette section',
  'agentNews.changedWords': '{by} a changé cette section : {words} mots',
  'agentNews.board.changed': '{by} : {n} section modifiée | {by} : {n} sections modifiées',
  'alternatives.hint':
    'Des variantes de cette section, toutes gardées. Celle du livre est compilée et comptée ; ouvrez-en une autre pour y écrire.',
  'alternatives.empty':
    'Essayez une variante de cette section, un autre point de vue ou une autre fin, sans perdre celle-ci.',
  'alternatives.overview':
    'Les sections qui ont des alternatives, et celle que chacune a dans le livre.',
  'alternatives.noneHere': 'Aucune section ici n’a encore d’alternative.',
  'alternatives.proposeHint':
    'Vous suggérez dans cette section : la nouvelle alternative part au propriétaire comme proposition.',
  'alternatives.settleText': 'La section revient à un seul texte : celui-ci, dans le livre.',
  'alternatives.taken': 'Cette section a déjà une alternative de ce nom.',
  'alternatives.limit':
    'Une section garde au plus {n} alternatives. Gardez-en une ou supprimez-en une d’abord.',
  'alternatives.notAllowed':
    'Votre rôle ne vous permet pas de changer les alternatives de cette section.',
  'alternatives.compile.option': '{name}, une section | {name}, {n} sections',
  'alternatives.compile.label': 'Alternatives des sections',
  'alternatives.compile.inBook': 'Celle du livre, pour chaque section',
  'alternatives.compile.hint':
    'Les sections qui n’en ont pas de ce nom prennent celle du livre. Pour une autre édition ou un exemplaire de lecture.',
  'alternatives.compile.none': 'Aucune section n’a encore d’alternative.',
  'beside.noAlternativeText':
    'Cette section n’a que le texte du livre. Le volet montre l’alternative suivante dès que vous arrivez à une section qui en a une.',
  'beside.keepThis': 'Garder cette section à côté',
  'beside.search': 'Chercher une section, une note, une fiche ou un fichier',
  'beside.groups.scenes': 'Sections',
  'beside.kinds.scene': 'Section',
  'beside.editedThere': 'Lecture seule : le texte montre aussi cette section',
  'itemMenu.newSceneHere': 'Nouvelle section dans ce chapitre',
  'itemMenu.renameScene': 'Renommer la section',
  'itemMenu.scenes': '{n} section | {n} sections',
  'itemMenu.trashScenes': 'Mettre {n} section à la corbeille | Mettre {n} sections à la corbeille',
  'itemMenu.trashed': '{n} sections mises à la corbeille.',
  'tabs.search': 'Chercher une section, une note ou une fiche, ou en créer une',
  'tabs.groups.scenes': 'Sections',
  'tabs.kindScene': 'Section',
  'live.settingHint':
    'Chaque section ouverte montre la frappe des autres au fil de l’écriture, et la vôtre chez eux. Désactivée : les modifications arrivent à l’enregistrement d’une section.',
  'continuous.scene': 'Section',
  'continuous.thisSceneAlone': 'Cette section seule',
  'continuous.scenes': '{n} section | {n} sections',
  'continuous.empty': 'Pas encore de sections ici.',
  'continuous.locked': 'Une section est verrouillée ici, ce texte est donc en lecture seule.',
  'continuous.blocked':
    'Une modification ne peut pas passer d’une section à la suivante. Sélectionnez dans une seule section.',
  'continuous.changedOutside': 'Des sections ont changé hors de Shiro et ont été rechargées.',
  'continuous.someReadOnly':
    'Certaines sections sont en lecture seule ici, les autres se modifient.',
  'continuous.loadFailed':
    'Shiro n’a pas pu ouvrir toute une section de cette vue. Elle reste en lecture seule et le fichier n’est pas modifié. | Shiro n’a pas pu ouvrir toutes les sections de cette vue ({n}). Elle reste en lecture seule et les fichiers ne sont pas modifiés.',
  'slash.groups.scene': 'Section et chapitre',
  'slash.commands.rest-of-scene.title': 'La fin de la section',
  'slash.commands.rest-of-scene.description':
    'Écrit jusqu’à la fin de la section, temps fort par temps fort.',
  'slash.commands.next-scenes.title': 'Les sections suivantes',
  'slash.commands.next-scenes.description':
    'Rédige les sections vides qui suivent, d’après leur description et leurs temps forts.',
  'slash.commands.new-scene.title': 'Nouvelle section',
  'slash.commands.new-scene.description': 'Commence une section après celle-ci.',
  'slash.commands.split-scene.title': 'Couper la section ici',
  'slash.commands.split-scene.description':
    'Déplace le texte après le curseur dans une nouvelle section.',
  'slash.commands.merge-scene.title': 'Fusionner avec la section suivante',
  'slash.commands.merge-scene.description': 'Joint à celle-ci la section suivante du chapitre.',
  'slash.commands.new-chapter.description':
    'Commence un chapitre après celui-ci, avec une première section.',
  'slash.commands.section-break.description':
    'Une pause dans la section, pour un saut dans le temps ou l’espace.',
  'slash.commands.snapshot.description': 'Garde une copie de la section telle qu’elle est.',
  'slash.commands.scene-index.title': 'Dans cette section',
  'slash.commands.snapshot-view.description':
    'Un instantané nommé de chaque section affichée, à comparer ou à restaurer.',
  'slash.commands.fix-typography.description':
    'Guillemets, tirets, points de suspension et espaces, dans la sélection ou la section.',
  'prose.rules.overused':
    'Des mots bien plus fréquents ici que dans le reste du livre, comparés à toutes les sections du projet.',
  'revise.list.everyScene': 'toutes les sections ({n})',
  'revise.list.keepsCopy': 'Garde d’abord une copie de chaque section.',
  'revise.clearConfirm':
    'Effacer les couleurs et le texte supprimé de la {name} dans toutes les sections ? Le texte reste tel quel.',
  'revise.cleared':
    'Couleurs de la {name} effacées dans 1 section. | Couleurs de la {name} effacées dans {n} sections.',
  'revise.panel.doneNext': 'Terminé, section suivante',
  'revise.panel.next': 'Section suivante',
  'revise.panel.allDone': 'Toutes les sections de cette passe sont terminées.',
  'revise.panel.progress': '{done} sur {total} sections terminées',
  'revise.panel.checklist': 'Dans cette section',
  'revise.panel.noScene': 'Ouvrez une section pour cocher ses vérifications.',
  'revise.panel.notInPass': 'Cette section ne fait pas partie de la {name}.',
  'revise.panel.step': 'Cette section dans la passe',
  'revise.panel.tasks': 'Tâches de cette section',
  'revise.panel.removeConfirm':
    'Supprimer la {name} ? Ses couleurs et l’étape de chaque section partent aussi. Le texte reste.',
  'revise.panel.emptyText':
    'Une passe est une lecture ciblée du livre : structure, sections, style, relecture. Chacune a ses vérifications et sa couleur, et ce que vous y changez prend cette couleur.',
  'revise.start.scope': 'Quelles sections',
  'revise.start.scopeAll': 'Toutes les sections ({n})',
  'revise.start.checklist': 'À vérifier dans chaque section',
  'revise.start.sentenceLevel':
    'Me demander avant que Shiro déplace, fusionne ou réécrive toute une section',
  'revise.start.snapshot':
    'Garder d’abord une copie de chaque section, pour comparer ou revenir en arrière',
  'revise.board.through.scene':
    '{done} sur {total} section terminée | {done} sur {total} sections terminées',
  'revise.starters.check': 'Vérifier cette section avec la liste de la {name}',
  'rhythm.notice.hour.body':
    '**Choisissez l’heure où vous écrivez d’habitude**. Un jour d’écriture où rien n’a encore compté, ==Shiro vous envoie alors une notification==, avec la section où vous en étiez.',
  'tour.board.cards.text':
    'Chaque colonne est un chapitre, chaque carte une section. Déplacez une carte, le texte suit.',
  'tour.board.drawer.text':
    'Le panneau latéral montre ce que vous choisissez : détails, notes et historique d’une section.',
  'tour.write.outline.text':
    'Chapitres et sections. Cliquez pour y aller, glissez pour réordonner, passez du livre entier à une section.',
  'tour.write.drawer.text':
    'Ce qui appartient à la section où vous êtes : détails, notes, commentaires, historique et instantanés.',
  'tips.list.palette.body':
    '{keys} retrouve tout : livres, sections, fiches, commandes et aide.\nTapez quelques lettres de ce que vous cherchez et appuyez sur Entrée. ==Inutile de savoir où cela se trouve.==',
  'tips.list.trash.body':
    'Une section ou une fiche supprimée ==attend 30 jours== dans la corbeille du livre, dans **Publier**.\nOuvrez la corbeille pour relire ce que vous avez coupé, ou le remettre.',
  'tips.list.lenses.body':
    'Tableau, Écrire, le carnet et Publier : ==le même livre, vu de quatre façons==.\n**Un changement dans l’un se voit dans les autres** : déplacez une carte du Tableau et sa section bouge dans Écrire.',
  'tips.list.cards.title': 'Ouvrir une section depuis sa carte',
  'tips.list.cards.body':
    '**Double-cliquez une carte** du Tableau pour ==ouvrir sa section dans Écrire==.\nLe Tableau montre la forme du livre, Écrire garde les mots. Passez de l’un à l’autre aussi souvent que vous voulez.',
  'tips.list.snapshot.body':
    'Avant un grand changement, ==prenez un instantané== de la section où vous êtes avec {keys}, et nommez-le, par exemple « *avant la réécriture* ».\nSi le changement ne marche pas, **l’instantané est toujours là**, dans l’historique de la section, pour revenir en arrière.',
  'tips.list.find.body':
    '{keys} cherche dans la section où vous êtes, ou dans **tout le livre**.\n{replaceKeys} ouvre le remplacement, pour ==changer un nom ou une phrase partout d’un coup==.',
  'tips.list.inbox.body':
    'La **boîte de réception**, à gauche, ==garde une idée avant qu’elle trouve sa place==.\nNotez-la et revenez à la section. Vous trierez la boîte plus tard, en planifiant.',
  'tips.list.drawer.title': 'Le tiroir suit votre section',
  'tips.list.drawer.body':
    'Le tiroir ==suit la section où vous êtes== : détails, notes, commentaires et historique.\nPassez à une autre section et il change avec vous.',
  'tips.list.board.title': 'Déplacer une section en déplaçant sa carte',
  'tips.list.board.body':
    '==Glissez une carte pour déplacer sa section==. Son texte suit dans Écrire.\n**Rien n’est copié ni perdu** : c’est la même section, à une nouvelle place.',
  'library.kinds.scene': 'Sections',
  'library.kindOf.scene': 'Section',
  'library.left.scenes': 'Une section pas finale | {n} sections pas finales',
  'itemMenu.chapterTrashedScenes':
    '« {title} » et sa section mis à la corbeille. | « {title} » et ses {n} sections mis à la corbeille.',
  'review.keptMany': '{n} section gardée | {n} sections gardées',
  'board.chosenBar.count': 'Une section | {n} sections',
  'board.chosenBar.statusSet':
    'Une section est maintenant « {status} ». | {n} sections sont maintenant « {status} ».',
  'board.chosenBar.labelSet':
    'Une section porte maintenant l’étiquette {label}. | {n} sections portent maintenant l’étiquette {label}.',
  'board.chosenBar.labelCleared':
    'Une section n’a plus d’étiquette. | {n} sections n’ont plus d’étiquette.',
  'revise.how.revise': 'Section par section. Ce que vous changez prend la couleur de la passe.',
  'revise.readStep.done':
    'Lecture finie · réviser {n} section | Lecture finie · réviser {n} sections',
  'revise.readStep.doneAll':
    'ou réviser toutes les sections de la passe ({n}) | ou réviser toutes les sections de la passe ({n})',
  'revise.readStep.doneNothing':
    'Lecture finie · réviser la section ({n}) | Lecture finie · réviser toutes les sections ({n})',
  'revise.readStep.narrowed':
    'Vous révisez la section marquée ({n}). | Vous révisez les {n} sections marquées.',
  'revise.readStep.widen': 'Réviser toutes les sections ({n}) | Réviser toutes les sections ({n})',
  'revise.finish.title': 'La {name} a fait le tour des sections',
  'revise.list.inScene': 'Dans chaque section',
  'revise.list.flow.directHint': 'Chaque section de la passe, une à une, en Révision.',
  'revise.list.summary.copy.read':
    'Shiro garde d’abord une copie de la section ({n}), puis Écrire passe en Lecture. | Shiro garde d’abord une copie des {n} sections, puis Écrire passe en Lecture.',
  'revise.list.summary.copy.revise':
    'Shiro garde d’abord une copie de la section ({n}), puis Écrire passe en Révision. | Shiro garde d’abord une copie des {n} sections, puis Écrire passe en Révision.',
  'revise.start.bookChecksHint':
    'Ce qu’aucune section seule ne peut cocher, comme « Le milieu fait basculer l’histoire ».',
  'settings.actions.builtin.pass-checks.hint': 'Répond aux points d’une passe dans une section',
  'revise.ask.asking': 'Shiro lit la section…',
  'report.plan.lead':
    'Les passes que ce rapport demande, dans l’ordre des éditeurs, la structure d’abord, les phrases à la fin. Chacune ne couvre que les sections de ses constats, qui vont dans la liste de travail avec elle.',
  'report.plan.scenes': '{n} section | {n} sections',
  'write.step.new': 'Nouvelle section, chapitre ou partie',
  'write.step.newScene': 'Nouvelle section',
  'write.step.fromTemplate': 'Nouvelle section à partir d’un modèle',
  'write.step.breakMade': 'Nouvelle section à partir de la coupure.',
  'settings.shortcuts.splitHere': 'Couper la section au curseur',
  'slash.commands.start-chapter.description':
    'Cette section et les suivantes de son chapitre ouvrent un nouveau chapitre.',
  'start.beatsPage.line':
    'Votre plan est dans le livre. Shiro prévoit les points clés de chaque section d’après ce qu’elle aborde. Cliquez sur un point clé pour le changer, Alt avec les flèches pour le déplacer ou utilisez l’ensō près du titre d’une section pour la revoir.',
  'start.beatsPage.failed': 'Shiro s’est arrêté sur une section',
  'start.beatsPage.left': '1 section sans points clés | {n} sections sans points clés',
  'start.beatsPage.someFailed':
    '1 section n’a pas pu être prévue | {n} sections n’ont pas pu être prévues',
  'start.beatsPage.noSynopsis':
    'Points clés prévus · 1 section n’a pas de synopsis d’où partir | Points clés prévus · {n} sections n’ont pas de synopsis d’où partir',
  'start.beatsPage.why': 'Shiro n’a pas pu prévoir ces sections.',
  'start.beatsPage.ask':
    '1 section n’a pas encore de points clés. Écrire le premier jet quand même ? | {n} sections n’ont pas encore de points clés. Écrire le premier jet quand même ?',
  'start.beatsPage.againFailed': 'Shiro n’a pas pu prévoir cette section à nouveau.',
  'start.beatsPage.contents': 'Sections',
  // A book of sections plans key points, not beats (docs/start-with-ai, "Beats").
  'start.steps.beats': 'Points clés',
  'start.flow.stage.beats': 'Points clés',
  'start.strip.filling': 'Points clés : {done} sur {total}',
  'start.beatsPage.again': 'Prévoir à nouveau les points clés de {title}',
  'start.beatsPage.fill': 'Prévoir les points clés',
  'start.beatsPage.sceneFailed': 'Shiro n’a pas pu prévoir cette section.',
  'start.beatsPage.done': 'Points clés prévus',
  'start.beatsPage.planning': 'Shiro prévoit les points clés…',
  'start.beatsPage.kicker': 'Avec l’IA · Les points clés',
  'beatsCard.add': 'Ajouter un point clé',
  'beatsCard.replan': 'Proposer à nouveau les points clés',
  'beatsCard.plan': 'Proposer les points clés',
  'beatsCard.options': 'Options des points clés',
  'beatsCard.goTo': 'Aller au point clé {n} dans le texte',
  'beatsCard.first': 'Qu’est-ce qui vient d’abord ?',
  'beatsCard.slot': 'Point clé {n} : {name}',
  'beatsCard.beat': 'Point clé {n}',
  'beatsCard.title': 'Points clés',
  'start.draftPage.line':
    'Shiro écrit chaque section d’après ses temps forts, l’une après l’autre, en tenant le fil du livre (où en est chacun, ce qu’il sait, ce qui reste ouvert) et en relisant chaque chapitre une fois écrit. Chaque section entre dans le livre à mesure que Shiro l’écrit, dans Écrire, où vous pouvez lire et commenter : une seule modification de Shiro, que l’historique peut annuler.',
  'start.flow.stageLine.outline':
    'Les chapitres et les sections, à façonner avec Shiro en commentaires.',
  'start.flow.stageLine.beats': 'Ce qui se passe dans chaque section, pas à pas.',
  'start.flow.stageLine.draft':
    'Chaque section écrite à partir de ses temps forts, prête dans Écrire.',
  'start.flow.scene': 'Section {n} sur {total}',
  'start.guide.beats':
    'Votre plan est dans le livre. Je prépare maintenant les temps forts de chaque section : ce qui s’y passe, pas à pas. Modifiez-les sur la feuille.',
  'start.guide.draft':
    'Les temps forts sont posés. J’écris le premier jet, section par section, à partir d’eux. Je m’arrêterai après le premier chapitre pour que vous me disiez ce que vous en pensez.',
  'start.guide.taste':
    'Le premier chapitre est écrit. Comment se lit-il\u00a0? Commentez des mots, ou tout le chapitre avec le bouton en bas, j’en ferai des règles pour toutes les sections suivantes.',
  'start.draftPage.progress': 'Écriture du premier jet : {done} sur {total} sections',
  'start.draftPage.failed': 'Shiro s’est arrêté sur une section',
  'start.draftPage.left': '1 section sans premier jet | {n} sections sans premier jet',
  'start.why.notApplied': 'Le texte n’a pas pu entrer dans la section.',
  'start.draftPage.someFailed':
    '1 section n’a pas pu être écrite | {n} sections n’ont pas pu être écrites',
  'start.draftPage.why': 'Shiro n’a pas pu écrire ces sections.',
  'start.draftPage.reading': 'Lecture du livre jusqu’ici',
  'start.draftPage.notesOff':
    'Shiro n’a pas pu prendre ses notes sur le livre jusqu’ici, il a donc cessé d’essayer pour ce premier jet. Les sections continuent d’après leur plan.',
  'start.stop.taste.sub':
    'Commentez des mots, ou tout le chapitre : j’en fais des règles pour chaque section qui suit.',
  'start.stop.left': '1 section attend | {n} sections attendent',
  'start.ledger.intro':
    'Ce que Shiro a noté après chaque section écrite, et ce dont chaque section suivante part. Changez une ligne et les sections suivantes la suivent.',
  'start.ledger.empty': 'Shiro note ici le livre à mesure qu’il écrit chaque section.',
  'start.ledger.voiceHint':
    'Chaque section garde le rythme et le ton de ce passage : votre propre texte quand le livre en a, sinon la première section écrite par Shiro. Collez un passage à vous pour la changer.',
  'start.ledger.add.facts': 'Un détail qu’aucune section ne doit contredire',
  'start.plan.size': 'Environ {words} mots en 1 section | Environ {words} mots en {n} sections',
  'start.ledger.payoffsHint':
    'Ce que le premier jet sème tôt et récolte plus tard, chacun lié à un temps fort. Changez une ligne et les sections pas encore écrites la suivent.',
  'start.ledger.nothing':
    'Rien de semé pour l’instant : Shiro le planifie avant la première section qu’il écrit.',
  'japanese.site.scene': 'Cette section',
  'offline.sync.scenes': '{n} section | {n} sections',
  'shareScene.menu': 'Partager cette section…',
  'shareScene.hint':
    'Toute personne qui a le lien lit cette section dans son navigateur, sans compte. Ses commentaires arrivent dans le panneau Shiro, sur le passage.',
  'shareScene.needsPlan':
    'Le lien vers une section est hébergé par Shiro Cloud, avec une offre payante.',
  'shareScene.tooLarge':
    'C’est beaucoup de texte pour un seul lien. Coupez la section et partagez-en une partie.',
} satisfies Record<string, string>
