// What the interface says in a book whose scenes are sections (Settings › Book › Names, `bookNames`
// in core), key by key: each string here stands in for the one at that key while such a book is
// open (`setSceneWord` in messages.ts). Only strings that name scenes are here; test/i18n-sections.test.ts holds
// that every new one is.

export default {
  'start.outlineRated.one':
    'I also rated each section for {name}, from 1 to 10, so you can see how it rises and falls across the book. Ask me to drop it if you don’t need it.',
  'start.outlineRated.two':
    'I also rated each section for {a} and for {b}, from 1 to 10, so you can see how they rise and fall across the book. Ask me to drop either if you don’t need it.',
  'shell.closeBlocked.body':
    'Shiro could not save them and keeps trying. Close again to close anyway: a recovery copy is kept, and they come back when you open the section.',
  'shiro.start.outlined': '{n} sections outlined · {m} written',
  'shiro.start.barProse': '{n} of {total} sections have prose',
  'start.voice.keepingCount': 'Putting the outline in the book: {done} of {total} sections',
  'shiro.start.barPass': '{n} of {total} sections done in this pass',
  'shiro.addContext': 'Add context: a section, an entry, a note',
  'shiro.mention': 'Mention a section or an entry',
  'shiro.voice.sortPrompt':
    'Sort what I just said into the book: outline items for the sections and the plot, World entries for the people, places and things I described, and one note for the rest. Then tell me briefly what went where.',
  'shiro.changes.check.tenses': 'The section is in the {scene}, this is in the {edit}',
  'shiro.changes.created': 'New section',
  'shiro.changes.fields': 'Section fields',
  'shiro.cards.addScenes': 'Add the section | Add the {n} sections',
  'shiro.kinds.scene': 'Section',
  'count.first.why':
    'Every word you add counts, typed or pasted, in any of your own books. Imported books, the samples and Shiro’s words don’t, so this can be lower than the section’s count.',
  'count.target': 'Progress to the section’s target',
  'suggestions.none': 'No suggestions in this section.',
  'sceneIndex.label': 'In this section',
  'cleanImages.hint':
    'Nothing in the project uses these images any more: no section, note, World entry, snapshot or earlier draft. Tick the ones to move to the trash.',
  'comments.removedScene': 'A removed section',
  'palette.readScene': 'Read section aloud',
  'settings.privacy.spotlightHint':
    'Your sections and characters appear when you search your iPhone or iPad. They are kept on this device only.',
  'palette.phonePlaceholder': 'Find a section, a name, a note',
  'palette.placeholderScope.scenes': 'Search sections and notes',
  'palette.replaceHint':
    'Opens the project’s find and replace with these words, to change them in every section that holds them.',
  'palette.askHint':
    'Starts a new conversation with this question, with the sections found above attached.',
  'palette.category.scene': 'Section',
  'palette.scenes': 'Sections and notes',
  'palette.newScene': 'New section',
  'palette.splitScene': 'Split section at the caret',
  'palette.mergeScene': 'Merge with next section',
  'palette.trashScene': 'Move section to trash',
  'inspect.docs.title': 'Sections and notes sent',
  'replace.scopes.scene': 'This section',
  'replace.replaced':
    '{n} match replaced. The section has a snapshot from just before. | {n} matches replaced. Each changed section has a snapshot from just before.',
  'replace.skippedLocked':
    'One locked section was left as it is. | {n} locked sections were left as they are.',
  'inbox.to.scene': 'New section in',
  'inbox.filed.scene': 'Filed as the section “{title}”.',
  'history.scenes': '{n} section | {n} sections',
  'progress.partEmpty': '{percent}%, {n} section empty | {percent}%, {n} sections empty',
  'progress.shareHint':
    'Its share of {part}: {words} words over {n} section. Set the section’s own target in its drawer. | Its share of {part}: {words} words over {n} sections. Set the section’s own target in its drawer.',
  'progress.aimLabel': '{words} of the {aim} words this section aims for',
  'sprint.onScene': 'Sprint on this section, {minutes} min',
  'sprint.noteHint':
    'Where you stopped, what comes next. It shows when you open this section again.',
  'sprint.onSceneLeft': 'Sprint on this section, {minutes} min, {n} words to go',
  'whiteboard.scenes': 'Sections and notes',
  'whiteboard.empty':
    'An empty whiteboard. Add notes, sections, entries and images, draw arrows between them, then commit the order to the manuscript.',
  'whiteboard.everyScene': 'Lay out every section',
  'whiteboard.makeScene': 'Make this a section',
  'whiteboard.madeScene': '{title} is now a section in {chapter}.',
  'whiteboard.sceneCardAt': '{title}, section {n} of chapter {chapter}. {synopsis}',
  'whiteboard.sceneCardLoose': '{title}, section {n}. {synopsis}',
  'whiteboard.positionLoose': 'Section {n}',
  'whiteboard.missingScenes':
    '{n} section is not on the whiteboard. | {n} sections are not on the whiteboard.',
  'whiteboard.sceneTitle': 'Section title',
  'whiteboard.sceneCreate': 'Make the section',
  'whiteboard.sceneCard': '{title}, section. {synopsis}',
  'whiteboard.picker.docs': 'Add sections and notes',
  'whiteboard.commitView.intro':
    'Section cards set the order of their sections in the book. A group named after a chapter sends its sections to the start of that chapter, and a group with a new name becomes a new chapter. Sections not on the whiteboard stay where they are.',
  'whiteboard.commitView.moves': '{n} section moves. | {n} sections move.',
  'whiteboard.commitView.noScenes': 'There are no section cards on the whiteboard yet.',
  'whiteboard.commitView.done':
    'Manuscript order updated: {n} section moved. | Manuscript order updated: {n} sections moved.',
  'board.start.blankText': 'One chapter and one section. Plan as you go.',
  'board.start.shiroText': 'Say what the book is about. Shiro suggests chapters and sections.',
  'board.outline.scenes': '{n} section | {n} sections',
  'board.splitAtBreak': 'Split at the section break',
  'board.splitHelp': 'The text breaks here. Split it into two sections; a snapshot is taken first.',
  'board.gaps.away':
    '{who} is away for {n} section after “{title}” | {who} is away for {n} sections after “{title}”',
  'board.gaps.pov':
    'No section from {who}’s point of view for {n} section after “{title}” | No section from {who}’s point of view for {n} sections after “{title}”',
  'board.gaps.flat':
    '{n} quiet section in a row from “{title}” | {n} quiet sections in a row from “{title}”',
  'board.gaps.still':
    '{n} section where nothing turns, from “{title}” | {n} sections in a row where nothing turns, from “{title}”',
  'board.suggest.discussAsk': 'What section is missing after {title}?',
  'board.suggest.ask': 'Suggest sections',
  'board.suggest.busy': 'Suggesting sections…',
  'board.suggest.card': 'Suggested section: {title}',
  'board.suggest.add': 'Add section',
  'board.suggest.failed.model': 'Choose a model to suggest sections.',
  'board.suggest.failed.none': 'Shiro found no section missing.',
  'board.suggest.failed.error': 'Shiro could not suggest sections. Try again.',
  'board.reading.showScenes': 'Show sections',
  'board.reading.name': 'Chapter or section',
  'board.charts.empty': 'Nothing to draw yet for these sections.',
  'board.charts.at': 'Section or chapter',
  'board.charts.marks.cast': 'In the section',
  'board.chosen': '{n} sections picked',
  'board.onScenes': 'On {n} sections',
  'board.empty': 'No sections yet. Press {keys} to start one.',
  'board.emptyPlain': 'No sections yet.',
  'board.cannotMove': 'Your role does not let you move this section to {chapter}.',
  'board.mergeNotAllowed': 'Your role does not let you merge these sections.',
  'board.scenes': '{n} section | {n} sections',
  'board.toolsTitle': 'Tools that read the sections’ properties',
  'board.toolInfo.timeline': 'Sections in the order things happen',
  'board.toolInfo.grid': 'A beat per plotline, section by section',
  'board.noMatch': 'No sections match these filters.',
  'board.newScene': 'Section',
  'board.newSceneIn': 'New section in {chapter}',
  'board.newSceneTitle': 'Title of the new section in {chapter}',
  'board.composerHint':
    'Enter adds the section and starts another; with no title, Shiro numbers it. Shift and Enter add it and show its details. Escape cancels.',
  'board.statusLine': 'Sections by status in {chapter}: {list}',
  'board.cardHelp':
    'Enter opens the section. Shift and Space peeks at its text. Space picks it up to move it with the arrow keys. A click shows it in the panel, and Escape closes the panel.',
  'board.drag.landsMany': '{n} sections land in {chapter}',
  'board.drag.movedMany': 'Moved {n} sections to {chapter}',
  'board.drag.pickedMany': '{n} sections picked up with {title}.',
  'board.insertHere': 'New section here',
  'board.insertAfter': 'New section after {title}',
  'board.mergeNext': 'Merge with next section',
  'board.merged': '{title} now holds the text of {n} sections. The others are in the trash.',
  'board.mergeLocked': 'A locked section cannot be merged.',
  'board.allScenes': 'All sections',
  'board.gridView.filter': 'Show only the sections on this plotline',
  'board.gridView.showAll': 'Show all sections',
  'board.gridView.idle': 'This section advances no plotline',
  'board.gridView.taken': 'That section already has a beat on this plotline.',
  'board.gridView.hint':
    'Click a cell to write a beat. Drag a beat, or press Alt with the arrow keys, to move it to another section. Clear a beat to remove it.',
  'board.timelineView.pathHint':
    'A line through the sections in the book’s order. Where it runs back, the book goes back in time.',
  'board.timelineView.empty':
    'Give each section a story time, such as 1912-04-14, 1912-04-14 22:00 or Day 3, and the Timeline draws the book the way it happens, not the way it is read.',
  'board.timelineView.fillHint':
    'Shiro reads each section without a story time with AI, and fills one in where the text says when it happens. It fills the point of view, cast and place too, where they are empty.',
  'board.timelineView.sample.alt':
    'An example Timeline: two lanes, Ana and Tom, over four days. Section 4 is a flashback set years before; section 6 has no story time yet and waits after section 5.',
  'board.timelineView.sample.points.placed':
    'A section with no story time yet waits, dashed, after the one before it in the book.',
  'board.timelineView.setFirst': 'Set the first section’s story time',
  'board.timelineView.noneShown': 'No section the filter shows has a story time.',
  'board.timelineView.placed':
    '{title}, no story time yet, after the section before it in the book',
  'board.timelineView.placedOther':
    '{title}, {time}, dated unlike most sections, after the section before it in the book',
  'board.timelineView.hint':
    'Drag a section to another moment, or press Alt with the arrow keys, to change its story time. Enter opens it.',
  'board.timelineView.placedHint':
    'A dashed section has no story time yet: it waits after the section before it in the book.',
  'board.table.label': 'Sections of the book',
  'board.table.help':
    'Arrow keys move between cells. Enter or typing edits a cell, Escape leaves it. Space shows the section in the panel; on its number, Space picks the section up to move it. Alt and the arrow keys move a section. Shift and the arrows choose several sections, whose cells then change together.',
  'board.table.many': 'Changes {n} sections',
  'board.table.sortedNote': 'Sections move in the book’s order.',
  'board.table.sortedNoMove': 'Back to the book’s order to move sections.',
  'board.table.scenes': '{n} section | {n} sections',
  'board.table.total': '{n} section | {n} sections',
  'board.table.newPlaceholder': 'Title of the new section, or Enter to number it',
  'board.table.composerHint':
    'Type the section’s title, or leave it empty for Shiro to number it. Enter adds it and starts another, Tab adds it and goes on to its description, Shift and Enter add it and show its details, Escape cancels.',
  'board.table.setMany': '{column} set on {n} sections',
  'scene.details': 'Section details',
  'scene.formatSoonPoetry':
    'Poetry has no editor of its own yet. Until it does, this section is written as prose.',
  'scene.castShort': 'In the section',
  'scene.synopsisPlaceholder': 'What happens in this section?',
  'scene.help.status':
    'Where the section stands in your work, from first idea to final. You choose the steps in Properties.',
  'scene.help.label':
    'A colour of your own to tell sections apart at a glance: a subplot, a thread, a day.',
  'scene.help.keywords': 'Free tags to find and filter sections by later. Add as many as you like.',
  'scene.help.inBook':
    'Whether the section is part of the book. Switched off, it stays in the project but is left out when you export or publish.',
  'scene.help.pov': 'The character whose eyes we see the section through.',
  'scene.help.cast': 'The characters who are there in the section.',
  'scene.help.mentioned': 'Characters who are talked about in the section but are not there.',
  'scene.help.location': 'Where the section takes place.',
  'scene.help.storyTime':
    'When the section happens in the story’s own time: “Day 3, night”, “12 May 1944”. The Timeline puts sections in this order.',
  'scene.help.frame':
    'Whether the section happens in the story’s present, or is a flashback, a dream, a tale within the story…',
  'scene.help.sees':
    'What Shiro may read of this section: with every message, only when it needs to, or never.',
  'scene.help.words': 'How many words the section has now.',
  'scene.help.target': 'How many words you aim to write for this section.',
  'scene.help.beat': 'The beat of the book’s structure that starts in this section.',
  'scene.help.format': 'How the section is written: prose, screenplay, stage play or poetry.',
  'scene.sync.why':
    'Shiro reads the section and updates this as you write. Edit it and it becomes yours.',
  'scene.sync.reading': 'Shiro is reading this section…',
  'scene.sync.stopHere': 'Only in this section',
  'scene.sync.stopHereHint': 'Other sections stay in sync.',
  'scene.sync.stopEverywhere': 'In every section',
  'read.readScene': 'Read section aloud',
  'read.scene': 'Section',
  'read.inChapter': '{chapter} · section {n} of {total}',
  'read.inBook': 'The book · section {n} of {total}',
  'write.menuGroups.scene': 'Section',
  'write.untitled': 'Untitled section',
  'write.titleLabel': 'Section title',
  'write.newScene': 'New section',
  'write.outlineNew.scene': 'Section',
  'write.new.main.scene': 'New section',
  'write.new.aliases.scene': 'new section, new scene',
  'write.upload.marker': 'Section break line',
  'write.upload.asScenes': 'It comes in as sections, in a chapter you can write in.',
  'write.firstScene': 'Section 1',
  'write.changedOutside': 'This section changed outside Shiro and was reloaded.',
  'write.pickScene': 'Go to section',
  'write.snapshotsTaken': 'Snapshots taken of {n} sections.',
  'write.snapshotMany': 'Snapshot of {n} sections',
  'write.step.nav': 'Sections before and after',
  'write.step.prevLabel': 'Previous section: {title}',
  'write.step.nextLabel': 'Next section: {title}',
  'write.step.position': 'Section {at} of {of}',
  'write.lastScene': 'This is the last section of the book.',
  'write.firstSceneReached': 'This is the first section of the book.',
  'write.loadFailed':
    'Shiro could not open all of this section ({got} of {expected} words), so it is read only and the file is left as it was.',
  'write.conflict.title':
    'This section changed outside Shiro while you were writing. Saving is paused.',
  'write.coMerged': 'Changes made elsewhere were merged into this section.',
  'write.longScene.title':
    'This section holds {words} words, a whole book: typing slows down at this length. Split it into one section per chapter? Nothing is lost, and a snapshot keeps it whole.',
  'write.longScene.noChapters':
    'This section holds {words} words, a whole book: typing slows down at this length. Start each chapter with a heading (# Chapter one) and Shiro can split it into one section per chapter.',
  'write.longScene.split': 'Split into {n} sections',
  'write.longScene.done':
    'Split into {n} sections, one per chapter. The whole section is in its snapshots.',
  'write.longScene.failed': 'The section could not be split. Nothing was changed.',
  'write.saveStatus.hint.paused':
    'This section changed somewhere else. Choose which version to keep above the text.',
  'write.menu': 'Section options',
  'write.noSnapshots': 'No snapshots of this section yet.',
  'write.merged': 'Merged {title} into this section. Its file is in the trash.',
  'write.noNextScene': 'No section follows this one in its chapter.',
  'write.restructureLocked': 'This section is locked. Unlock it to split or merge it.',
  'write.cloudHistoryHint': 'Snapshots Shiro Cloud kept of this section, for 90 days.',
  'world.threadsPage.lede':
    'The mysteries, promises and relationships readers follow from book to book, with the section that opens each and the one that pays it off. They are the series’ own, so every book sees them.',
  'world.scan.lede':
    'New entries and facts Shiro found in your sections, each with the sentence it came from. Nothing changes in the World until you accept.',
  'world.scan.ledeAuto':
    'Shiro adds new entries and facts from your sections as it finds them, in Auto mode. They are listed here so you can check them.',
  'world.scan.scanning': 'Reading changed sections',
  'world.scan.failed': 'Shiro could not read the sections. Try again.',
  'world.rule.hint':
    'Shiro reads the sections that name this entry or one of its aliases, and reports the passages that break it, when you ask in World, Checks.',
  'world.trackers.editHint':
    'The front matter names its facts, checks and views; the text under it is the prompt Shiro reads each section with. A tracker without a prompt holds what you record by hand.',
  'world.trackers.try': 'Try on this section',
  'world.trackers.scene': 'Section',
  'world.trackers.nothing': 'It finds nothing in this section.',
  'world.continuity.rulesReading': 'Reading the sections that name them…',
  'world.map.asOf': 'As of section {n}: {title}',
  'world.map.asOfScene': 'as of section {n}',
  'world.map.scenes': '{n} section | {n} sections',
  'world.map.together': '{n} section together | {n} sections together',
  'world.map.focus.showScenes': 'Show the sections',
  'world.map.focus.hideScenes': 'Hide the sections',
  'world.map.time.valueScene': '{where}, section {s} of {n}',
  'world.map.time.follow': 'Follow the section I’m writing',
  'world.map.time.marks': 'Dots mark sections where a relationship begins, changes or ends',
  'world.map.changed.open': 'Open the section',
  'world.map.suggest.text': '{a} and {b} share {n} sections but aren’t related on the map.',
  'world.map.suggest.label': '{n} sections together',
  'world.map.start.intro':
    'Shiro found these names in your sections. Tick the ones that matter and they go on the map.',
  'world.calendarMonths.iso':
    'The book’s sections are dated in ISO dates: here they are on the Gregorian calendar. A calendar of the World’s own, once the book reads its story times in it, has its months on its page.',
  'world.calendarMonths.monthScenes':
    '{month}, no sections | {month}, one section | {month}, {n} sections',
  'world.calendarMonths.days':
    'One section is dated in story days and has no day on the calendar. | {n} sections are dated in story days and have no day on the calendar.',
  'world.panel.scenes': 'Sections',
  'world.panel.scenesHere':
    'Named in {n} section of this book. | Named in {n} sections of this book.',
  'world.panel.nothingFound':
    'Nothing waiting for this entry. Scan for World reads changed sections.',
  'world.panel.noChanges':
    'Nothing changes for this entry over the book. On the page, a field’s ⋯ › Changes from a section… adds a step.',
  'world.panel.strip.pov': 'Point of view in {n} section. | Point of view in {n} sections.',
  'world.panel.strip.setHere': 'Set here in {n} section. | Set here in {n} sections.',
  'world.panel.strip.named': 'named in {n} section | named in {n} sections',
  'world.panel.strip.cardScenes': '{hits} of {total} section | {hits} of {total} sections',
  'world.panel.lines.comments': '{n} open in its sections | {n} open in its sections',
  'world.panel.tips.scenes': 'The sections that name this entry.',
  'world.panel.tips.changes': 'What changes for this entry over the book, and from which section.',
  'world.panel.tips.shiro': 'Facts Shiro found in your sections, waiting for you to accept them.',
  'world.panel.tips.comments': 'Comments in the sections that name this entry.',
  'world.scenesN': '{n} section | {n} sections',
  'world.asOf.scene': 'Section {n}: {title}',
  'world.changes.fromScene': 'Changes from a section…',
  'world.changes.scene': 'From the section',
  'world.maps.noJourney': 'No section up to here has a location for them.',
  'world.rename.body':
    '{name} is named {n} time in this book. Change it to {to} in the text as well? Each changed section gets a snapshot first. | {name} is named {n} times in this book. Change it to {to} in the text as well? Each changed section gets a snapshot first.',
  'authorship.panel.here': 'This section',
  'authorship.dock.scene': 'This section',
  'authorship.replay.lede': 'The writing of this section, played back from the authorship record.',
  'authorship.replay.empty':
    'Nothing recorded for this section yet. Its writing appears here as you work on it.',
  'authorship.publish.scenes': 'Sections',
  'authorship.publish.noScenes': 'No sections yet.',
  'authorship.publish.reportLede':
    'A record of how this book was written, for readers, a publisher or a human-authorship programme: the share of each origin, the writing sessions, and a fingerprint of every section’s text. Shiro signs it on this device.',
  'authorship.publish.matches': '{n} of {of} sections have the same text in this book.',
  'authorship.publish.clearHint':
    'Deletes the authorship record of every section in this project. The text stays as it is.',
  'authorship.publish.clearConfirm':
    'Every section’s origins and writing history are deleted. Its text is kept, and counts as not recorded from now on.',
  'authorship.publish.scene': 'Section',
  'authorship.publish.verifyHow':
    'The JSON version of this report carries a signature. Open it in Shiro (Publish, Authorship record), or run shiro verify on it, to check it has not been changed. Each section’s fingerprint is the SHA-256 of its plain text.',
  'publish.storyTime.hint':
    'The calendar story times are read in. With none, sections take ISO dates (1912-04-14) or story days (Day 3). Co-writers share it.',
  'publish.export.sceneBreak': 'Section break',
  'publish.export.copies.hints.zip':
    'A zip of the Markdown folder, with everything Shiro keeps: chapters and sections, notes, {notebook}, the Board, history, comments and settings. Import brings it back whole, here or on another computer, and any editor opens it too.',
  'publish.export.copies.hints.outline':
    'Chapters and sections with words, status, label and description.',
  'publish.export.design.sceneBreak': 'Between sections',
  'publish.export.design.element.break': 'Section break',
  'publish.translate.estimate':
    '{words} words to translate in {scenes} sections, with {model}. About {cost}.',
  'publish.translate.estimateFree':
    '{words} words to translate in {scenes} sections, with {model}. Free on this computer.',
  'publish.translate.working': 'Translating, {done} of {total} sections.',
  'publish.translate.hint':
    'Paragraphs Shiro writes count as AI-generated text of that language, even after you rewrite them; the original’s AI use report leaves translations out. Sections hidden from Shiro are never sent.',
  'publish.translate.view.updateAll': 'Update {n} in this section',
  'publish.translate.view.translateScene': 'Translate this section',
  'publish.translate.view.prev': 'Previous section',
  'publish.translate.view.next': 'Next section',
  'publish.translate.view.hidden':
    'This section is hidden from Shiro: write its translation yourself.',
  'publish.translate.view.empty': 'This section has no text yet.',
  'publish.aiReport.scenes': 'By section',
  'publish.aiReport.scene': 'Section',
  'publish.ai.lede':
    'Shiro reads each section once it settles and fills what you have not: its description, point of view, cast, place and time. Every value keeps the words it came from. These settings belong to this project and sync with it. Your models are in Shiro AI › Models.',
  'publish.trash.kinds.scene': 'Section',
  'publish.review.noChapters': 'This book has no chapters with sections yet.',
  'import.split': 'Split into sections at',
  'import.splits.marker': 'Section break lines (* * * or #)',
  'starts.outline.done':
    'I put an outline on the Board: {chapters} chapters and {scenes} sections, as dashed cards. Nothing is in the book until you keep it. Tell me what to change.',
  'ideas.chapter.label': 'Names for this chapter, from its sections',
  'plugins.board.divider':
    '{title}, {detail}. Drag it onto a section, or press Alt with an arrow key, to move where it starts.',
  'plugins.board.changed': '{plugin} changed {n} section. | {plugin} changed {n} sections.',
  'templates.skipped':
    'Left out of the new section, as this book has no field or plotline of that name: {names}.',
  'templates.project.groups.outline.hint':
    'What the binder holds and how sections are sorted: titles, plotlines, fields, labels and keywords.',
  'templates.project.keep.binder':
    'Binder: parts, chapter and section titles, each chapter’s own template, and the notes by title',
  'templates.project.keep.synopses': 'Section synopses and beats, as prompts for the next book',
  'templates.project.keep.details':
    'The Section details layout: its categories and what each shows',
  'templates.project.keep.templatesNone':
    'This book’s defaults for new sections, entries and notes',
  'templates.project.never':
    'Text, what notes say, comments, what entries hold and section values are never included.',
  'templates.newScene': 'New section from a template',
  'templates.folderDefault.menu': 'New sections here use…',
  'templates.folderDefault.current': 'New sections here use {name}',
  'templates.folderDefault.currentBook': 'New sections here use the book’s default',
  'templates.save.title.scene': 'Save this section as a template',
  'templates.save.hint.chapter':
    'Its sections’ titles are kept, with what you tick of their points of view and details. Their text never is.',
  'templates.save.keep.synopsis': 'Description, as a prompt for the next section’s',
  'templates.addFromTemplate.keeps': 'Your chapters, sections and text stay as they are.',
  'templates.addFromTemplate.makes':
    'This book is still empty: the template makes it, its chapters and sections included.',
  'templates.addFromTemplate.defaultsHint':
    'What New section, New entry and New note use in this book. Untick one to leave it as it is.',
  'templates.addFromTemplate.defaultTargets.scene': 'New sections',
  'templates.settings.intro':
    'The chapter, section, entry and note templates this book keeps in its Templates folder. They come first in New chapter, New section, New entry and New note, the default at the top.',
  'templates.settings.kinds.scene': 'Section templates',
  'templates.settings.kindOne.scene': 'Section',
  'templates.settings.defaultFor.scene': 'Default for new sections',
  'templates.settings.rowHint':
    'This book’s section, entry and note templates, and the ones New section, New entry and New note use.',
  'templates.editing.hint':
    'A template keeps no text: a section’s prompts come from its section template, in Settings › Book › Templates.',
  'templates.share.kinds.scene': 'A section template',
  'templates.chapter.scenes': 'No section. | One section. | {n} sections.',
  'templates.questions.title.scene': 'New section from {name}',
  'templates.questions.scenes': 'Sections',
  'templates.questions.confirm.scene': 'Make the section',
  'labelMenu.empty':
    'A label gives the section its colour on the Board. Type a name to create one.',
  'labelMenu.used':
    'Used by {count} section. It will have no label. | Used by {count} sections. They will have no label.',
  'values.labelsHint':
    'Colour-coded categories for sections. Renaming or deleting a label changes every section that uses it.',
  'values.statusesHint':
    'Where each section is in your workflow, in order. New sections start with the first status.',
  'values.keywordsHint':
    'Tags a section can have several of, such as a theme, a motif or a thread. Renaming or deleting one changes every section that has it.',
  'values.updated': 'Saved. {n} section updated. | Saved. {n} sections updated.',
  'values.deleteText.label':
    '{n} section uses the label “{name}”. Choose a label for it. | {n} sections use the label “{name}”. Choose a label for them.',
  'values.deleteText.status':
    '{n} section has the status “{name}”. Choose a status for it. | {n} sections have the status “{name}”. Choose a status for them.',
  'values.deleteText.keyword':
    '{n} section has the keyword “{name}”. Choose a keyword to give it instead, or none. | {n} sections have the keyword “{name}”. Choose a keyword to give them instead, or none.',
  'drag.kind.scene': 'Section',
  'drag.kind.chapter': 'Chapter · {n} section | Chapter · {n} sections',
  'drag.lastScene': 'Copied to {notebook} as {name}. The book keeps its last section.',
  'notebook.about.people':
    'Characters or real people, and groups. Point of view, In the section and Mentioned in sections. The relationship map.',
  'notebook.about.places': 'Places, and the Place of each section.',
  'notebook.about.timeline':
    'Events and calendars, Story time and Frame in sections. Checks and trackers.',
  'notebook.offScenes':
    '{n} section has values for its details. | {n} sections have values for its details.',
  'notebook.offClean': 'Turn off and clear the section values',
  'properties.tabs.scene': 'Sections',
  'fields.defaultOn': 'On for new sections',
  'fields.defaultHint': 'What new sections start with. Sections you already have keep theirs.',
  'fields.inDetails': 'Show in Section details',
  'fields.hint':
    'Every field a section can have, grouped the way Section details shows them. Drag a field to move it. List mode shows each field as a column.',
  'fields.synced': 'Kept in sync by Shiro in every section. Click to stop.',
  'fields.unsynced': 'Not kept in sync. Click to let Shiro keep it in sync in every section.',
  'fields.hide': 'Hide in Section details',
  'fields.list': 'Section details',
  'fields.deleteText':
    '{n} section has a value for {name}. Deleting the field removes it from that section. | {n} sections have a value for {name}. Deleting the field removes it from those sections.',
  'fields.deleteChoice':
    '{n} section has {name} as its {field}. It will have none. | {n} sections have {name} as their {field}. They will have none.',
  'fields.filterLabel': 'Filter by section fields',
  'fields.filledBy': 'Filled by Shiro as each section settles',
  'fields.question': 'What should Shiro answer for {name} in each section?',
  'fields.filledOn': 'Shiro fills {name} as each section settles',
  'settings.notifications.peopleHints.takes':
    'An alternative an agent made of a section, under In your book.',
  'settings.editor.viewHint':
    'The whole book as one text, or one section at a time. A book can choose its own in Publish, under Writing.',
  'settings.editor.viewValues.scene': 'One section',
  'settings.editor.focusAnywhereHint':
    'Typewriter scrolling and dimming in the section and the continuous view as well.',
  'settings.editor.continueHint': 'Offer Continue at the end of a section',
  'settings.editor.liveCountHint':
    'Words in the section, the selection, the chapter and the book, and the section’s target.',
  'settings.actions.builtin.draft-notes.hint':
    'Briefs each section of a first draft and keeps the book so far',
  'settings.actions.builtin.suggested-scenes.title': 'Suggested sections',
  'settings.actions.builtin.suggested-scenes.hint': 'Sections the outline might be missing',
  'settings.actions.builtin.reading.title': 'Section reading',
  'settings.actions.builtin.reading.hint': 'Fills section details as each section settles',
  'settings.actions.drawer.wholeScene': 'A whole section runs on {model}.',
  'settings.actions.runOn.settle': 'When a section settles',
  'settings.actions.readsValues.scene': 'The section',
  'settings.actions.resultValues.data': 'Section data',
  'settings.actions.toValues.fields': 'Section fields',
  'settings.shortcuts.keepGhostAlternative': 'Keep Shiro’s text as an alternative of the section',
  'settings.shortcuts.find': 'Find in the section',
  'settings.shortcuts.findReplace': 'Find and replace in the section',
  'settings.shortcuts.nextScene': 'Next section',
  'settings.shortcuts.previousScene': 'Previous section',
  'settings.shortcuts.print': 'Print the section',
  'settings.shortcuts.tabFind': 'Go to a section, a note or an entry',
  'settings.skills.learn.intro':
    'Shiro reads sections you wrote and drafts a voice skill: diction, rhythm, point of view and tense, dialogue, and the words you never use. Write and Rewrite follow it, and Voice drift checks sections against it. You can edit it before saving.',
  'settings.skills.learn.bookHint': 'Used in every section that has no voice of its own.',
  'settings.skills.learn.povHint':
    'Used only in sections told from {name}’s point of view, instead of the book’s voice.',
  'settings.skills.learn.noScenes':
    'No sections with text yet. Paste or upload some writing below.',
  'settings.skills.learn.cap': 'Shiro reads up to {n} words, a share of each section.',
  'settings.skills.learn.learning': 'Reading your sections',
  'settings.skills.learn.empty':
    'Nothing left to learn from. Pick sections you wrote yourself, or add text.',
  'settings.skills.editor.povHint':
    'POV characters, separated by commas. Their sections use this voice instead of the book’s.',
  'settings.skills.editor.measured':
    'Measured from {n} of your words. Voice drift scores sections against these measures.',
  'settings.plugins.templateKinds.template-scenes': 'Sections',
  'settings.ai.tasks.analysis': 'Fill section details in the background',
  'settings.ai.tasks.analysisHint':
    'Reads each section after you stop writing and fills empty fields: description, point of view, place, time.',
  'settings.ai.tasks.meaningHint':
    'Reads each section once, then only what changes, so ⌘K and Shiro find passages by meaning.',
  'analysis.on.settle': 'When a section settles',
  'analysis.reread.ask':
    'Your {name} analyzer changed. Read the section again? About {words} words. | Your {name} analyzer changed. Read the {n} sections again? About {words} words.',
  'analysis.clear.done': 'Cleared. Sections are read again as they change.',
  'analysis.sign.many': 'Reading {n} sections',
  'analysis.sign.offline':
    'A section waits until you are online | {n} sections wait until you are online',
  'analysis.sign.why': 'To keep the section drawer in sync with the text.',
  'analysis.sign.stopped': 'Reading stopped. Sections are read again when they change.',
  'inline.length.scene': 'Rest of section',
  'inline.length.scenes': 'Next sections',
  'inline.noBeats': 'This section has no beats yet.',
  'inline.alternativeHint': 'Keep as an alternative of the section; the book stays as it is',
  'inline.scopes.scene': 'This section',
  'inline.followBeats': 'Follow the section’s beats',
  'inline.notice.proposed':
    'Shiro reads it differently. Its reading waits in the section’s details. | Shiro reads {n} fields differently. Its readings wait in the section’s details.',
  'inline.next.title': 'Write the next sections',
  'inline.next.hint':
    'Shiro drafts the empty sections that have a description or beats; the next {n} are ticked, and you can tick more. Each draft waits in its section until you accept it.',
  'inline.next.none': 'No empty section with a description or beats comes after this one.',
  'inline.next.start': 'Write 1 section | Write {n} sections',
  'inline.next.state.running': 'Writing {total} sections · {n} of {total}',
  'inline.next.state.done': '{done} of {total} drafts written. Open a section to read its draft.',
  'inline.next.state.doneFailed':
    '{done} of {total} drafts written; 1 section could not be written. Open a section to read its draft. | {done} of {total} drafts written; {n} sections could not be written. Open a section to read its draft.',
  'scenePlan.step.hint':
    'A step of {name}. A step belongs to one section: choosing it here takes it off any other.',
  'scenePlan.step.at': 'This section: {pc}% in',
  'scenePlan.step.add': 'Make this section a step of {name}',
  'scenePlan.step.off': 'Take it off this section',
  'scenePlan.aimPrompt': 'What must this section do?',
  'scenePlan.newTip': 'A tip for this section',
  'beatsCard.hint': 'One key point per line. Shiro ticks each once the section carries it.',
  'beatsCard.structure': 'Section structure',
  'notes.pin': 'Pin beside the section',
  'notes.linkScene': 'Link to this section',
  'notes.unlinkScene': 'Unlink from this section',
  'notes.linkSearch': 'Find a section or an entry',
  'notes.linkedScene': 'This section',
  'notes.quickAdd': 'Add a note to this section',
  'notes.added': '{title} added to this section.',
  'links.scene': 'Section',
  'bookmarks.empty': 'Nothing starred yet. Star a section, a note or an entry from its header.',
  'bookmarks.scene': 'Section',
  'here.nobody': 'No one is in this section yet. Add them to its cast.',
  'here.card': 'What {name} knows, as of this section',
  'here.noChanges': 'No fact changes in this section.',
  'here.noFindings': 'No findings in this section.',
  'projectSnapshots.hint':
    'Shiro Cloud keeps the whole project as it was each hour and each day. Pick a day to bring everything back to it: sections, notes, World, files and settings. A free account goes back to yesterday, Shiro Cloud to 90 days.',
  'projectSnapshots.hintStore':
    'Shiro Cloud keeps the whole project as it was each hour and each day. Pick a day to bring everything back to it: sections, notes, World, files and settings.',
  'projectSnapshots.confirmMessage':
    'Every section, note, entry and file comes back as it was then, on every device. What was added since goes to the trash, and the project as it is now is kept, so you can come back to it.',
  'versions.outlineLede':
    'Every change to the outline, newest first. Undo any one of them: what came after it stays. The text’s changes are in each section’s History.',
  'bookPage.cast.scenes': 'One section | {n} sections',
  'scenePage.showScene': 'Back to {name}, the section at the caret',
  'scenePage.sceneTab': 'Section',
  'scenePage.alternativesScenes': 'One section with alternatives | {n} sections with alternatives',
  'scenePage.scene': 'This section',
  'scenePage.tips.note': 'Its details and the sections it is linked to.',
  'scenePage.tips.findings': 'Marks and what Shiro found in this section.',
  'scenePage.tips.versions': 'Earlier text of this section, and every change to it.',
  'scenePage.tips.alternatives': 'Other takes of this section, all kept. One is in the book.',
  'scenePage.tips.structure':
    'The book’s structure, its acts and the sections that carry each beat.',
  'scenePage.tips.cast': 'The World’s people and places, by how many sections name them.',
  'agentNews.changed': '{by} changed this section',
  'agentNews.changedWords': '{by} changed this section: {words} words',
  'agentNews.board.changed': '{by} changed {n} section | {by} changed {n} sections',
  'alternatives.hint':
    'Takes of this section, all kept. The one in the book is compiled and counted; open another to write in it.',
  'alternatives.empty':
    'Try another take of this section, another point of view or another ending, without losing this one.',
  'alternatives.overview': 'Sections with alternatives, and the one each has in the book.',
  'alternatives.noneHere': 'No section here has alternatives yet.',
  'alternatives.proposeHint':
    'You suggest in this section: the new alternative goes to the owner as a proposal.',
  'alternatives.settleText': 'The section goes back to a single text: this one, in the book.',
  'alternatives.taken': 'This section already has an alternative with that name.',
  'alternatives.limit': 'A section keeps at most {n} alternatives. Settle or delete one first.',
  'alternatives.notAllowed': 'Your role does not let you change this section’s alternatives.',
  'alternatives.compile.option': '{name}, one section | {name}, {n} sections',
  'alternatives.compile.label': 'Section alternatives',
  'alternatives.compile.inBook': 'The one in the book, section by section',
  'alternatives.compile.hint':
    'Sections without one by that name use the one in the book. For an alternate edition or a reader’s copy.',
  'alternatives.compile.none': 'No section has alternatives yet.',
  'beside.noAlternativeText':
    'This section has only the text in the book. The pane shows the next alternative as you scroll to a section that has one.',
  'beside.keepThis': 'Keep this section beside',
  'beside.search': 'Find a section, a note, an entry or a file',
  'beside.groups.scenes': 'Sections',
  'beside.kinds.scene': 'Section',
  'beside.editedThere': 'Read only: the text shows this section too',
  'itemMenu.newSceneHere': 'New section in this chapter',
  'itemMenu.renameScene': 'Rename section',
  'itemMenu.scenes': '{n} section | {n} sections',
  'itemMenu.trashScenes': 'Move {n} section to trash | Move {n} sections to trash',
  'itemMenu.trashed': '{n} sections moved to the trash.',
  'tabs.search': 'Find a section, a note or an entry, or make a new one',
  'tabs.groups.scenes': 'Sections',
  'tabs.kindScene': 'Section',
  'live.settingHint':
    'Each open section shows the others’ typing as it happens, and yours to them. Off: changes come in when a section is saved.',
  'continuous.scene': 'Section',
  'continuous.thisSceneAlone': 'This section on its own',
  'continuous.scenes': '{n} section | {n} sections',
  'continuous.empty': 'No sections here yet.',
  'continuous.locked': 'A section here is locked, so this text is read only.',
  'continuous.blocked':
    'An edit cannot run from one section into the next. Select inside one section.',
  'continuous.changedOutside': 'Sections changed outside Shiro and were reloaded.',
  'continuous.someReadOnly': 'Some sections here are read only; the others can be edited.',
  'continuous.loadFailed':
    'Shiro could not open all of one section here, so this view is read only and the file is left as it was. | Shiro could not open all of {n} sections here, so this view is read only and the files are left as they were.',
  'slash.groups.scene': 'Section and chapter',
  'slash.commands.rest-of-scene.title': 'Rest of section',
  'slash.commands.rest-of-scene.description': 'Writes on to the end of the section, beat by beat.',
  'slash.commands.next-scenes.title': 'Next sections',
  'slash.commands.next-scenes.description':
    'Drafts the empty sections that follow, from their description and beats.',
  'slash.commands.new-scene.title': 'New section',
  'slash.commands.new-scene.description': 'Starts a section after this one.',
  'slash.commands.split-scene.title': 'Split section here',
  'slash.commands.split-scene.description': 'Moves the text after the caret into a new section.',
  'slash.commands.merge-scene.title': 'Merge with next section',
  'slash.commands.merge-scene.description': 'Joins the next section in this chapter to this one.',
  'slash.commands.new-chapter.description':
    'Starts a chapter after this one, with a first section.',
  'slash.commands.section-break.description':
    'A break inside the section, for a jump in time or place.',
  'slash.commands.snapshot.description': 'Keeps a copy of this section as it is now.',
  'slash.commands.scene-index.title': 'In this section',
  'slash.commands.snapshot-view.description':
    'One named snapshot of every section shown, to compare or go back to.',
  'slash.commands.fix-typography.description':
    'Quotes, dashes, ellipses and French spaces, in the selection or the section.',
  'prose.rules.overused':
    'Words used here far more often than in the rest of the book. Compared against every section of this project.',
  'revise.list.everyScene': 'every section ({n})',
  'revise.list.keepsCopy': 'Keeps a copy of each section first.',
  'revise.clearConfirm':
    'Clear the {name} colours and deleted text in every section? The text stays as it is.',
  'revise.cleared':
    'Cleared the {name} colours in 1 section. | Cleared the {name} colours in {n} sections.',
  'revise.panel.doneNext': 'Done, next section',
  'revise.panel.next': 'Next section',
  'revise.panel.allDone': 'Every section in this pass is done.',
  'revise.panel.progress': '{done} of {total} sections done',
  'revise.panel.checklist': 'In this section',
  'revise.panel.noScene': 'Open a section to tick its checklist.',
  'revise.panel.notInPass': 'This section is not in the {name}.',
  'revise.panel.step': 'This section in the pass',
  'revise.panel.tasks': 'Tasks in this section',
  'revise.panel.removeConfirm':
    'Delete the {name}? Its colours and every section’s step in it go too. The text stays.',
  'revise.panel.emptyText':
    'A pass is one focused read of the book: structure, sections, lines, proof. Each has a checklist and a colour, and what you change in it shows in that colour.',
  'revise.start.scope': 'Which sections',
  'revise.start.scopeAll': 'Every section ({n})',
  'revise.start.checklist': 'What to check in each section',
  'revise.start.sentenceLevel': 'Ask me before Shiro moves, merges or rewrites a whole section',
  'revise.start.snapshot': 'Keep a copy of each section first, so you can compare or go back',
  'revise.board.through.scene': '{done} of {total} section done | {done} of {total} sections done',
  'revise.starters.check': 'Check this section against the {name} checklist',
  'rhythm.notice.hour.body':
    '**Pick the hour you usually write**. On a writing day when nothing has counted yet, ==Shiro sends one notification then==, with the section where you stopped.',
  'tour.board.cards.text':
    'Each column is a chapter, each card a section. Drag a card and the text moves with it.',
  'tour.board.drawer.text':
    'The side panel shows what you pick: a section’s details, notes and history.',
  'tour.write.outline.text':
    'Chapters and sections. Click to jump, drag to reorder, switch between the whole book and one section.',
  'tour.write.drawer.text':
    'What belongs to the section you are in: details, notes, comments, history and snapshots.',
  'tips.list.palette.body':
    '{keys} finds anything: books, sections, entries, commands and help.\nType a few letters of what you want and press Enter. ==You don’t need to know where it lives.==',
  'tips.list.trash.body':
    'A deleted section or entry ==waits 30 days== in the book’s trash, in **Publish**, before it is gone.\nOpen the trash to read what you cut, or put it back.',
  'tips.list.lenses.body':
    'Board, Write, the notebook and Publish are ==the same book, seen four ways==.\n**A change in one shows in the others**: move a card on the Board and its section moves in Write.',
  'tips.list.cards.title': 'Open a section from its card',
  'tips.list.cards.body':
    '**Double-click a card** on the Board to ==open its section in Write==.\nThe Board shows the shape of the book, Write holds the words. Go back and forth as often as you like.',
  'tips.list.snapshot.body':
    'Before a big change, ==take a snapshot== of the section you are in with {keys}, and give it a name, like “*before the rewrite*”.\nIf the change doesn’t work, **the snapshot is still there**, in the section’s history, to go back to.',
  'tips.list.find.body':
    '{keys} finds in the section you are in, or in **the whole book**.\n{replaceKeys} opens replace, to ==change a name or a phrase everywhere at once==.',
  'tips.list.inbox.body':
    'The **Inbox**, on the left, ==catches a thought before it has a place==.\nNote it and get back to the section. Sort the Inbox later, when you plan.',
  'tips.list.drawer.title': 'The drawer follows your section',
  'tips.list.drawer.body':
    'The drawer ==follows the section you are in==: details, notes, comments and history.\nGo to another section and it changes with you.',
  'tips.list.board.title': 'Move a section by moving its card',
  'tips.list.board.body':
    '==Drag a card to move its section==. Its text moves with it in Write.\n**Nothing is copied or lost**: it is the same section, in a new place.',
  'library.kinds.scene': 'Sections',
  'library.kindOf.scene': 'Section',
  'library.left.scenes': 'One section not final | {n} sections not final',
  'itemMenu.chapterTrashedScenes':
    '“{title}” and its section moved to the trash. | “{title}” and its {n} sections moved to the trash.',
  'review.keptMany': 'Kept {n} section | Kept {n} sections',
  'board.chosenBar.count': 'One section | {n} sections',
  'board.chosenBar.statusSet': 'One section is now {status}. | {n} sections are now {status}.',
  'board.chosenBar.labelSet':
    'One section now has the label {label}. | {n} sections now have the label {label}.',
  'board.chosenBar.labelCleared': 'One section has no label now. | {n} sections have no label now.',
  'revise.how.revise': 'Section by section. What you change takes the pass’s colour.',
  'revise.readStep.done': 'Done reading · revise {n} section | Done reading · revise {n} sections',
  'revise.readStep.doneAll':
    'or revise every section in the pass ({n}) | or revise every section in the pass ({n})',
  'revise.readStep.doneNothing':
    'Done reading · revise the section ({n}) | Done reading · revise every section ({n})',
  'revise.readStep.narrowed':
    'Revising the {n} section you marked. | Revising the {n} sections you marked.',
  'revise.readStep.widen': 'Revise every section ({n}) | Revise every section ({n})',
  'revise.finish.title': 'Every section of the {name} is through',
  'revise.list.inScene': 'In every section',
  'revise.list.flow.directHint': 'Every section in the pass, one by one, in Revise.',
  'revise.list.summary.copy.read':
    'Shiro keeps a copy of the {n} section first, then Write switches to Read. | Shiro keeps a copy of the {n} sections first, then Write switches to Read.',
  'revise.list.summary.copy.revise':
    'Shiro keeps a copy of the {n} section first, then Write switches to Revise. | Shiro keeps a copy of the {n} sections first, then Write switches to Revise.',
  'revise.start.bookChecksHint':
    'What no single section can tick, like “The midpoint turns the story”.',
  'settings.actions.builtin.pass-checks.hint': 'Answers a pass’s checks in a section',
  'revise.ask.asking': 'Shiro is reading the section…',
  'report.plan.lead':
    'The passes this report calls for, in the order editors work: structure first, sentences last. Each covers only the sections its findings are about, and its findings go on the Worklist in it.',
  'report.plan.scenes': '{n} section | {n} sections',
  'write.step.new': 'New section, chapter or part',
  'write.step.newScene': 'New section',
  'write.step.fromTemplate': 'New section from a template',
  'write.step.breakMade': 'New section from the break.',
  'settings.shortcuts.splitHere': 'Split the section at the caret',
  'slash.commands.start-chapter.description':
    'This section and the ones after it in its chapter begin a new chapter.',
  'start.beatsPage.line':
    'Your outline is in the book. Shiro plans each section’s key points from what it covers. Click a key point to change it, Alt with the arrows to move it, or use the ensō by a section’s title to plan it again.',
  'start.beatsPage.failed': 'Shiro stopped on a section',
  'start.beatsPage.left': '1 section without key points | {n} sections without key points',
  'start.beatsPage.someFailed':
    '1 section could not be planned | {n} sections could not be planned',
  'start.beatsPage.noSynopsis':
    'Key points filled · 1 section has no synopsis to plan from | Key points filled · {n} sections have no synopsis to plan from',
  'start.beatsPage.why': 'Shiro could not plan these sections.',
  'start.beatsPage.ask':
    '1 section has no key points yet. Write the draft anyway? | {n} sections have no key points yet. Write the draft anyway?',
  'start.beatsPage.againFailed': 'Shiro could not plan this section again.',
  'start.beatsPage.contents': 'Sections',
  // A book of sections plans key points, not beats (docs/start-with-ai, "Beats").
  'start.steps.beats': 'Key points',
  'start.flow.stage.beats': 'Key points',
  'start.strip.filling': 'Filling the key points: {done} of {total}',
  'start.beatsPage.again': 'Plan the key points of {title} again',
  'start.beatsPage.fill': 'Fill the key points',
  'start.beatsPage.sceneFailed': 'Shiro could not plan this section.',
  'start.beatsPage.done': 'Key points filled',
  'start.beatsPage.planning': 'Planning the key points…',
  'start.beatsPage.kicker': 'With AI · The key points',
  'beatsCard.add': 'Add a key point',
  'beatsCard.replan': 'Plan key points again',
  'beatsCard.plan': 'Plan key points',
  'beatsCard.options': 'Key point options',
  'beatsCard.goTo': 'Go to key point {n} in the text',
  'beatsCard.first': 'What comes first?',
  'beatsCard.slot': 'Key point {n}: {name}',
  'beatsCard.beat': 'Key point {n}',
  'beatsCard.title': 'Key points',
  'start.draftPage.line':
    'Shiro drafts every section from its beats, one after another, keeping the book so far (who is where, what they know, what is still open) and checking each chapter once drafted. Every section goes into the book as Shiro writes it, in Write, where you can read and comment: one change of Shiro’s, which History can take back.',
  'start.flow.stageLine.outline': 'The chapters and sections, to shape with Shiro in comments.',
  'start.flow.stageLine.beats': 'What happens in each section, step by step.',
  'start.flow.stageLine.draft': 'Every section written from its beats, ready in Write.',
  'start.flow.scene': 'Section {n} of {total}',
  'start.guide.beats':
    'Your outline is in the book. I’m planning the beats of each section now: what happens in it, step by step. Change any beat on the sheet.',
  'start.guide.draft':
    'The beats are set. I’m writing the first draft, section by section, from them. I’ll stop after the first chapter so you can tell me how it reads.',
  'start.guide.taste':
    'The first chapter is written. How does it read? Comment on any words, or on the whole chapter with the button below, and I’ll make rules of it for every section after.',
  'start.draftPage.progress': 'Writing the draft: {done} of {total} sections',
  'start.draftPage.failed': 'Shiro stopped on a section',
  'start.draftPage.left': '1 section without a draft | {n} sections without a draft',
  'start.why.notApplied': 'The words could not go into the section.',
  'start.draftPage.someFailed':
    '1 section could not be written | {n} sections could not be written',
  'start.draftPage.why': 'Shiro could not write these sections.',
  'start.draftPage.reading': 'Reading the book so far',
  'start.draftPage.notesOff':
    'Shiro could not take its notes on the book so far, so it stopped trying for this draft. The sections go on from their plans.',
  'start.stop.taste.sub':
    'Comment on any words, or on the whole chapter: I make rules of it for every section after.',
  'start.stop.left': '1 section waits | {n} sections wait',
  'start.ledger.intro':
    'What Shiro noted after each section it drafted, and what every next section is written from. Change a line and the next sections follow it.',
  'start.ledger.empty': 'Shiro notes the book here as it drafts each section.',
  'start.ledger.voiceHint':
    'Every section keeps this passage’s rhythm and register: your own text when the book has some, else the first section Shiro drafted. Paste a passage of yours to change it.',
  'start.ledger.add.facts': 'A detail no section may contradict',
  'start.plan.size': 'About {words} words in 1 section | About {words} words in {n} sections',
  'start.ledger.payoffsHint':
    'What the draft plants early and pays off later, each tied to a beat. Change a line and the sections not drafted yet follow it.',
  'start.ledger.nothing':
    'No setups planned yet: Shiro plans them before the first section it drafts.',
  'japanese.site.scene': 'This section',
  'offline.sync.scenes': '{n} section | {n} sections',
  'shareScene.menu': 'Share this section…',
  'shareScene.hint':
    'Anyone with the link reads this section in the browser, with no account. Their comments arrive in the Shiro panel, on the passage.',
  'shareScene.needsPlan': 'A link to a section is hosted by Shiro Cloud, on a paid plan.',
  'shareScene.tooLarge': 'That is a lot of text for one link. Split the section and share a part.',
} satisfies Record<string, string>
