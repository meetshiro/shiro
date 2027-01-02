// What the interface says in a book whose scenes are sections (Settings › Book › Names, `bookNames`
// in core), key by key: each string here stands in for the one at that key while such a book is
// open (`setSceneWord` in messages.ts). Only strings that name scenes are here; test/i18n-sections.test.ts holds
// that every new one is.

export default {
  'start.outlineRated.one':
    'También he puntuado cada sección del 1 al 10 según “{name}”, para que veas cómo sube y baja a lo largo del libro. Pídeme que quite esta puntuación si no te sirve.',
  'start.outlineRated.two':
    'También he puntuado cada sección del 1 al 10 según “{a}” y según “{b}”, para que veas cómo suben y bajan a lo largo del libro. Pídeme que quite una de ellas si no te sirve.',
  'shell.closeBlocked.body':
    'Shiro no pudo guardarlas y sigue intentándolo. Cierra de nuevo para cerrar de todos modos: se conserva una copia de recuperación y las palabras vuelven cuando abras la sección.',
  'shiro.start.outlined': '{n} secciones en el esquema · {m} escritas',
  'shiro.start.barProse': '{n} de {total} secciones tienen texto',
  'start.voice.keepingCount': 'Pongo el esquema en el libro: {done} de {total} secciones',
  'shiro.start.barPass': '{n} de {total} secciones hechas en esta pasada',
  'shiro.addContext': 'Añadir contexto: una sección, una ficha, una nota',
  'shiro.mention': 'Mencionar una sección o una ficha',
  'shiro.voice.sortPrompt':
    'Reparte lo que acabo de decir en el libro: elementos del esquema para las secciones y la trama, fichas del Mundo para las personas, lugares y cosas que describí, y una nota para el resto. Luego dime brevemente qué fue a dónde.',
  'shiro.changes.check.tenses': 'La sección está en {scene}, esto está en {edit}',
  'shiro.changes.created': 'Nueva sección',
  'shiro.changes.fields': 'Campos de la sección',
  'shiro.cards.addScenes': 'Añadir la sección | Añadir las {n} secciones',
  'shiro.kinds.scene': 'Sección',
  'count.first.why':
    'Cuenta cada palabra que añades, escrita o pegada, en cualquiera de tus libros. Los libros importados, los ejemplos y las palabras de Shiro no cuentan, así que puede ser menor que el recuento de la sección.',
  'count.target': 'Progreso hacia la meta de la sección',
  'suggestions.none': 'No hay sugerencias en esta sección.',
  'sceneIndex.label': 'En esta sección',
  'cleanImages.hint':
    'Nada en el proyecto usa ya estas imágenes: ninguna sección, nota, ficha del Mundo, instantánea ni borrador anterior. Marca las que quieras mover a la papelera.',
  'comments.removedScene': 'Una sección eliminada',
  'palette.readScene': 'Leer la sección en voz alta',
  'settings.privacy.spotlightHint':
    'Tus secciones y personajes aparecen cuando buscas en tu iPhone o iPad. Se guardan solo en este dispositivo.',
  'palette.phonePlaceholder': 'Buscar una sección, un nombre, una nota',
  'palette.placeholderScope.scenes': 'Buscar secciones y notas',
  'palette.replaceHint':
    'Abre buscar y reemplazar del proyecto con estas palabras, para cambiarlas en todas las secciones que las contienen.',
  'palette.askHint':
    'Empieza una conversación nueva con esta pregunta y adjunta las secciones encontradas arriba.',
  'palette.category.scene': 'Sección',
  'palette.scenes': 'Secciones y notas',
  'palette.newScene': 'Nueva sección',
  'palette.splitScene': 'Dividir la sección en el cursor',
  'palette.mergeScene': 'Unir con la sección siguiente',
  'palette.trashScene': 'Mover la sección a la papelera',
  'inspect.docs.title': 'Secciones y notas enviadas',
  'replace.scopes.scene': 'Esta sección',
  'replace.replaced':
    '{n} coincidencia reemplazada. La sección tiene una instantánea de justo antes. | {n} coincidencias reemplazadas. Cada sección cambiada tiene una instantánea de justo antes.',
  'replace.skippedLocked':
    'Una sección bloqueada se dejó como estaba. | {n} secciones bloqueadas se dejaron como estaban.',
  'inbox.to.scene': 'Nueva sección en',
  'inbox.filed.scene': 'Archivado como la sección “{title}”.',
  'history.scenes': '{n} sección | {n} secciones',
  'progress.partEmpty': '{percent} %, {n} sección vacía | {percent} %, {n} secciones vacías',
  'progress.shareHint':
    'Su parte de {part}: {words} palabras en {n} sección. Fija la meta propia de la sección en su panel de detalles. | Su parte de {part}: {words} palabras en {n} secciones. Fija la meta propia de la sección en su panel de detalles.',
  'progress.aimLabel': '{words} de las {aim} palabras que busca esta sección',
  'sprint.onScene': 'Sprint en esta sección, {minutes} min',
  'sprint.noteHint':
    'Dónde lo dejaste, qué viene después. Aparece cuando vuelvas a abrir esta sección.',
  'sprint.onSceneLeft': 'Sprint en esta sección, {minutes} min, faltan {n} palabras',
  'whiteboard.scenes': 'Secciones y notas',
  'whiteboard.empty':
    'Una pizarra vacía. Añade notas, secciones, fichas e imágenes, traza flechas entre ellas y luego aplica el orden al manuscrito.',
  'whiteboard.everyScene': 'Colocar todas las secciones',
  'whiteboard.makeScene': 'Convertir en sección',
  'whiteboard.madeScene': '{title} ahora es una sección en {chapter}.',
  'whiteboard.sceneCardAt': '{title}, sección {n} del capítulo {chapter}. {synopsis}',
  'whiteboard.sceneCardLoose': '{title}, sección {n}. {synopsis}',
  'whiteboard.positionLoose': 'Sección {n}',
  'whiteboard.missingScenes':
    '{n} sección no está en la pizarra. | {n} secciones no están en la pizarra.',
  'whiteboard.sceneTitle': 'Título de la sección',
  'whiteboard.sceneCreate': 'Crear la sección',
  'whiteboard.sceneCard': '{title}, sección. {synopsis}',
  'whiteboard.picker.docs': 'Añadir secciones y notas',
  'whiteboard.commitView.intro':
    'Las tarjetas de sección fijan el orden de sus secciones en el libro. Un grupo con el nombre de un capítulo envía sus secciones al principio de ese capítulo, y un grupo con un nombre nuevo se convierte en un capítulo nuevo. Las secciones que no están en la pizarra se quedan donde están.',
  'whiteboard.commitView.moves': '{n} sección se mueve. | {n} secciones se mueven.',
  'whiteboard.commitView.noScenes': 'Aún no hay tarjetas de sección en la pizarra.',
  'whiteboard.commitView.done':
    'Orden del manuscrito actualizado: {n} sección movida. | Orden del manuscrito actualizado: {n} secciones movidas.',
  'board.start.blankText': 'Un capítulo y una sección. Planifica sobre la marcha.',
  'board.start.shiroText': 'Di de qué trata el libro. Shiro sugiere capítulos y secciones.',
  'board.outline.scenes': '{n} sección | {n} secciones',
  'board.splitAtBreak': 'Dividir en el salto de sección',
  'board.splitHelp':
    'El texto se corta aquí. Divídelo en dos secciones; antes se hace una instantánea.',
  'board.gaps.away':
    '{who} está ausente {n} sección después de “{title}” | {who} está ausente {n} secciones después de “{title}”',
  'board.gaps.pov':
    'Ninguna sección desde el punto de vista de {who} durante {n} sección después de “{title}” | Ninguna sección desde el punto de vista de {who} durante {n} secciones después de “{title}”',
  'board.gaps.flat':
    '{n} sección tranquila seguida desde “{title}” | {n} secciones tranquilas seguidas desde “{title}”',
  'board.gaps.still':
    '{n} sección en la que nada gira, desde “{title}” | {n} secciones seguidas en las que nada gira, desde “{title}”',
  'board.suggest.discussAsk': '¿Qué sección falta después de {title}?',
  'board.suggest.ask': 'Sugerir secciones',
  'board.suggest.busy': 'Sugiriendo secciones…',
  'board.suggest.card': 'Sección sugerida: {title}',
  'board.suggest.add': 'Añadir sección',
  'board.suggest.failed.model': 'Elige un modelo para sugerir secciones.',
  'board.suggest.failed.none': 'Shiro no encontró ninguna sección que falte.',
  'board.suggest.failed.error': 'Shiro no pudo sugerir secciones. Vuelve a intentarlo.',
  'board.reading.showScenes': 'Mostrar secciones',
  'board.reading.name': 'Capítulo o sección',
  'board.charts.empty': 'Aún no hay nada que dibujar para estas secciones.',
  'board.charts.at': 'Sección o capítulo',
  'board.charts.marks.cast': 'En la sección',
  'board.chosen': '{n} secciones elegidas',
  'board.onScenes': 'En {n} secciones',
  'board.empty': 'Aún no hay secciones. Pulsa {keys} para empezar una.',
  'board.emptyPlain': 'Aún no hay secciones.',
  'board.cannotMove': 'Tu rol no te permite mover esta sección a {chapter}.',
  'board.mergeNotAllowed': 'Tu rol no te permite unir estas secciones.',
  'board.scenes': '{n} sección | {n} secciones',
  'board.toolsTitle': 'Herramientas que leen las propiedades de las secciones',
  'board.toolInfo.timeline': 'Las secciones en el orden en que ocurren las cosas',
  'board.toolInfo.grid': 'Un punto clave por trama, sección a sección',
  'board.noMatch': 'Ninguna sección coincide con estos filtros.',
  'board.newScene': 'Sección',
  'board.newSceneIn': 'Nueva sección en {chapter}',
  'board.newSceneTitle': 'Título de la nueva sección en {chapter}',
  'board.composerHint':
    'Intro añade la sección y empieza otra; sin título, Shiro la numera. Mayús e Intro la añaden y muestran sus detalles. Escape cancela.',
  'board.statusLine': 'Secciones por estado en {chapter}: {list}',
  'board.cardHelp':
    'Intro abre la sección. Mayús y Espacio muestran un vistazo. La barra espaciadora la toma para moverla con las flechas. Un clic la muestra en el panel y Escape cierra el panel.',
  'board.drag.landsMany': '{n} secciones quedan en {chapter}',
  'board.drag.movedMany': 'Se movieron {n} secciones a {chapter}',
  'board.drag.pickedMany': '{n} secciones tomadas con {title}.',
  'board.insertHere': 'Nueva sección aquí',
  'board.insertAfter': 'Nueva sección después de {title}',
  'board.mergeNext': 'Unir con la sección siguiente',
  'board.merged':
    '{title} contiene ahora el texto de {n} secciones. Las demás están en la papelera.',
  'board.mergeLocked': 'Una sección bloqueada no se puede unir.',
  'board.allScenes': 'Todas las secciones',
  'board.gridView.filter': 'Mostrar solo las secciones de esta trama',
  'board.gridView.showAll': 'Mostrar todas las secciones',
  'board.gridView.idle': 'Esta sección no hace avanzar ninguna trama',
  'board.gridView.taken': 'Esa sección ya tiene un punto clave en esta trama.',
  'board.gridView.hint':
    'Haz clic en una celda para escribir un punto clave. Arrastra un punto clave, o pulsa Alt con las flechas, para moverlo a otra sección. Vacía un punto clave para quitarlo.',
  'board.timelineView.pathHint':
    'Una línea que recorre las secciones en el orden del libro. Donde retrocede, el libro vuelve atrás en el tiempo.',
  'board.timelineView.empty':
    'Da a cada sección un tiempo de la historia, como 1912-04-14, 1912-04-14 22:00 o Día 3, y la Cronología dibujará el libro tal como ocurre, no como se lee.',
  'board.timelineView.fillHint':
    'Shiro lee con IA cada sección sin tiempo de la historia y lo rellena donde el texto dice cuándo ocurre. También rellena el punto de vista, los personajes y el lugar si están vacíos.',
  'board.timelineView.sample.alt':
    'Una Cronología de ejemplo: dos carriles, Ana y Tom, a lo largo de cuatro días. La sección 4 es un flashback situado años antes; la sección 6 aún no tiene tiempo de la historia y espera después de la sección 5.',
  'board.timelineView.sample.points.placed':
    'Una sección aún sin tiempo de la historia espera, con línea discontinua, después de la que la precede en el libro.',
  'board.timelineView.setFirst': 'Fijar el tiempo de la historia de la primera sección',
  'board.timelineView.noneShown':
    'Ninguna sección que muestra el filtro tiene tiempo de la historia.',
  'board.timelineView.placed':
    '{title}, aún sin tiempo de la historia, después de la sección que la precede en el libro',
  'board.timelineView.placedOther':
    '{title}, {time}, fechada de otra forma que la mayoría, después de la sección que la precede en el libro',
  'board.timelineView.hint':
    'Arrastra una sección a otro momento, o pulsa Alt con las flechas, para cambiar su tiempo de la historia. Intro la abre.',
  'board.timelineView.placedHint':
    'Una sección con línea discontinua aún no tiene tiempo de la historia: espera después de la sección que la precede en el libro.',
  'board.table.label': 'Secciones del libro',
  'board.table.help':
    'Las flechas se mueven entre celdas. Intro o escribir edita una celda, Escape sale de ella. La barra espaciadora muestra la sección en el panel; sobre su número, la barra espaciadora toma la sección para moverla. Alt y las flechas mueven una sección. Mayús y las flechas eligen varias secciones, cuyas celdas cambian juntas.',
  'board.table.many': 'Cambia {n} secciones',
  'board.table.sortedNote': 'Las secciones se mueven en el orden del libro.',
  'board.table.sortedNoMove': 'Vuelve al orden del libro para mover secciones.',
  'board.table.scenes': '{n} sección | {n} secciones',
  'board.table.total': '{n} sección | {n} secciones',
  'board.table.newPlaceholder': 'Título de la nueva sección, o Intro para numerarla',
  'board.table.composerHint':
    'Escribe el título de la sección, o déjalo vacío para que Shiro la numere. Intro la añade y empieza otra, Tab la añade y pasa a su descripción, Mayús e Intro la añaden y muestran sus detalles, Escape cancela.',
  'board.table.setMany': '{column} fijado en {n} secciones',
  'scene.details': 'Detalles de la sección',
  'scene.formatSoonPoetry':
    'La poesía aún no tiene su propio editor. Mientras tanto, esta sección se escribe como prosa.',
  'scene.castShort': 'En la sección',
  'scene.synopsisPlaceholder': '¿Qué pasa en esta sección?',
  'scene.help.status':
    'En qué punto de tu trabajo está la sección, desde la primera idea hasta la versión final. Los pasos los eliges en Propiedades.',
  'scene.help.label':
    'Un color propio para distinguir secciones de un vistazo: una subtrama, un hilo, un día.',
  'scene.help.keywords':
    'Etiquetas libres para encontrar y filtrar secciones más tarde. Añade tantas como quieras.',
  'scene.help.inBook':
    'Si la sección forma parte del libro. Desactivada, se queda en el proyecto pero se excluye al exportar o publicar.',
  'scene.help.pov': 'El personaje a través de cuyos ojos vemos la sección.',
  'scene.help.cast': 'Los personajes que están presentes en la sección.',
  'scene.help.mentioned': 'Personajes de los que se habla en la sección pero que no están.',
  'scene.help.location': 'Dónde transcurre la sección.',
  'scene.help.storyTime':
    'Cuándo ocurre la sección en el tiempo de la propia historia: “Día 3, de noche”, “12 de mayo de 1944”. La Cronología ordena las secciones así.',
  'scene.help.frame':
    'Si la sección ocurre en el presente de la historia o es un flashback, un sueño, un relato dentro de la historia…',
  'scene.help.sees':
    'Lo que Shiro puede leer de esta sección: con cada mensaje, solo cuando lo necesite o nunca.',
  'scene.help.words': 'Cuántas palabras tiene ahora la sección.',
  'scene.help.target': 'Cuántas palabras quieres escribir para esta sección.',
  'scene.help.beat': 'El punto clave de la estructura del libro que empieza en esta sección.',
  'scene.help.format': 'Cómo está escrita la sección: prosa, guion, obra de teatro o poesía.',
  'scene.sync.why':
    'Shiro lee la sección y actualiza esto mientras escribes. Si lo editas, pasa a ser tuyo.',
  'scene.sync.reading': 'Shiro está leyendo esta sección…',
  'scene.sync.stopHere': 'Solo en esta sección',
  'scene.sync.stopHereHint': 'Las demás secciones siguen sincronizadas.',
  'scene.sync.stopEverywhere': 'En todas las secciones',
  'read.readScene': 'Leer la sección en voz alta',
  'read.scene': 'Sección',
  'read.inChapter': '{chapter} · sección {n} de {total}',
  'read.inBook': 'El libro · sección {n} de {total}',
  'write.menuGroups.scene': 'Sección',
  'write.untitled': 'Sección sin título',
  'write.titleLabel': 'Título de la sección',
  'write.newScene': 'Nueva sección',
  'write.outlineNew.scene': 'Sección',
  'write.new.main.scene': 'Nueva sección',
  'write.new.aliases.scene': 'nueva sección, nueva escena, new section, new scene',
  'write.upload.marker': 'Línea de cambio de sección',
  'write.upload.asScenes': 'Llega como secciones, en un capítulo donde puedes escribir.',
  'write.firstScene': 'Sección 1',
  'write.changedOutside': 'Esta sección cambió fuera de Shiro y se volvió a cargar.',
  'write.pickScene': 'Ir a la sección',
  'write.snapshotsTaken': 'Se hicieron instantáneas de {n} secciones.',
  'write.snapshotMany': 'Instantánea de {n} secciones',
  'write.step.nav': 'Secciones anterior y siguiente',
  'write.step.prevLabel': 'Sección anterior: {title}',
  'write.step.nextLabel': 'Sección siguiente: {title}',
  'write.step.position': 'Sección {at} de {of}',
  'write.lastScene': 'Esta es la última sección del libro.',
  'write.firstSceneReached': 'Esta es la primera sección del libro.',
  'write.loadFailed':
    'Shiro no pudo abrir esta sección completa ({got} de {expected} palabras), así que es de solo lectura y el archivo se deja como estaba.',
  'write.conflict.title':
    'Esta sección cambió fuera de Shiro mientras escribías. El guardado está en pausa.',
  'write.coMerged': 'Los cambios hechos en otro lugar se fusionaron con esta sección.',
  'write.longScene.title':
    'Esta sección tiene {words} palabras, un libro entero: a esta extensión, escribir se vuelve lento. ¿Dividirla en una sección por capítulo? No se pierde nada y una instantánea la conserva entera.',
  'write.longScene.noChapters':
    'Esta sección tiene {words} palabras, un libro entero: a esta extensión, escribir se vuelve lento. Empieza cada capítulo con un título (# Capítulo uno) y Shiro podrá dividirla en una sección por capítulo.',
  'write.longScene.split': 'Dividir en {n} secciones',
  'write.longScene.done':
    'Dividida en {n} secciones, una por capítulo. La sección completa está en sus instantáneas.',
  'write.longScene.failed': 'No se pudo dividir la sección. No se cambió nada.',
  'write.saveStatus.hint.paused':
    'Esta sección cambió en otro lugar. Elige encima del texto qué versión conservar.',
  'write.menu': 'Opciones de la sección',
  'write.noSnapshots': 'Aún no hay instantáneas de esta sección.',
  'write.merged': '{title} se unió a esta sección. Su archivo está en la papelera.',
  'write.noNextScene': 'Ninguna sección sigue a esta en su capítulo.',
  'write.restructureLocked': 'Esta sección está bloqueada. Desbloquéala para dividirla o unirla.',
  'write.cloudHistoryHint':
    'Instantáneas de esta sección que Shiro Cloud conservó durante 90 días.',
  'world.threadsPage.lede':
    'Los misterios, las promesas y las relaciones que los lectores siguen de un libro a otro, con la sección que abre cada uno y la que lo resuelve. Pertenecen a la serie, así que todos los libros los ven.',
  'world.scan.lede':
    'Fichas y datos nuevos que Shiro encontró en tus secciones, cada uno con la frase de la que sale. Nada cambia en el Mundo hasta que lo aceptes.',
  'world.scan.ledeAuto':
    'En modo automático, Shiro añade fichas y datos nuevos de tus secciones a medida que los encuentra. Aparecen aquí para que puedas revisarlos.',
  'world.scan.scanning': 'Leyendo las secciones modificadas',
  'world.scan.failed': 'Shiro no pudo leer las secciones. Inténtalo de nuevo.',
  'world.rule.hint':
    'Cuando lo pides en Mundo › Comprobaciones, Shiro lee las secciones que nombran esta ficha o uno de sus alias y señala los pasajes que rompen la regla.',
  'world.trackers.editHint':
    'El front matter nombra sus datos, comprobaciones y vistas; el texto de debajo es el prompt con el que Shiro lee cada sección. Un seguimiento sin prompt contiene lo que anotas a mano.',
  'world.trackers.try': 'Probar en esta sección',
  'world.trackers.scene': 'Sección',
  'world.trackers.nothing': 'No encuentra nada en esta sección.',
  'world.continuity.rulesReading': 'Leyendo las secciones que las nombran…',
  'world.map.asOf': 'En la sección {n}: {title}',
  'world.map.asOfScene': 'en la sección {n}',
  'world.map.scenes': '{n} sección | {n} secciones',
  'world.map.together': '{n} sección juntos | {n} secciones juntos',
  'world.map.focus.showScenes': 'Mostrar las secciones',
  'world.map.focus.hideScenes': 'Ocultar las secciones',
  'world.map.time.valueScene': '{where}, sección {s} de {n}',
  'world.map.time.follow': 'Seguir la sección que estoy escribiendo',
  'world.map.time.marks':
    'Los puntos marcan secciones donde una relación empieza, cambia o termina',
  'world.map.changed.open': 'Abrir la sección',
  'world.map.suggest.text':
    '{a} y {b} comparten {n} secciones, pero no están relacionados en el mapa.',
  'world.map.suggest.label': '{n} secciones juntos',
  'world.map.start.intro':
    'Shiro encontró estos nombres en tus secciones. Marca los que importan y pasarán al mapa.',
  'world.calendarMonths.iso':
    'Las secciones del libro tienen fechas ISO: aquí aparecen en el calendario gregoriano. Un calendario propio del Mundo, una vez que el libro lee en él los tiempos de la historia, muestra sus meses en su propia página.',
  'world.calendarMonths.monthScenes':
    '{month}, sin secciones | {month}, una sección | {month}, {n} secciones',
  'world.calendarMonths.days':
    'Una sección está fechada en días de la historia y no tiene día en el calendario. | {n} secciones están fechadas en días de la historia y no tienen día en el calendario.',
  'world.panel.scenes': 'Secciones',
  'world.panel.scenesHere':
    'Aparece en {n} sección de este libro. | Aparece en {n} secciones de este libro.',
  'world.panel.nothingFound':
    'Nada pendiente para esta ficha. Buscar novedades del Mundo lee las secciones modificadas.',
  'world.panel.noChanges':
    'Nada cambia para esta ficha a lo largo del libro. En la página, ⋯ › Cambios desde una sección… de un campo añade un paso.',
  'world.panel.strip.pov': 'Punto de vista en {n} sección. | Punto de vista en {n} secciones.',
  'world.panel.strip.setHere':
    'Transcurre aquí en {n} sección. | Transcurre aquí en {n} secciones.',
  'world.panel.strip.named': 'aparece en {n} sección | aparece en {n} secciones',
  'world.panel.strip.cardScenes': '{hits} de {total} sección | {hits} de {total} secciones',
  'world.panel.lines.comments': '{n} abierto en sus secciones | {n} abiertos en sus secciones',
  'world.panel.tips.scenes': 'Las secciones que nombran esta ficha.',
  'world.panel.tips.changes':
    'Lo que cambia para esta ficha a lo largo del libro, y desde qué sección.',
  'world.panel.tips.shiro':
    'Datos que Shiro encontró en tus secciones, a la espera de que los aceptes.',
  'world.panel.tips.comments': 'Comentarios en las secciones que nombran esta ficha.',
  'world.scenesN': '{n} sección | {n} secciones',
  'world.asOf.scene': 'Sección {n}: {title}',
  'world.changes.fromScene': 'Cambios desde una sección…',
  'world.changes.scene': 'Desde la sección',
  'world.maps.noJourney': 'Ninguna sección hasta aquí tiene una ubicación para este personaje.',
  'world.rename.body':
    '{name} aparece {n} vez en este libro. ¿Cambiarlo también por {to} en el texto? Antes se guarda una instantánea de cada sección modificada. | {name} aparece {n} veces en este libro. ¿Cambiarlo también por {to} en el texto? Antes se guarda una instantánea de cada sección modificada.',
  'authorship.panel.here': 'Esta sección',
  'authorship.dock.scene': 'Esta sección',
  'authorship.replay.lede':
    'La escritura de esta sección, reproducida a partir del registro de autoría.',
  'authorship.replay.empty':
    'Aún no hay nada registrado para esta sección. Su escritura aparecerá aquí mientras trabajas en ella.',
  'authorship.publish.scenes': 'Secciones',
  'authorship.publish.noScenes': 'Aún no hay secciones.',
  'authorship.publish.reportLede':
    'Un registro de cómo se escribió este libro, para lectores, una editorial o un programa de autoría humana: la proporción de cada origen, las sesiones de escritura y una huella del texto de cada sección. Shiro lo firma en este dispositivo.',
  'authorship.publish.matches': '{n} de {of} secciones tienen el mismo texto en este libro.',
  'authorship.publish.clearHint':
    'Elimina el registro de autoría de todas las secciones de este proyecto. El texto queda como está.',
  'authorship.publish.clearConfirm':
    'Se eliminan los orígenes y el historial de escritura de cada sección. Su texto se conserva y, a partir de ahora, cuenta como sin registrar.',
  'authorship.publish.scene': 'Sección',
  'authorship.publish.verifyHow':
    'La versión JSON de este informe lleva una firma. Ábrela en Shiro (Publicar, Registro de autoría) o ejecuta shiro verify sobre ella para comprobar que no ha cambiado. La huella de cada sección es el SHA-256 de su texto sin formato.',
  'publish.storyTime.hint':
    'El calendario en que se leen los tiempos de la historia. Sin ninguno, las secciones usan fechas ISO (1912-04-14) o días de la historia (Día 3). Lo comparten los coautores.',
  'publish.export.sceneBreak': 'Separador de sección',
  'publish.export.copies.hints.zip':
    'Un zip de la carpeta Markdown, con todo lo que guarda Shiro: capítulos y secciones, notas, {notebook}, el Tablero, el historial, los comentarios y los ajustes. Importar lo recupera entero, aquí o en otro equipo, y cualquier editor puede abrirlo.',
  'publish.export.copies.hints.outline':
    'Capítulos y secciones con palabras, estado, etiqueta y descripción.',
  'publish.export.design.sceneBreak': 'Entre secciones',
  'publish.export.design.element.break': 'Separador de sección',
  'publish.translate.estimate':
    '{words} palabras por traducir en {scenes} secciones, con {model}. Unos {cost}.',
  'publish.translate.estimateFree':
    '{words} palabras por traducir en {scenes} secciones, con {model}. Gratis en este equipo.',
  'publish.translate.working': 'Traduciendo, {done} de {total} secciones.',
  'publish.translate.hint':
    'Los párrafos que escribe Shiro cuentan como texto generado por IA en ese idioma, aunque los reescribas; el informe de uso de IA del original deja fuera las traducciones. Las secciones ocultas para Shiro nunca se envían.',
  'publish.translate.view.updateAll': 'Actualizar {n} en esta sección',
  'publish.translate.view.translateScene': 'Traducir esta sección',
  'publish.translate.view.prev': 'Sección anterior',
  'publish.translate.view.next': 'Sección siguiente',
  'publish.translate.view.hidden': 'Esta sección está oculta para Shiro: escribe tú su traducción.',
  'publish.translate.view.empty': 'Esta sección aún no tiene texto.',
  'publish.aiReport.scenes': 'Por sección',
  'publish.aiReport.scene': 'Sección',
  'publish.ai.lede':
    'Shiro lee cada sección cuando se asienta y rellena lo que tú no has rellenado: su descripción, punto de vista, personajes, lugar y momento. Cada valor conserva las palabras de las que salió. Estos ajustes pertenecen a este proyecto y se sincronizan con él. Tus modelos están en Shiro AI › Modelos.',
  'publish.trash.kinds.scene': 'Sección',
  'publish.review.noChapters': 'Este libro aún no tiene capítulos con secciones.',
  'import.split': 'Dividir en secciones en',
  'import.splits.marker': 'Líneas de separación de sección (* * * o #)',
  'starts.outline.done':
    'He puesto un esquema en el Tablero: {chapters} capítulos y {scenes} secciones, como tarjetas punteadas. Nada entra en el libro hasta que lo guardes. Dime qué cambiar.',
  'ideas.chapter.label': 'Nombres para este capítulo, a partir de sus secciones',
  'plugins.board.divider':
    '{title}, {detail}. Arrástralo a una sección, o pulsa Alt con una tecla de flecha, para mover dónde empieza.',
  'plugins.board.changed': '{plugin} cambió {n} sección. | {plugin} cambió {n} secciones.',
  'templates.skipped':
    'Se ha dejado fuera de la nueva sección, porque este libro no tiene ningún campo ni trama con ese nombre: {names}.',
  'templates.project.groups.outline.hint':
    'Lo que contiene el archivador y cómo se ordenan las secciones: títulos, tramas, campos, etiquetas y palabras clave.',
  'templates.project.keep.binder':
    'Archivador: títulos de partes, capítulos y secciones, la plantilla propia de cada capítulo y las notas por su título',
  'templates.project.keep.synopses':
    'Las sinopsis y los puntos clave de las secciones, como preguntas guía para el siguiente libro',
  'templates.project.keep.details':
    'La disposición de los detalles de la sección: sus categorías y lo que muestra cada una',
  'templates.project.keep.templatesNone':
    'Las opciones predeterminadas de este libro para nuevas secciones, fichas y notas',
  'templates.project.never':
    'Nunca se incluyen el texto, lo que dicen las notas, los comentarios, lo que contienen las fichas ni los valores de las secciones.',
  'templates.newScene': 'Nueva sección desde una plantilla',
  'templates.folderDefault.menu': 'Las nuevas secciones aquí usan…',
  'templates.folderDefault.current': 'Las nuevas secciones aquí usan {name}',
  'templates.folderDefault.currentBook':
    'Las nuevas secciones aquí usan la predeterminada del libro',
  'templates.save.title.scene': 'Guardar esta sección como plantilla',
  'templates.save.hint.chapter':
    'Se conservan los títulos de sus secciones, con lo que marques de sus puntos de vista y detalles. Su texto, nunca.',
  'templates.save.keep.synopsis': 'Descripción, como pregunta guía para la de la siguiente sección',
  'templates.addFromTemplate.keeps': 'Tus capítulos, secciones y texto se quedan como están.',
  'templates.addFromTemplate.makes':
    'Este libro aún está vacío: la plantilla lo crea, capítulos y secciones incluidos.',
  'templates.addFromTemplate.defaultsHint':
    'Lo que usan Nueva sección, Nueva ficha y Nueva nota en este libro. Desmarca una para dejarla como está.',
  'templates.addFromTemplate.defaultTargets.scene': 'Nuevas secciones',
  'templates.settings.intro':
    'Las plantillas de capítulo, sección, ficha y nota que este libro guarda en su carpeta Plantillas. Aparecen primero en Nuevo capítulo, Nueva sección, Nueva ficha y Nueva nota, con la predeterminada arriba.',
  'templates.settings.kinds.scene': 'Plantillas de sección',
  'templates.settings.kindOne.scene': 'Sección',
  'templates.settings.defaultFor.scene': 'Predeterminada para nuevas secciones',
  'templates.settings.rowHint':
    'Las plantillas de sección, ficha y nota de este libro, y las que usan Nueva sección, Nueva ficha y Nueva nota.',
  'templates.editing.hint':
    'Una plantilla no guarda texto: las preguntas guía de una sección vienen de su plantilla de sección, en Ajustes › Libro › Plantillas.',
  'templates.share.kinds.scene': 'Una plantilla de sección',
  'templates.chapter.scenes': 'Ninguna sección. | Una sección. | {n} secciones.',
  'templates.questions.title.scene': 'Nueva sección desde {name}',
  'templates.questions.scenes': 'Secciones',
  'templates.questions.confirm.scene': 'Crear la sección',
  'labelMenu.empty':
    'Una etiqueta da a la sección su color en el Tablero. Escribe un nombre para crear una.',
  'labelMenu.used':
    'La usa {count} sección. Se quedará sin etiqueta. | La usan {count} secciones. Se quedarán sin etiqueta.',
  'values.labelsHint':
    'Categorías de colores para las secciones. Cambiar el nombre de una etiqueta o eliminarla cambia todas las secciones que la usan.',
  'values.statusesHint':
    'En qué punto de tu flujo de trabajo está cada sección, por orden. Las nuevas secciones empiezan con el primer estado.',
  'values.keywordsHint':
    'Marcas de las que una sección puede tener varias, como un tema, un motivo o un hilo. Cambiar el nombre de una o eliminarla cambia todas las secciones que la tienen.',
  'values.updated': 'Guardado. {n} sección actualizada. | Guardado. {n} secciones actualizadas.',
  'values.deleteText.label':
    '{n} sección usa la etiqueta “{name}”. Elige una etiqueta para ella. | {n} secciones usan la etiqueta “{name}”. Elige una etiqueta para ellas.',
  'values.deleteText.status':
    '{n} sección tiene el estado “{name}”. Elige un estado para ella. | {n} secciones tienen el estado “{name}”. Elige un estado para ellas.',
  'values.deleteText.keyword':
    '{n} sección tiene la palabra clave “{name}”. Elige otra palabra clave para darle en su lugar, o ninguna. | {n} secciones tienen la palabra clave “{name}”. Elige otra palabra clave para darles en su lugar, o ninguna.',
  'drag.kind.scene': 'Sección',
  'drag.kind.chapter': 'Capítulo · {n} sección | Capítulo · {n} secciones',
  'drag.lastScene': 'Copiado en {notebook} como {name}. El libro conserva su última sección.',
  'notebook.about.people':
    'Personajes o personas reales, y grupos. Punto de vista, En la sección y Mencionados en las secciones. El mapa de relaciones.',
  'notebook.about.places': 'Lugares, y el Lugar de cada sección.',
  'notebook.about.timeline':
    'Acontecimientos y calendarios, Tiempo de la historia y Marco en las secciones. Comprobaciones y seguimientos.',
  'notebook.offScenes':
    '{n} sección tiene valores en sus detalles. | {n} secciones tienen valores en sus detalles.',
  'notebook.offClean': 'Desactivar y borrar los valores de las secciones',
  'properties.tabs.scene': 'Secciones',
  'fields.defaultOn': 'Activado para nuevas secciones',
  'fields.defaultHint':
    'Con qué empiezan las nuevas secciones. Las secciones que ya tienes conservan el suyo.',
  'fields.inDetails': 'Mostrar en los detalles de la sección',
  'fields.hint':
    'Todos los campos que puede tener una sección, agrupados como los muestran los detalles de la sección. Arrastra un campo para moverlo. El modo lista muestra cada campo como una columna.',
  'fields.synced':
    'Shiro lo mantiene sincronizado en cada sección. Haz clic para dejar de hacerlo.',
  'fields.unsynced':
    'No se mantiene sincronizado. Haz clic para que Shiro lo sincronice en cada sección.',
  'fields.hide': 'Ocultar en los detalles de la sección',
  'fields.list': 'Detalles de la sección',
  'fields.deleteText':
    '{n} sección tiene un valor en {name}. Eliminar el campo lo quita de esa sección. | {n} secciones tienen un valor en {name}. Eliminar el campo lo quita de esas secciones.',
  'fields.deleteChoice':
    '{n} sección tiene {name} como {field}. Se quedará sin ninguno. | {n} secciones tienen {name} como {field}. Se quedarán sin ninguno.',
  'fields.filterLabel': 'Filtrar por campos de sección',
  'fields.filledBy': 'Lo rellena Shiro a medida que cada sección se asienta',
  'fields.question': '¿Qué debería responder Shiro en {name} para cada sección?',
  'fields.filledOn': 'Shiro rellena {name} a medida que cada sección se asienta',
  'settings.notifications.peopleHints.takes':
    'Una alternativa de una sección hecha por un agente, en En tu libro.',
  'settings.editor.viewHint':
    'El libro entero como un solo texto, o una sección cada vez. Un libro puede elegir el suyo en Publicar, en Escritura.',
  'settings.editor.viewValues.scene': 'Una sección',
  'settings.editor.focusAnywhereHint':
    'Desplazamiento de máquina de escribir y atenuación también en la sección y en la vista continua.',
  'settings.editor.continueHint': 'Ofrecer Continuar al final de una sección',
  'settings.editor.liveCountHint':
    'Palabras en la sección, la selección, el capítulo y el libro, y la meta de la sección.',
  'settings.actions.builtin.draft-notes.hint':
    'Prepara cada sección de un primer borrador y lleva el hilo del libro',
  'settings.actions.builtin.suggested-scenes.title': 'Secciones sugeridas',
  'settings.actions.builtin.suggested-scenes.hint': 'Secciones que quizá le falten al esquema',
  'settings.actions.builtin.reading.title': 'Lectura de secciones',
  'settings.actions.builtin.reading.hint':
    'Rellena los detalles de cada sección a medida que se asienta',
  'settings.actions.drawer.wholeScene': 'Una sección entera se ejecuta con {model}.',
  'settings.actions.runOn.settle': 'Cuando una sección se asienta',
  'settings.actions.readsValues.scene': 'La sección',
  'settings.actions.resultValues.data': 'Datos de la sección',
  'settings.actions.toValues.fields': 'Campos de sección',
  'settings.shortcuts.keepGhostAlternative':
    'Conservar el texto de Shiro como alternativa de la sección',
  'settings.shortcuts.find': 'Buscar en la sección',
  'settings.shortcuts.findReplace': 'Buscar y reemplazar en la sección',
  'settings.shortcuts.nextScene': 'Sección siguiente',
  'settings.shortcuts.previousScene': 'Sección anterior',
  'settings.shortcuts.print': 'Imprimir la sección',
  'settings.shortcuts.tabFind': 'Ir a una sección, una nota o una ficha',
  'settings.skills.learn.intro':
    'Shiro lee secciones que escribiste y redacta una habilidad de voz: léxico, ritmo, punto de vista y tiempo verbal, diálogo y las palabras que nunca usas. Escribir y Reescribir la siguen, y Desvío de voz compara las secciones con ella. Puedes editarla antes de guardarla.',
  'settings.skills.learn.bookHint': 'Se usa en cada sección que no tiene voz propia.',
  'settings.skills.learn.povHint':
    'Se usa solo en las secciones narradas desde el punto de vista de {name}, en lugar de la voz del libro.',
  'settings.skills.learn.noScenes':
    'Aún no hay secciones con texto. Pega o sube algo escrito más abajo.',
  'settings.skills.learn.cap': 'Shiro lee hasta {n} palabras, una parte de cada sección.',
  'settings.skills.learn.learning': 'Leyendo tus secciones',
  'settings.skills.learn.empty':
    'No queda nada de lo que aprender. Elige secciones que hayas escrito tú, o añade texto.',
  'settings.skills.editor.povHint':
    'Personajes de punto de vista, separados por comas. Sus secciones usan esta voz en lugar de la del libro.',
  'settings.skills.editor.measured':
    'Medido a partir de {n} de tus palabras. Desvío de voz puntúa las secciones según estas medidas.',
  'settings.plugins.templateKinds.template-scenes': 'Secciones',
  'settings.ai.tasks.analysis': 'Rellenar los detalles de la sección en segundo plano',
  'settings.ai.tasks.analysisHint':
    'Lee cada sección cuando dejas de escribir y rellena los campos vacíos: descripción, punto de vista, lugar, tiempo.',
  'settings.ai.tasks.meaningHint':
    'Lee cada sección una vez y después solo lo que cambia, para que ⌘K y Shiro encuentren fragmentos por su significado.',
  'analysis.on.settle': 'Cuando una sección se asienta',
  'analysis.reread.ask':
    'Tu analizador {name} ha cambiado. ¿Volver a leer la sección? Unas {words} palabras. | Tu analizador {name} ha cambiado. ¿Volver a leer las {n} secciones? Unas {words} palabras.',
  'analysis.clear.done': 'Borrado. Las secciones se vuelven a leer a medida que cambian.',
  'analysis.sign.many': 'Leyendo {n} secciones',
  'analysis.sign.offline':
    'Una sección espera a que tengas conexión | {n} secciones esperan a que tengas conexión',
  'analysis.sign.why': 'Para mantener el panel de detalles de la sección al día con el texto.',
  'analysis.sign.stopped': 'Lectura detenida. Las secciones se vuelven a leer cuando cambian.',
  'inline.length.scene': 'El resto de la sección',
  'inline.length.scenes': 'Las secciones siguientes',
  'inline.noBeats': 'Esta sección todavía no tiene puntos clave.',
  'inline.alternativeHint': 'Conservar como alternativa de la sección; el libro queda como está',
  'inline.scopes.scene': 'Esta sección',
  'inline.followBeats': 'Seguir los puntos clave de la sección',
  'inline.notice.proposed':
    'Shiro lo lee de otra manera. Su lectura espera en los detalles de la sección. | Shiro lee {n} campos de otra manera. Sus lecturas esperan en los detalles de la sección.',
  'inline.next.title': 'Escribir las secciones siguientes',
  'inline.next.hint':
    'Shiro hace un borrador de las secciones vacías que tienen descripción o puntos clave; las {n} siguientes están marcadas y puedes marcar más. Cada borrador espera en su sección hasta que lo aceptes.',
  'inline.next.none':
    'Después de esta no viene ninguna sección vacía con descripción o puntos clave.',
  'inline.next.start': 'Escribir 1 sección | Escribir {n} secciones',
  'inline.next.state.running': 'Escribiendo {total} secciones · {n} de {total}',
  'inline.next.state.done':
    '{done} de {total} borradores escritos. Abre una sección para leer su borrador.',
  'inline.next.state.doneFailed':
    '{done} de {total} borradores escritos; 1 sección no se pudo escribir. Abre una sección para leer su borrador. | {done} de {total} borradores escritos; {n} secciones no se pudieron escribir. Abre una sección para leer su borrador.',
  'scenePlan.step.hint':
    'Un paso de {name}. Un paso pertenece a una sola sección: elegirlo aquí lo quita de las demás.',
  'scenePlan.step.at': 'Esta sección: al {pc} %',
  'scenePlan.step.add': 'Hacer de esta sección un paso de {name}',
  'scenePlan.step.off': 'Quitarlo de esta sección',
  'scenePlan.aimPrompt': '¿Qué debe lograr esta sección?',
  'scenePlan.newTip': 'Un consejo para esta sección',
  'beatsCard.hint':
    'Una idea clave por línea. Shiro marca cada una en cuanto la sección la recoge.',
  'beatsCard.structure': 'Estructura de la sección',
  'notes.pin': 'Fijar junto a la sección',
  'notes.linkScene': 'Enlazar con esta sección',
  'notes.unlinkScene': 'Desenlazar de esta sección',
  'notes.linkSearch': 'Buscar una sección o una ficha',
  'notes.linkedScene': 'Esta sección',
  'notes.quickAdd': 'Añadir una nota a esta sección',
  'notes.added': '{title} se añadió a esta sección.',
  'links.scene': 'Sección',
  'bookmarks.empty':
    'Todavía no hay nada destacado. Destaca una sección, una nota o una ficha desde su cabecera.',
  'bookmarks.scene': 'Sección',
  'here.nobody': 'Todavía no hay nadie en esta sección. Añádelos a sus personajes.',
  'here.card': 'Lo que sabe {name} hasta esta sección',
  'here.noChanges': 'Ningún hecho cambia en esta sección.',
  'here.noFindings': 'No hay hallazgos en esta sección.',
  'projectSnapshots.hint':
    'Shiro Cloud guarda el proyecto entero tal como estaba cada hora y cada día. Elige un día para devolverlo todo a ese momento: secciones, notas, Mundo, archivos y ajustes. Una cuenta gratis llega hasta ayer; Shiro Cloud, hasta 90 días atrás.',
  'projectSnapshots.hintStore':
    'Shiro Cloud guarda el proyecto entero tal como estaba cada hora y cada día. Elige un día para devolverlo todo a ese momento: secciones, notas, Mundo, archivos y ajustes.',
  'projectSnapshots.confirmMessage':
    'Cada sección, nota, ficha y archivo vuelve a como estaba entonces, en todos los dispositivos. Lo añadido desde entonces va a la papelera, y el proyecto tal como está ahora se conserva, para que puedas volver a él.',
  'versions.outlineLede':
    'Cada cambio en el esquema, del más reciente al más antiguo. Deshaz cualquiera: lo que vino después se queda. Los cambios del texto están en el Historial de cada sección.',
  'bookPage.cast.scenes': 'Una sección | {n} secciones',
  'scenePage.showScene': 'Volver a {name}, la sección del cursor',
  'scenePage.sceneTab': 'Sección',
  'scenePage.alternativesScenes': 'Una sección con alternativas | {n} secciones con alternativas',
  'scenePage.scene': 'Esta sección',
  'scenePage.tips.note': 'Sus detalles y las secciones con las que está enlazada.',
  'scenePage.tips.findings': 'Marcas y lo que Shiro encontró en esta sección.',
  'scenePage.tips.versions': 'El texto anterior de esta sección y cada cambio que ha tenido.',
  'scenePage.tips.alternatives':
    'Otras tomas de esta sección, todas guardadas. Una está en el libro.',
  'scenePage.tips.structure':
    'La estructura del libro, sus actos y las secciones que llevan cada punto clave.',
  'scenePage.tips.cast': 'Los personajes y lugares del Mundo, según en cuántas secciones aparecen.',
  'agentNews.changed': '{by} cambió esta sección',
  'agentNews.changedWords': '{by} cambió esta sección: {words} palabras',
  'agentNews.board.changed': '{by}: {n} sección cambiada | {by}: {n} secciones cambiadas',
  'alternatives.hint':
    'Tomas de esta sección, todas guardadas. La que está en el libro es la que se compila y se cuenta; abre otra para escribir en ella.',
  'alternatives.empty':
    'Prueba otra toma de esta sección, otro punto de vista u otro final, sin perder esta.',
  'alternatives.overview': 'Secciones con alternativas, y la que cada una tiene en el libro.',
  'alternatives.noneHere': 'Todavía ninguna sección de aquí tiene alternativas.',
  'alternatives.proposeHint':
    'En esta sección sugieres: la nueva alternativa llega al propietario como propuesta.',
  'alternatives.settleText': 'La sección vuelve a tener un solo texto: este, en el libro.',
  'alternatives.taken': 'Esta sección ya tiene una alternativa con ese nombre.',
  'alternatives.limit':
    'Una sección guarda como máximo {n} alternativas. Quédate con una o elimina alguna antes.',
  'alternatives.notAllowed': 'Tu rol no te permite cambiar las alternativas de esta sección.',
  'alternatives.compile.option': '{name}, una sección | {name}, {n} secciones',
  'alternatives.compile.label': 'Alternativas de las secciones',
  'alternatives.compile.inBook': 'La del libro, sección por sección',
  'alternatives.compile.hint':
    'Las secciones sin una alternativa con ese nombre usan la del libro. Para una edición alternativa o el ejemplar de un lector.',
  'alternatives.compile.none': 'Todavía ninguna sección tiene alternativas.',
  'beside.noAlternativeText':
    'Esta sección solo tiene el texto del libro. El panel muestra la siguiente alternativa cuando llegas a una sección que tenga una.',
  'beside.keepThis': 'Mantener esta sección al lado',
  'beside.search': 'Buscar una sección, una nota, una ficha o un archivo',
  'beside.groups.scenes': 'Secciones',
  'beside.kinds.scene': 'Sección',
  'beside.editedThere': 'Solo lectura: el texto también muestra esta sección',
  'itemMenu.newSceneHere': 'Nueva sección en este capítulo',
  'itemMenu.renameScene': 'Cambiar nombre de la sección',
  'itemMenu.scenes': '{n} sección | {n} secciones',
  'itemMenu.trashScenes': 'Mover {n} sección a la papelera | Mover {n} secciones a la papelera',
  'itemMenu.trashed': '{n} secciones movidas a la papelera.',
  'tabs.search': 'Busca una sección, una nota o una ficha, o crea una nueva',
  'tabs.groups.scenes': 'Secciones',
  'tabs.kindScene': 'Sección',
  'live.settingHint':
    'Cada sección abierta muestra lo que escriben los demás en el momento, y a ellos lo que escribes tú. Desactivada: los cambios llegan cuando se guarda una sección.',
  'continuous.scene': 'Sección',
  'continuous.thisSceneAlone': 'Solo esta sección',
  'continuous.scenes': '{n} sección | {n} secciones',
  'continuous.empty': 'Todavía no hay secciones aquí.',
  'continuous.locked': 'Una sección de aquí está bloqueada, así que este texto es de solo lectura.',
  'continuous.blocked':
    'Una edición no puede pasar de una sección a la siguiente. Selecciona dentro de una sola sección.',
  'continuous.changedOutside':
    'Algunas secciones cambiaron fuera de Shiro y se volvieron a cargar.',
  'continuous.someReadOnly':
    'Algunas secciones de aquí son de solo lectura; las demás se pueden editar.',
  'continuous.loadFailed':
    'Shiro no pudo abrir entera una sección de aquí, así que esta vista es de solo lectura y el archivo queda como estaba. | Shiro no pudo abrir enteras {n} secciones de aquí, así que esta vista es de solo lectura y los archivos quedan como estaban.',
  'slash.groups.scene': 'Sección y capítulo',
  'slash.commands.rest-of-scene.title': 'Resto de la sección',
  'slash.commands.rest-of-scene.description':
    'Escribe hasta el final de la sección, punto clave a punto clave.',
  'slash.commands.next-scenes.title': 'Secciones siguientes',
  'slash.commands.next-scenes.description':
    'Hace un borrador de las secciones vacías que siguen, a partir de su descripción y sus puntos clave.',
  'slash.commands.new-scene.title': 'Nueva sección',
  'slash.commands.new-scene.description': 'Empieza una sección después de esta.',
  'slash.commands.split-scene.title': 'Dividir la sección aquí',
  'slash.commands.split-scene.description':
    'Pasa el texto que sigue al cursor a una sección nueva.',
  'slash.commands.merge-scene.title': 'Unir con la sección siguiente',
  'slash.commands.merge-scene.description': 'Une a esta la siguiente sección de este capítulo.',
  'slash.commands.new-chapter.description':
    'Empieza un capítulo después de este, con una primera sección.',
  'slash.commands.section-break.description':
    'Una pausa dentro de la sección, para un salto en el tiempo o de lugar.',
  'slash.commands.snapshot.description': 'Guarda una copia de esta sección tal como está ahora.',
  'slash.commands.scene-index.title': 'En esta sección',
  'slash.commands.snapshot-view.description':
    'Una instantánea con nombre de cada sección mostrada, para comparar o volver a ella.',
  'slash.commands.fix-typography.description':
    'Comillas, rayas, puntos suspensivos y espacios, en la selección o en la sección.',
  'prose.rules.overused':
    'Palabras usadas aquí mucho más que en el resto del libro. Comparadas con todas las secciones de este proyecto.',
  'revise.list.everyScene': 'todas las secciones ({n})',
  'revise.list.keepsCopy': 'Antes guarda una copia de cada sección.',
  'revise.clearConfirm':
    '¿Borrar los colores de {name} y el texto eliminado en todas las secciones? El texto queda como está.',
  'revise.cleared':
    'Colores de {name} borrados en 1 sección. | Colores de {name} borrados en {n} secciones.',
  'revise.panel.doneNext': 'Hecho, siguiente sección',
  'revise.panel.next': 'Siguiente sección',
  'revise.panel.allDone': 'Todas las secciones de esta pasada están hechas.',
  'revise.panel.progress': '{done} de {total} secciones hechas',
  'revise.panel.checklist': 'En esta sección',
  'revise.panel.noScene': 'Abre una sección para marcar su lista de comprobación.',
  'revise.panel.notInPass': 'Esta sección no está en {name}.',
  'revise.panel.step': 'Esta sección en la pasada',
  'revise.panel.tasks': 'Tareas en esta sección',
  'revise.panel.removeConfirm':
    '¿Eliminar {name}? Sus colores y el paso de cada sección en ella también se van. El texto se queda.',
  'revise.panel.emptyText':
    'Una pasada es una lectura enfocada del libro: estructura, secciones, frases, corrección de pruebas. Cada una tiene una lista de comprobación y un color, y lo que cambias en ella se muestra en ese color.',
  'revise.start.scope': 'Qué secciones',
  'revise.start.scopeAll': 'Todas las secciones ({n})',
  'revise.start.checklist': 'Qué comprobar en cada sección',
  'revise.start.sentenceLevel':
    'Pregúntame antes de que Shiro mueva, una o reescriba una sección entera',
  'revise.start.snapshot':
    'Guardar antes una copia de cada sección, para poder comparar o volver atrás',
  'revise.board.through.scene':
    '{done} de {total} sección hecha | {done} de {total} secciones hechas',
  'revise.starters.check': 'Revisa esta sección con la lista de comprobación de {name}',
  'rhythm.notice.hour.body':
    '**Elige la hora a la que sueles escribir**. Un día de escritura en que aún no ha contado nada, ==Shiro te envía entonces una notificación==, con la sección donde lo dejaste.',
  'tour.board.cards.text':
    'Cada columna es un capítulo y cada tarjeta, una sección. Arrastra una tarjeta y el texto se mueve con ella.',
  'tour.board.drawer.text':
    'El panel lateral muestra lo que eliges: los detalles de una sección, sus notas y su historial.',
  'tour.write.outline.text':
    'Capítulos y secciones. Haz clic para saltar, arrastra para reordenar, cambia entre el libro completo y una sección.',
  'tour.write.drawer.text':
    'Lo que pertenece a la sección en la que estás: detalles, notas, comentarios, historial e instantáneas.',
  'tips.list.palette.body':
    '{keys} lo encuentra todo: libros, secciones, fichas, comandos y ayuda.\nEscribe unas letras de lo que buscas y pulsa Intro. ==No necesitas saber dónde está.==',
  'tips.list.trash.body':
    'Una sección o una ficha eliminada ==espera 30 días== en la papelera del libro, en **Publicar**, antes de desaparecer.\nAbre la papelera para leer lo que recortaste o recuperarlo.',
  'tips.list.lenses.body':
    'Tablero, Escribir, el cuaderno y Publicar son ==el mismo libro, visto de cuatro formas==.\n**Un cambio en una se ve en las demás**: mueve una tarjeta en el Tablero y su sección se mueve en Escribir.',
  'tips.list.cards.title': 'Abre una sección desde su tarjeta',
  'tips.list.cards.body':
    '**Haz doble clic en una tarjeta** del Tablero para ==abrir su sección en Escribir==.\nEl Tablero muestra la forma del libro; Escribir guarda las palabras. Ve y vuelve tantas veces como quieras.',
  'tips.list.snapshot.body':
    'Antes de un gran cambio, ==toma una instantánea== de la sección en la que estás con {keys} y ponle un nombre, como “*antes de reescribir*”.\nSi el cambio no funciona, **la instantánea sigue ahí**, en el historial de la sección, para volver a ella.',
  'tips.list.find.body':
    '{keys} busca en la sección en la que estás o en **todo el libro**.\n{replaceKeys} abre Reemplazar, para ==cambiar un nombre o una frase en todas partes a la vez==.',
  'tips.list.inbox.body':
    'La **bandeja de entrada**, a la izquierda, ==atrapa una idea antes de que tenga sitio==.\nAnótala y vuelve a la sección. Ordena la bandeja más tarde, cuando planifiques.',
  'tips.list.drawer.title': 'El panel de detalles sigue a tu sección',
  'tips.list.drawer.body':
    'El panel de detalles ==sigue a la sección en la que estás==: detalles, notas, comentarios e historial.\nVe a otra sección y cambia contigo.',
  'tips.list.board.title': 'Mueve una sección moviendo su tarjeta',
  'tips.list.board.body':
    '==Arrastra una tarjeta para mover su sección==. Su texto se mueve con ella en Escribir.\n**Nada se copia ni se pierde**: es la misma sección, en un sitio nuevo.',
  'library.kinds.scene': 'Secciones',
  'library.kindOf.scene': 'Sección',
  'library.left.scenes': 'Una sección no definitiva | {n} secciones no definitivas',
  'itemMenu.chapterTrashedScenes':
    '«{title}» y su sección movidos a la papelera. | «{title}» y sus {n} secciones movidos a la papelera.',
  'review.keptMany': '{n} sección conservada | {n} secciones conservadas',
  'board.chosenBar.count': 'Una sección | {n} secciones',
  'board.chosenBar.statusSet':
    'Una sección está ahora en «{status}». | {n} secciones están ahora en «{status}».',
  'board.chosenBar.labelSet':
    'Una sección tiene ahora la etiqueta {label}. | {n} secciones tienen ahora la etiqueta {label}.',
  'board.chosenBar.labelCleared':
    'Una sección ya no tiene etiqueta. | {n} secciones ya no tienen etiqueta.',
  'revise.how.revise': 'Sección a sección. Lo que cambias toma el color de la pasada.',
  'revise.readStep.done':
    'Lectura terminada · revisar {n} sección | Lectura terminada · revisar {n} secciones',
  'revise.readStep.doneAll':
    'o revisar todas las secciones de la pasada ({n}) | o revisar todas las secciones de la pasada ({n})',
  'revise.readStep.doneNothing':
    'Lectura terminada · revisar la sección ({n}) | Lectura terminada · revisar todas las secciones ({n})',
  'revise.readStep.narrowed':
    'Revisas la {n} sección que marcaste. | Revisas las {n} secciones que marcaste.',
  'revise.readStep.widen': 'Revisar todas las secciones ({n}) | Revisar todas las secciones ({n})',
  'revise.finish.title': 'La {name} pasó por todas las secciones',
  'revise.list.inScene': 'En cada sección',
  'revise.list.flow.directHint': 'Cada sección de la pasada, una a una, en Revisar.',
  'revise.list.summary.copy.read':
    'Shiro guarda primero una copia de la {n} sección y luego Escribir pasa a Leer. | Shiro guarda primero una copia de las {n} secciones y luego Escribir pasa a Leer.',
  'revise.list.summary.copy.revise':
    'Shiro guarda primero una copia de la {n} sección y luego Escribir pasa a Revisar. | Shiro guarda primero una copia de las {n} secciones y luego Escribir pasa a Revisar.',
  'revise.start.bookChecksHint':
    'Lo que ninguna sección sola puede marcar, como “El punto medio da un giro a la historia”.',
  'settings.actions.builtin.pass-checks.hint': 'Responde a los puntos de una pasada en una sección',
  'revise.ask.asking': 'Shiro está leyendo la sección…',
  'report.plan.lead':
    'Las pasadas que pide este informe, en el orden de una editora: primero la estructura, al final las frases. Cada una cubre solo las secciones de sus hallazgos, que van a la lista de trabajo con ella.',
  'report.plan.scenes': '{n} sección | {n} secciones',
  'write.step.new': 'Nueva sección, capítulo o parte',
  'write.step.newScene': 'Nueva sección',
  'write.step.fromTemplate': 'Nueva sección a partir de una plantilla',
  'write.step.breakMade': 'Nueva sección a partir del separador.',
  'settings.shortcuts.splitHere': 'Dividir la sección en el cursor',
  'slash.commands.start-chapter.description':
    'Esta sección y las siguientes de su capítulo abren un nuevo capítulo.',
  'start.beatsPage.line':
    'Tu esquema está en el libro. Shiro planifica las ideas clave de cada sección a partir de lo que trata. Haz clic en una idea para cambiarla, muévela con Alt y las flechas o usa el ensō junto al título de una sección para planificarla de nuevo.',
  'start.beatsPage.failed': 'Shiro se detuvo en una sección',
  'start.beatsPage.left': '1 sección sin ideas clave | {n} secciones sin ideas clave',
  'start.beatsPage.someFailed':
    '1 sección no se pudo planificar | {n} secciones no se pudieron planificar',
  'start.beatsPage.noSynopsis':
    'Ideas clave listas · 1 sección no tiene sinopsis de la que partir | Ideas clave listas · {n} secciones no tienen sinopsis de la que partir',
  'start.beatsPage.why': 'Shiro no pudo planificar estas secciones.',
  'start.beatsPage.ask':
    '1 sección aún no tiene ideas clave. ¿Escribir el borrador de todos modos? | {n} secciones aún no tienen ideas clave. ¿Escribir el borrador de todos modos?',
  'start.beatsPage.againFailed': 'Shiro no pudo volver a planificar esta sección.',
  'start.beatsPage.contents': 'Secciones',
  // A book of sections plans key points, not beats (docs/start-with-ai, "Beats").
  'start.steps.beats': 'Ideas clave',
  'start.flow.stage.beats': 'Ideas clave',
  'start.strip.filling': 'Ideas clave: {done} de {total}',
  'start.beatsPage.again': 'Planificar de nuevo las ideas clave de {title}',
  'start.beatsPage.fill': 'Planificar las ideas clave',
  'start.beatsPage.sceneFailed': 'Shiro no pudo planificar esta sección.',
  'start.beatsPage.done': 'Ideas clave listas',
  'start.beatsPage.planning': 'Planificando las ideas clave…',
  'start.beatsPage.kicker': 'Con IA · Las ideas clave',
  'beatsCard.add': 'Añadir una idea clave',
  'beatsCard.replan': 'Volver a planear ideas clave',
  'beatsCard.plan': 'Planear ideas clave',
  'beatsCard.options': 'Opciones de las ideas clave',
  'beatsCard.goTo': 'Ir a la idea clave {n} en el texto',
  'beatsCard.first': '¿Qué va primero?',
  'beatsCard.slot': 'Idea clave {n}: {name}',
  'beatsCard.beat': 'Idea clave {n}',
  'beatsCard.title': 'Ideas clave',
  'start.draftPage.line':
    'Shiro escribe cada sección a partir de sus puntos clave, una tras otra, llevando el hilo del libro (dónde está cada uno, qué sabe, qué sigue abierto) y revisando cada capítulo una vez escrito. Cada sección entra en el libro a medida que Shiro la escribe, en Escribir, donde puedes leer y comentar: un solo cambio de Shiro, que el historial puede deshacer.',
  'start.flow.stageLine.outline':
    'Los capítulos y las secciones, para darles forma con Shiro en comentarios.',
  'start.flow.stageLine.beats': 'Lo que pasa en cada sección, paso a paso.',
  'start.flow.stageLine.draft':
    'Cada sección escrita a partir de sus puntos clave, lista en Escribir.',
  'start.flow.scene': 'Sección {n} de {total}',
  'start.guide.beats':
    'Tu esquema ya está en el libro. Ahora preparo los puntos clave de cada sección: lo que pasa en ella, paso a paso. Cambia cualquiera en la hoja.',
  'start.guide.draft':
    'Los puntos clave están listos. Escribo el primer borrador a partir de ellos, sección por sección. Pararé tras el primer capítulo para que me digas qué te parece.',
  'start.guide.taste':
    'El primer capítulo está escrito. ¿Qué tal se lee? Comenta cualquier frase, o el capítulo entero con el botón de abajo, y haré reglas con ello para todas las secciones siguientes.',
  'start.draftPage.progress': 'Escribiendo el borrador: {done} de {total} secciones',
  'start.draftPage.failed': 'Shiro se detuvo en una sección',
  'start.draftPage.left': '1 sección sin borrador | {n} secciones sin borrador',
  'start.why.notApplied': 'El texto no pudo entrar en la sección.',
  'start.draftPage.someFailed':
    '1 sección no se pudo escribir | {n} secciones no se pudieron escribir',
  'start.draftPage.why': 'Shiro no pudo escribir estas secciones.',
  'start.draftPage.reading': 'Leyendo el libro hasta aquí',
  'start.draftPage.notesOff':
    'Shiro no pudo tomar notas del libro hasta aquí, así que dejó de intentarlo en este borrador. Las secciones siguen según su plan.',
  'start.stop.taste.sub':
    'Comenta cualquier palabra o el capítulo entero: lo convierto en reglas para cada sección siguiente.',
  'start.stop.left': '1 sección espera | {n} secciones esperan',
  'start.ledger.intro':
    'Lo que Shiro anotó tras cada sección escrita, y de lo que parte cada sección siguiente. Cambia una línea y las secciones siguientes la seguirán.',
  'start.ledger.empty': 'Shiro anota aquí el libro a medida que escribe cada sección.',
  'start.ledger.voiceHint':
    'Cada sección mantiene el ritmo y el tono de este pasaje: tu propio texto si el libro lo tiene, si no la primera sección que escribió Shiro. Pega un pasaje tuyo para cambiarla.',
  'start.ledger.add.facts': 'Un detalle que ninguna sección puede contradecir',
  'start.plan.size': 'Unas {words} palabras en 1 sección | Unas {words} palabras en {n} secciones',
  'start.ledger.payoffsHint':
    'Lo que el borrador siembra pronto y cosecha después, cada uno ligado a un punto clave. Cambia una línea y las secciones aún sin escribir la siguen.',
  'start.ledger.nothing':
    'Aún no hay nada planificado: Shiro lo planifica antes de la primera sección que escribe.',
  'japanese.site.scene': 'Esta sección',
  'offline.sync.scenes': '{n} sección | {n} secciones',
  'shareScene.menu': 'Compartir esta sección…',
  'shareScene.hint':
    'Quien tenga el enlace lee esta sección en el navegador, sin cuenta. Sus comentarios llegan al panel de Shiro, sobre el pasaje.',
  'shareScene.needsPlan': 'El enlace a una sección lo aloja Shiro Cloud, con un plan de pago.',
  'shareScene.tooLarge':
    'Es mucho texto para un solo enlace. Divide la sección y comparte una parte.',
} satisfies Record<string, string>
