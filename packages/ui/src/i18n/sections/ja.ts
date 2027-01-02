// What the interface says in a book whose scenes are sections (Settings › Book › Names, `bookNames`
// in core), key by key: each string here stands in for the one at that key while such a book is
// open (`setSceneWord` in messages.ts). Only strings that name scenes are here; test/i18n-sections.test.ts holds
// that every new one is.

export default {
  'start.outlineRated.one':
    '各節を{name}について1から10で評価しておきました。作品全体でどう上がり下がりするかがわかります。不要なら、外すよう言ってください。',
  'start.outlineRated.two':
    '各節を{a}と{b}について1から10で評価しておきました。作品全体でどう上がり下がりするかがわかります。どちらか不要なら、外すよう言ってください。',
  'shell.closeBlocked.body':
    'Shiroは保存できず、再試行を続けています。もう一度閉じるとそのまま閉じます。復元用のコピーが残り、節を開くと元に戻ります。',
  'shiro.start.outlined': 'アウトライン{n}節 · 執筆済み{m}節',
  'shiro.start.barProse': '{total}節中{n}節に本文があります',
  'start.voice.keepingCount': 'アウトラインを作品に入れています：{total}節中{done}節',
  'shiro.start.barPass': 'この見直しで{total}節中{n}節が完了',
  'shiro.addContext': 'コンテキストを追加：節、項目、メモ',
  'shiro.mention': '節または項目をメンション',
  'shiro.voice.sortPrompt':
    'いま話した内容を作品に振り分けてください。節とプロットはアウトラインの要素に、説明した人物・場所・物は世界観の項目に、残りは1つのメモにまとめてください。そのあと、何をどこに入れたかを簡潔に教えてください。',
  'shiro.changes.check.tenses': '節は{scene}、この変更は{edit}で書かれています',
  'shiro.changes.created': '新しい節',
  'shiro.changes.fields': '節のフィールド',
  'shiro.cards.addScenes': '節を追加 | {n}節を追加',
  'shiro.kinds.scene': '節',
  'count.first.why':
    '自分の作品で追加した語は、入力でも貼り付けでもすべてカウントされます。インポートした作品、サンプル、Shiroが書いた語は含まれないため、節の語数より少なくなることがあります。',
  'count.target': '節の目標までの進捗',
  'suggestions.none': 'この節に提案はありません。',
  'sceneIndex.label': 'この節の中',
  'cleanImages.hint':
    'これらの画像は、プロジェクト内のどこにも使われていません（節、メモ、世界観の項目、スナップショット、以前の下書きのいずれにも）。ゴミ箱に移動するものにチェックを入れてください。',
  'comments.removedScene': '削除された節',
  'palette.readScene': '節を読み上げ',
  'settings.privacy.spotlightHint':
    'iPhone や iPad で検索すると、節と登場人物が表示されます。この端末の中だけに保存されます。',
  'palette.phonePlaceholder': '節・名前・メモを探す',
  'palette.placeholderScope.scenes': '節とメモを検索',
  'palette.replaceHint':
    'これらの語でプロジェクトの検索と置換を開き、その語を含むすべての節で変更します。',
  'palette.askHint': 'この質問で新しい会話を始めます。上で見つかった節が添付されます。',
  'palette.category.scene': '節',
  'palette.scenes': '節とメモ',
  'palette.newScene': '新しい節',
  'palette.splitScene': 'カーソル位置で節を分割',
  'palette.mergeScene': '次の節と結合',
  'palette.trashScene': '節をゴミ箱へ移動',
  'inspect.docs.title': '送信した節とメモ',
  'replace.scopes.scene': 'この節',
  'replace.replaced':
    '{n}件を置換しました。節には直前のスナップショットがあります。 | {n}件を置換しました。変更された各節には直前のスナップショットがあります。',
  'replace.skippedLocked':
    'ロック中の節1つはそのままにしました。 | ロック中の{n}節はそのままにしました。',
  'inbox.to.scene': '新しい節の追加先',
  'inbox.filed.scene': '節「{title}」として整理しました。',
  'history.scenes': '{n}節 | {n}節',
  'progress.partEmpty': '{percent}%、{n}節が空 | {percent}%、{n}節が空',
  'progress.shareHint':
    '{part}に占める割合：{n}節で{words}語。節ごとの目標は、その節の詳細パネルで設定します。 | {part}に占める割合：{n}節で{words}語。節ごとの目標は、その節の詳細パネルで設定します。',
  'progress.aimLabel': 'この節の目標{aim}語のうち{words}語',
  'sprint.onScene': 'この節でスプリント、{minutes}分',
  'sprint.noteHint': '止めた場所と、次に来ること。この節をまた開くと表示されます。',
  'sprint.onSceneLeft': 'この節でスプリント、{minutes}分、残り{n}語',
  'whiteboard.scenes': '節とメモ',
  'whiteboard.empty':
    '空のホワイトボードです。メモ、節、項目、画像を追加し、矢印でつないでから、その順序を原稿に反映します。',
  'whiteboard.everyScene': 'すべての節を並べる',
  'whiteboard.makeScene': 'これを節にする',
  'whiteboard.madeScene': '{title}は{chapter}の節になりました。',
  'whiteboard.sceneCardAt': '{title}、第{chapter}章の第{n}節。{synopsis}',
  'whiteboard.sceneCardLoose': '{title}、第{n}節。{synopsis}',
  'whiteboard.positionLoose': '第{n}節',
  'whiteboard.missingScenes':
    '{n}節がホワイトボードにありません。 | {n}節がホワイトボードにありません。',
  'whiteboard.sceneTitle': '節のタイトル',
  'whiteboard.sceneCreate': '節を作成',
  'whiteboard.sceneCard': '{title}、節。{synopsis}',
  'whiteboard.picker.docs': '節とメモを追加',
  'whiteboard.commitView.intro':
    '節のカードが、作品内での節の順序を決めます。章の名前が付いたグループは、その節を章の先頭に移し、新しい名前のグループは新しい章になります。ホワイトボードにない節はそのままです。',
  'whiteboard.commitView.moves': '{n}節が移動します。 | {n}節が移動します。',
  'whiteboard.commitView.noScenes': 'ホワイトボードにはまだ節のカードがありません。',
  'whiteboard.commitView.done':
    '原稿の順序を更新しました：{n}節を移動しました。 | 原稿の順序を更新しました：{n}節を移動しました。',
  'board.start.blankText': '1つの章と1つの節。進めながら計画します。',
  'board.start.shiroText': '作品の内容を伝えると、Shiroが章と節を提案します。',
  'board.outline.scenes': '{n}節 | {n}節',
  'board.splitAtBreak': '節の区切りで分割',
  'board.splitHelp':
    '本文はここで区切られています。2つの節に分割します。先にスナップショットを作成します。',
  'board.gaps.away':
    '{who}が「{title}」のあと{n}節のあいだ登場しません | {who}が「{title}」のあと{n}節のあいだ登場しません',
  'board.gaps.pov':
    '「{title}」のあと{n}節のあいだ、{who}の視点の節がありません | 「{title}」のあと{n}節のあいだ、{who}の視点の節がありません',
  'board.gaps.flat':
    '「{title}」から静かな節が{n}節続いています | 「{title}」から静かな節が{n}節続いています',
  'board.gaps.still':
    '「{title}」から、何も転換しない節が{n}節あります | 「{title}」から、何も転換しない節が{n}節続いています',
  'board.suggest.discussAsk': '{title}のあとに足りない節は？',
  'board.suggest.ask': '節を提案',
  'board.suggest.busy': '節を提案中…',
  'board.suggest.card': '提案された節：{title}',
  'board.suggest.add': '節を追加',
  'board.suggest.failed.model': '節を提案するには、モデルを選んでください。',
  'board.suggest.failed.none': 'Shiroは足りない節を見つけませんでした。',
  'board.suggest.failed.error': 'Shiroは節を提案できませんでした。もう一度お試しください。',
  'board.reading.showScenes': '節を表示',
  'board.reading.name': '章または節',
  'board.charts.empty': 'これらの節には、まだ描くものがありません。',
  'board.charts.at': '節または章',
  'board.charts.marks.cast': 'この節に登場',
  'board.chosen': '{n}節を選択中',
  'board.onScenes': '{n}節に',
  'board.empty': '節はまだありません。{keys}を押して始めましょう。',
  'board.emptyPlain': '節はまだありません。',
  'board.cannotMove': 'この権限では、この節を{chapter}へ移動できません。',
  'board.mergeNotAllowed': 'この権限では、これらの節を結合できません。',
  'board.scenes': '{n}節 | {n}節',
  'board.toolsTitle': '節のプロパティを読むツール',
  'board.toolInfo.timeline': '出来事が起きる順に並べた節',
  'board.toolInfo.grid': 'プロットラインごとのビートを、節ごとに',
  'board.noMatch': 'この絞り込みに一致する節はありません。',
  'board.newScene': '節',
  'board.newSceneIn': '{chapter}に新しい節',
  'board.newSceneTitle': '{chapter}の新しい節のタイトル',
  'board.composerHint':
    'Enterで節を追加し、次の入力に移ります。タイトルがなければShiroが番号を付けます。ShiftとEnterで追加して詳細を表示します。Escapeでキャンセルします。',
  'board.statusLine': '{chapter}の節のステータス：{list}',
  'board.cardHelp':
    'Enterで節を開きます。ShiftとSpaceで本文をのぞき見します。Spaceで持ち上げ、矢印キーで移動します。クリックするとパネルに表示され、Escapeでパネルを閉じます。',
  'board.drag.landsMany': '{n}節が{chapter}に入ります',
  'board.drag.movedMany': '{n}節を{chapter}へ移動しました',
  'board.drag.pickedMany': '{title}と一緒に{n}節を持ち上げました。',
  'board.insertHere': 'ここに新しい節',
  'board.insertAfter': '{title}のあとに新しい節',
  'board.mergeNext': '次の節と結合',
  'board.merged': '{title}に{n}節の本文がまとまりました。ほかの節はゴミ箱にあります。',
  'board.mergeLocked': 'ロック中の節は結合できません。',
  'board.allScenes': 'すべての節',
  'board.gridView.filter': 'このプロットラインの節だけを表示',
  'board.gridView.showAll': 'すべての節を表示',
  'board.gridView.idle': 'この節はどのプロットラインも進めません',
  'board.gridView.taken': 'その節には、このプロットラインのビートがすでにあります。',
  'board.gridView.hint':
    'セルをクリックしてビートを書きます。ビートをドラッグするか、Altと矢印キーを押して、別の節へ移動します。ビートを消すと削除されます。',
  'board.timelineView.pathHint':
    '作品の順に節をたどる線です。線が戻るところでは、作品が時間をさかのぼっています。',
  'board.timelineView.empty':
    '各節に作中時間（1912-04-14、1912-04-14 22:00、3日目など）を付けると、タイムラインは作品を読まれる順ではなく、起きる順に描きます。',
  'board.timelineView.fillHint':
    'Shiroは作中時間のない各節をAIで読み、いつ起きるかが本文に書かれていれば作中時間を入力します。視点、登場人物、場所も、空であれば入力します。',
  'board.timelineView.sample.alt':
    'タイムラインの例：AnaとTomの2つのレーンで、4日間。第4節は数年前を舞台にした回想で、第6節はまだ作中時間がなく、第5節のあとで待機しています。',
  'board.timelineView.sample.points.placed':
    'まだ作中時間のない節は、作品内で1つ前の節のあとに点線で待機します。',
  'board.timelineView.setFirst': '最初の節の作中時間を設定',
  'board.timelineView.noneShown': '絞り込みで表示される節に、作中時間のあるものはありません。',
  'board.timelineView.placed': '{title}、作中時間はまだなし、作品内で1つ前の節のあと',
  'board.timelineView.placedOther':
    '{title}、{time}、ほとんどの節と異なる形式の日付、作品内で1つ前の節のあと',
  'board.timelineView.hint':
    '節を別の時点へドラッグするか、Altと矢印キーを押して、作中時間を変更します。Enterで開きます。',
  'board.timelineView.placedHint':
    '点線の節にはまだ作中時間がありません。作品内で1つ前の節のあとで待機しています。',
  'board.table.label': '作品の節',
  'board.table.help':
    '矢印キーでセル間を移動します。Enterまたは入力でセルを編集し、Escapeで抜けます。Spaceでパネルに節を表示し、番号の上ではSpaceで節を持ち上げて移動できます。Altと矢印キーで節を移動します。Shiftと矢印キーで複数の節を選ぶと、それらのセルがまとめて変わります。',
  'board.table.many': '{n}節を変更',
  'board.table.sortedNote': '節は作品の順で移動します。',
  'board.table.sortedNoMove': '節を移動するには、作品の順に戻してください。',
  'board.table.scenes': '{n}節 | {n}節',
  'board.table.total': '{n}節 | {n}節',
  'board.table.newPlaceholder': '新しい節のタイトル（Enterで番号を付ける）',
  'board.table.composerHint':
    '節のタイトルを入力するか、空のままにしてShiroに番号を付けさせます。Enterで追加して次へ、Tabで追加して説明へ、ShiftとEnterで追加して詳細を表示、Escapeでキャンセルします。',
  'board.table.setMany': '{n}節に{column}を設定しました',
  'scene.details': '節の詳細',
  'scene.formatSoonPoetry':
    '詩専用のエディタはまだありません。それまで、この節は散文として書かれます。',
  'scene.castShort': 'この節に登場',
  'scene.synopsisPlaceholder': 'この節では何が起きますか？',
  'scene.help.status':
    '最初のアイデアから完成まで、節が作業のどの段階にあるか。段階は「プロパティ」で選べます。',
  'scene.help.label': '節をひと目で見分けるための自分だけの色。サブプロット、筋、ある1日など。',
  'scene.help.keywords':
    'あとで節を探したり絞り込んだりするための自由なタグ。いくつでも追加できます。',
  'scene.help.inBook':
    '節を作品に含めるかどうか。オフにすると、プロジェクトには残りますが、書き出しや公開の際には除かれます。',
  'scene.help.pov': 'その目を通して節を見る登場人物。',
  'scene.help.cast': 'その節にいる登場人物。',
  'scene.help.mentioned': '節で話題にのぼるものの、その場にはいない登場人物。',
  'scene.help.location': '節の舞台となる場所。',
  'scene.help.storyTime':
    '物語の中の時間で、節がいつ起きるか：「3日目、夜」「1944年5月12日」。タイムラインはこの順に節を並べます。',
  'scene.help.frame': '節が物語の現在で起きるのか、それとも回想、夢、作中作などなのか…',
  'scene.help.sees':
    'Shiroがこの節をどこまで読めるか：毎回のメッセージで、必要なときだけ、または読まない。',
  'scene.help.words': '節の現在の語数。',
  'scene.help.target': 'この節で書く予定の語数。',
  'scene.help.beat': '作品の構成のうち、この節で始まるビート。',
  'scene.help.format': '節の書き方：散文、脚本、戯曲、詩。',
  'scene.sync.why':
    'Shiroが節を読み、執筆に合わせてこれを更新します。編集すると、自分の内容になります。',
  'scene.sync.reading': 'Shiroがこの節を読んでいます…',
  'scene.sync.stopHere': 'この節だけ',
  'scene.sync.stopHereHint': 'ほかの節は同期したままです。',
  'scene.sync.stopEverywhere': 'すべての節で',
  'read.readScene': '節を読み上げ',
  'read.scene': '節',
  'read.inChapter': '{chapter} · 全{total}節中の第{n}節',
  'read.inBook': '作品 · 全{total}節中の第{n}節',
  'write.menuGroups.scene': '節',
  'write.untitled': '無題の節',
  'write.titleLabel': '節のタイトル',
  'write.newScene': '新しい節',
  'write.outlineNew.scene': '節',
  'write.new.main.scene': '新しい節',
  'write.new.aliases.scene': '新しい節, 新しいシーン, new section, new scene',
  'write.upload.marker': '節の区切りの行',
  'write.upload.asScenes': '節として取り込まれ、書き込める章に入ります。',
  'write.firstScene': '第1節',
  'write.changedOutside': 'この節はShiroの外で変更されたため、再読み込みしました。',
  'write.pickScene': '節へ移動',
  'write.snapshotsTaken': '{n}節のスナップショットを作成しました。',
  'write.snapshotMany': '{n}節のスナップショット',
  'write.step.nav': '前後の節',
  'write.step.prevLabel': '前の節：{title}',
  'write.step.nextLabel': '次の節：{title}',
  'write.step.position': '全{of}節中の第{at}節',
  'write.lastScene': 'これは作品の最後の節です。',
  'write.firstSceneReached': 'これは作品の最初の節です。',
  'write.loadFailed':
    'Shiroはこの節をすべて開けませんでした（{expected}語中{got}語）。そのため読み取り専用になり、ファイルは元のままです。',
  'write.conflict.title': '執筆中に、この節がShiroの外で変更されました。保存を一時停止しています。',
  'write.coMerged': 'ほかの場所での変更を、この節に結合しました。',
  'write.longScene.title':
    'この節は{words}語あり、1冊分の長さです。この長さでは入力が遅くなります。章ごとに1つの節に分割しますか？何も失われず、スナップショットに全体が残ります。',
  'write.longScene.noChapters':
    'この節は{words}語あり、1冊分の長さです。この長さでは入力が遅くなります。各章を見出し（# 第一章）で始めると、Shiroが章ごとに1つの節に分割できます。',
  'write.longScene.split': '{n}節に分割',
  'write.longScene.done': '章ごとに1つ、{n}節に分割しました。節全体はスナップショットにあります。',
  'write.longScene.failed': '節を分割できませんでした。何も変更されていません。',
  'write.saveStatus.hint.paused':
    'この節はほかの場所で変更されました。本文の上で、残すバージョンを選んでください。',
  'write.menu': '節のオプション',
  'write.noSnapshots': 'この節のスナップショットはまだありません。',
  'write.merged': '{title}をこの節に結合しました。そのファイルはゴミ箱にあります。',
  'write.noNextScene': 'この章には、この節に続く節がありません。',
  'write.restructureLocked':
    'この節はロック中です。分割または結合するには、ロックを解除してください。',
  'write.cloudHistoryHint': 'Shiro Cloudが90日間保管している、この節のスナップショット。',
  'world.threadsPage.lede':
    '読者が作品から作品へと追いかける謎、約束、関係です。それぞれを張る節と回収する節も示します。シリーズ全体のものなので、どの作品からも見えます。',
  'world.scan.lede':
    'Shiroが節の中で見つけた新しい項目と事実です。それぞれに元になった文が付いています。承認するまで、世界観は何も変わりません。',
  'world.scan.ledeAuto':
    '自動モードでは、Shiroが節から見つけた新しい項目と事実をその都度追加します。確認できるよう、ここに一覧で表示します。',
  'world.scan.scanning': '変更された節を読んでいます',
  'world.scan.failed': 'Shiroは節を読めませんでした。もう一度お試しください。',
  'world.rule.hint':
    '世界観の「チェック」で依頼すると、Shiroはこの項目またはその別名が出てくる節を読み、それに反する箇所を報告します。',
  'world.trackers.editHint':
    'フロントマターで事実、チェック、表示を指定します。その下の本文は、Shiroが各節を読むときのプロンプトです。プロンプトのないトラッカーには、手で記録した内容が入ります。',
  'world.trackers.try': 'この節で試す',
  'world.trackers.scene': '節',
  'world.trackers.nothing': 'この節では何も見つかりません。',
  'world.continuity.rulesReading': 'それらが出てくる節を読んでいます…',
  'world.map.asOf': '第{n}節時点：{title}',
  'world.map.asOfScene': '第{n}節時点',
  'world.map.scenes': '{n}節 | {n}節',
  'world.map.together': '{n}節で一緒 | {n}節で一緒',
  'world.map.focus.showScenes': '節を表示',
  'world.map.focus.hideScenes': '節を隠す',
  'world.map.time.valueScene': '{where}、全{n}節中の第{s}節',
  'world.map.time.follow': '執筆中の節に合わせる',
  'world.map.time.marks': '点は、関係が始まる・変わる・終わる節を示します',
  'world.map.changed.open': '節を開く',
  'world.map.suggest.text': '{a}と{b}は{n}節で一緒に登場しますが、相関図ではつながっていません。',
  'world.map.suggest.label': '{n}節で一緒',
  'world.map.start.intro':
    'Shiroが節の中でこれらの名前を見つけました。重要なものにチェックを入れると、相関図に加わります。',
  'world.calendarMonths.iso':
    '作品の節はISO形式の日付で記されているため、ここではグレゴリオ暦で表示しています。世界観独自の暦は、作品の作中時間がその暦で読まれるようになると、そのページに月が表示されます。',
  'world.calendarMonths.monthScenes': '{month}、節なし | {month}、1節 | {month}、{n}節',
  'world.calendarMonths.days':
    '1節が作中の日数で日付付けされているため、カレンダー上に日がありません。 | {n}節が作中の日数で日付付けされているため、カレンダー上に日がありません。',
  'world.panel.scenes': '節',
  'world.panel.scenesHere': 'この作品の{n}節に登場します。 | この作品の{n}節に登場します。',
  'world.panel.nothingFound':
    'この項目で確認待ちのものはありません。「世界観をスキャン」は変更された節を読みます。',
  'world.panel.noChanges':
    'この項目は作品を通して何も変わりません。ページで、フィールドの⋯ › 「節からの変化…」を選ぶと段階を追加できます。',
  'world.panel.strip.pov': '{n}節で視点人物。 | {n}節で視点人物。',
  'world.panel.strip.setHere': '{n}節の舞台。 | {n}節の舞台。',
  'world.panel.strip.named': '{n}節に登場 | {n}節に登場',
  'world.panel.strip.cardScenes': '{total}節中{hits}節 | {total}節中{hits}節',
  'world.panel.lines.comments': '節に未解決{n}件 | 節に未解決{n}件',
  'world.panel.tips.scenes': 'この項目が出てくる節。',
  'world.panel.tips.changes': 'この項目が作品を通してどう変わるか、どの節から変わるか。',
  'world.panel.tips.shiro': 'Shiroが節の中で見つけた、承認待ちの事実。',
  'world.panel.tips.comments': 'この項目が出てくる節のコメント。',
  'world.scenesN': '{n}節 | {n}節',
  'world.asOf.scene': '第{n}節：{title}',
  'world.changes.fromScene': '節からの変化…',
  'world.changes.scene': 'この節から',
  'world.maps.noJourney': 'ここまでの節に、その人物の場所が記されたものはありません。',
  'world.rename.body':
    '{name}はこの作品に{n}回登場します。本文でも{to}に変更しますか？変更する各節には、先にスナップショットが作成されます。 | {name}はこの作品に{n}回登場します。本文でも{to}に変更しますか？変更する各節には、先にスナップショットが作成されます。',
  'authorship.panel.here': 'この節',
  'authorship.dock.scene': 'この節',
  'authorship.replay.lede': '執筆記録から再生した、この節の執筆の様子。',
  'authorship.replay.empty':
    'この節にはまだ記録がありません。作業を進めると、執筆の様子がここに表示されます。',
  'authorship.publish.scenes': '節',
  'authorship.publish.noScenes': '節はまだありません。',
  'authorship.publish.reportLede':
    'この作品がどのように書かれたかの記録です。読者、出版社、人間による執筆を認証するプログラムに向けたもので、出どころごとの割合、執筆セッション、すべての節の本文のフィンガープリントを含みます。Shiroがこのデバイスで署名します。',
  'authorship.publish.matches': '{of}節中{n}節が、この作品と同じ本文です。',
  'authorship.publish.clearHint':
    'このプロジェクトのすべての節の執筆記録を削除します。本文はそのままです。',
  'authorship.publish.clearConfirm':
    'すべての節の出どころと執筆履歴が削除されます。本文は残り、今後は記録なしとして扱われます。',
  'authorship.publish.scene': '節',
  'authorship.publish.verifyHow':
    'このレポートのJSON版には署名が付いています。Shiroで開く（「出版」›「執筆記録」）か、shiro verifyを実行すると、変更されていないことを確認できます。各節のフィンガープリントは、そのプレーンテキストのSHA-256です。',
  'publish.storyTime.hint':
    '作中時間を読み取る暦。なければ、節にはISO形式の日付（1912-04-14）か作中の日数（3日目）が付きます。共著者と共有されます。',
  'publish.export.sceneBreak': '節の区切り',
  'publish.export.copies.hints.zip':
    'Markdownフォルダのzipで、Shiroが保管するものがすべて入っています：章と節、メモ、{notebook}、ボード、履歴、コメント、設定。インポートすれば、ここでも別のコンピューターでもそのまま元に戻せ、どのエディタでも開けます。',
  'publish.export.copies.hints.outline': '章と節。語数、ステータス、ラベル、説明付き。',
  'publish.export.design.sceneBreak': '節と節のあいだ',
  'publish.export.design.element.break': '節の区切り',
  'publish.translate.estimate': '{scenes}節で翻訳する{words}語、{model}を使用。約{cost}。',
  'publish.translate.estimateFree':
    '{scenes}節で翻訳する{words}語、{model}を使用。このコンピューターでは無料。',
  'publish.translate.working': '翻訳中、{total}節中{done}節。',
  'publish.translate.hint':
    'Shiroが書いた段落は、あとで書き直しても、その言語のAI生成テキストとして扱われます。原文のAI利用レポートには翻訳は含まれません。Shiroに非表示の節は送信されません。',
  'publish.translate.view.updateAll': 'この節で{n}件を更新',
  'publish.translate.view.translateScene': 'この節を翻訳',
  'publish.translate.view.prev': '前の節',
  'publish.translate.view.next': '次の節',
  'publish.translate.view.hidden': 'この節はShiroに非表示です。翻訳は自分で書いてください。',
  'publish.translate.view.empty': 'この節にはまだ本文がありません。',
  'publish.aiReport.scenes': '節ごと',
  'publish.aiReport.scene': '節',
  'publish.ai.lede':
    'Shiroは各節が落ち着くと読み、まだ埋まっていないもの（説明、視点、登場人物、場所、時間）を埋めます。どの値にも元になった語が残ります。これらの設定はこのプロジェクトのもので、一緒に同期されます。モデルはShiro AI › モデルにあります。',
  'publish.trash.kinds.scene': '節',
  'publish.review.noChapters': 'この作品には、節のある章がまだありません。',
  'import.split': '節に分割する位置',
  'import.splits.marker': '節の区切りの行（* * * または #）',
  'starts.outline.done':
    'ボードにアウトラインを置きました：{chapters}章と{scenes}節を、点線のカードで。採用するまで作品には入りません。変更したい点を教えてください。',
  'ideas.chapter.label': 'この章の名前案（節から）',
  'plugins.board.divider':
    '{title}、{detail}。節の上にドラッグするか、Altと矢印キーを押して、始まる位置を移動します。',
  'plugins.board.changed': '{plugin}が{n}節を変更しました。 | {plugin}が{n}節を変更しました。',
  'templates.skipped':
    'この作品にはその名前のフィールドやプロットラインがないため、新しい節には含めませんでした：{names}。',
  'templates.project.groups.outline.hint':
    'バインダーに入るものと、節の分類方法：タイトル、プロットライン、フィールド、ラベル、キーワード。',
  'templates.project.keep.binder':
    'バインダー：部、章と節のタイトル、各章のテンプレート、タイトル付きのメモ',
  'templates.project.keep.synopses': '節のあらすじとビート（次の作品のプロンプトとして）',
  'templates.project.keep.details': '「節の詳細」のレイアウト：カテゴリと、それぞれに表示する内容',
  'templates.project.keep.templatesNone': 'この作品の、新しい節・項目・メモのデフォルト',
  'templates.project.never': '本文、メモの内容、コメント、項目の中身、節の値は含まれません。',
  'templates.newScene': 'テンプレートから新しい節',
  'templates.folderDefault.menu': 'ここの新しい節に使うもの…',
  'templates.folderDefault.current': 'ここの新しい節には{name}を使用',
  'templates.folderDefault.currentBook': 'ここの新しい節には作品のデフォルトを使用',
  'templates.save.title.scene': 'この節をテンプレートとして保存',
  'templates.save.hint.chapter':
    '節のタイトルが残り、視点と詳細はチェックを入れたものが残ります。本文は残りません。',
  'templates.save.keep.synopsis': '説明（次の節の説明のプロンプトとして）',
  'templates.addFromTemplate.keeps': '章、節、本文はそのままです。',
  'templates.addFromTemplate.makes':
    'この作品はまだ空なので、テンプレートが章と節も含めて作品を作ります。',
  'templates.addFromTemplate.defaultsHint':
    'この作品で「新しい節」「新しい項目」「新しいメモ」が使うもの。そのままにしたいものはチェックを外してください。',
  'templates.addFromTemplate.defaultTargets.scene': '新しい節',
  'templates.settings.intro':
    'この作品が「テンプレート」フォルダに保管している章・節・項目・メモのテンプレート。「新しい章」「新しい節」「新しい項目」「新しいメモ」の先頭に表示され、デフォルトが一番上に来ます。',
  'templates.settings.kinds.scene': '節のテンプレート',
  'templates.settings.kindOne.scene': '節',
  'templates.settings.defaultFor.scene': '新しい節のデフォルト',
  'templates.settings.rowHint':
    'この作品の節・項目・メモのテンプレートと、「新しい節」「新しい項目」「新しいメモ」が使うもの。',
  'templates.editing.hint':
    'テンプレートは本文を残しません。節のプロンプトは、設定 › 作品 › テンプレートにある節のテンプレートから来ます。',
  'templates.share.kinds.scene': '節のテンプレート',
  'templates.chapter.scenes': '節なし。 | 1節。 | {n}節。',
  'templates.questions.title.scene': '{name}から新しい節',
  'templates.questions.scenes': '節',
  'templates.questions.confirm.scene': '節を作成',
  'labelMenu.empty': 'ラベルを付けると、ボード上で節に色が付きます。名前を入力して作成します。',
  'labelMenu.used':
    '{count}節で使われています。ラベルなしになります。 | {count}節で使われています。ラベルなしになります。',
  'values.labelsHint':
    '節を色分けするカテゴリ。ラベルの名前を変更または削除すると、それを使うすべての節が変わります。',
  'values.statusesHint':
    '各節がワークフローのどこにあるか、順番に。新しい節は最初のステータスから始まります。',
  'values.keywordsHint':
    'テーマ、モチーフ、筋など、1つの節に複数付けられるタグ。名前を変更または削除すると、それを持つすべての節が変わります。',
  'values.updated': '保存しました。{n}節を更新しました。 | 保存しました。{n}節を更新しました。',
  'values.deleteText.label':
    '{n}節がラベル「{name}」を使っています。代わりのラベルを選んでください。 | {n}節がラベル「{name}」を使っています。代わりのラベルを選んでください。',
  'values.deleteText.status':
    '{n}節のステータスが「{name}」です。代わりのステータスを選んでください。 | {n}節のステータスが「{name}」です。代わりのステータスを選んでください。',
  'values.deleteText.keyword':
    '{n}節にキーワード「{name}」があります。代わりに付けるキーワードを選ぶか、なしにしてください。 | {n}節にキーワード「{name}」があります。代わりに付けるキーワードを選ぶか、なしにしてください。',
  'drag.kind.scene': '節',
  'drag.kind.chapter': '章 · {n}節 | 章 · {n}節',
  'drag.lastScene': '{notebook}に{name}としてコピーしました。作品の最後の節は残ります。',
  'notebook.about.people':
    '登場人物または実在の人物、そしてグループ。視点、「この節に登場」と「節での言及」。相関図。',
  'notebook.about.places': '場所と、各節の場所。',
  'notebook.about.timeline': '出来事と暦、節の作中時間と時間枠。チェックとトラッカー。',
  'notebook.offScenes': '{n}節に詳細の値があります。 | {n}節に詳細の値があります。',
  'notebook.offClean': 'オフにして節の値を消去',
  'properties.tabs.scene': '節',
  'fields.defaultOn': '新しい節でオン',
  'fields.defaultHint': '新しい節の初期値。既存の節は今の値のままです。',
  'fields.inDetails': '「節の詳細」に表示',
  'fields.hint':
    '節が持てるすべてのフィールドを、「節の詳細」と同じグループで表示します。フィールドはドラッグで移動できます。リストモードでは各フィールドが列になります。',
  'fields.synced': 'すべての節でShiroが同期しています。クリックで停止。',
  'fields.unsynced': '同期していません。クリックすると、すべての節でShiroが同期します。',
  'fields.hide': '「節の詳細」で非表示',
  'fields.list': '節の詳細',
  'fields.deleteText':
    '{n}節に{name}の値があります。フィールドを削除すると、その節から値が消えます。 | {n}節に{name}の値があります。フィールドを削除すると、それらの節から値が消えます。',
  'fields.deleteChoice':
    '{n}節の{field}が{name}です。なしになります。 | {n}節の{field}が{name}です。なしになります。',
  'fields.filterLabel': '節のフィールドで絞り込み',
  'fields.filledBy': '各節が落ち着くとShiroが入力',
  'fields.question': '各節で、Shiroは{name}に何と答えるべきですか？',
  'fields.filledOn': '各節が落ち着くと、Shiroが{name}を入力します',
  'settings.notifications.peopleHints.takes': 'エージェントが作った節の別案（「作品内」に表示）。',
  'settings.editor.viewHint':
    '作品全体を1つの本文として、または1節ずつ。作品ごとに「出版」の「執筆」で選べます。',
  'settings.editor.viewValues.scene': '1節ずつ',
  'settings.editor.focusAnywhereHint':
    '節と連続表示でも、タイプライタースクロールと減光を使います。',
  'settings.editor.continueHint': '節の終わりで「続ける」を表示',
  'settings.editor.liveCountHint': '節、選択範囲、章、作品の語数と、節の目標。',
  'settings.actions.builtin.draft-notes.hint':
    '初稿の各節に指示を出し、ここまでの作品の記録をつけます',
  'settings.actions.builtin.suggested-scenes.title': '提案された節',
  'settings.actions.builtin.suggested-scenes.hint': 'アウトラインに足りないかもしれない節',
  'settings.actions.builtin.reading.title': '節の読み取り',
  'settings.actions.builtin.reading.hint': '各節が落ち着くと、節の詳細を埋めます',
  'settings.actions.drawer.wholeScene': '節全体は{model}で実行されます。',
  'settings.actions.runOn.settle': '節が落ち着いたとき',
  'settings.actions.readsValues.scene': '節',
  'settings.actions.resultValues.data': '節のデータ',
  'settings.actions.toValues.fields': '節のフィールド',
  'settings.shortcuts.keepGhostAlternative': 'Shiroの文章を節の別案として残す',
  'settings.shortcuts.find': '節内を検索',
  'settings.shortcuts.findReplace': '節内で検索と置換',
  'settings.shortcuts.nextScene': '次の節',
  'settings.shortcuts.previousScene': '前の節',
  'settings.shortcuts.print': '節を印刷',
  'settings.shortcuts.tabFind': '節、メモ、項目へ移動',
  'settings.skills.learn.intro':
    'Shiroが自分で書いた節を読み、文体のスキルを下書きします：言葉づかい、リズム、視点と時制、会話、決して使わない語。「執筆」と「書き直し」はそれに従い、「文体のずれ」はそれに照らして節をチェックします。保存する前に編集できます。',
  'settings.skills.learn.bookHint': '独自の文体を持たないすべての節で使われます。',
  'settings.skills.learn.povHint':
    '作品の文体の代わりに、{name}の視点で語られる節だけで使われます。',
  'settings.skills.learn.noScenes':
    '本文のある節はまだありません。下に文章を貼り付けるかアップロードしてください。',
  'settings.skills.learn.cap': 'Shiroは各節の一部ずつ、最大{n}語まで読みます。',
  'settings.skills.learn.learning': '節を読んでいます',
  'settings.skills.learn.empty':
    '学べるものが残っていません。自分で書いた節を選ぶか、文章を追加してください。',
  'settings.skills.editor.povHint':
    '視点人物（カンマ区切り）。その人物の節では、作品の文体の代わりにこの文体を使います。',
  'settings.skills.editor.measured':
    '自分の{n}語から測定。「文体のずれ」はこの指標で節を採点します。',
  'settings.plugins.templateKinds.template-scenes': '節',
  'settings.ai.tasks.analysis': 'バックグラウンドで節の詳細を埋める',
  'settings.ai.tasks.analysisHint':
    '書くのを止めたあとに各節を読み、空のフィールド（説明、視点、場所、時間）を埋めます。',
  'settings.ai.tasks.meaningHint':
    '各節を一度読み、以降は変更部分だけを読みます。これで⌘KとShiroが意味で文章を探せます。',
  'analysis.on.settle': '節が落ち着いたとき',
  'analysis.reread.ask':
    '{name}の分析ツールが変わりました。節を読み直しますか？約{words}語です。 | {name}の分析ツールが変わりました。{n}節を読み直しますか？約{words}語です。',
  'analysis.clear.done': '消去しました。節は変更されるたびに読み直されます。',
  'analysis.sign.many': '{n}節を読んでいます',
  'analysis.sign.offline':
    '1節がオンラインになるのを待っています | {n}節がオンラインになるのを待っています',
  'analysis.sign.why': '節の詳細パネルを本文と同期させるためです。',
  'analysis.sign.stopped': '読み取りを停止しました。節は変更されると読み直されます。',
  'inline.length.scene': '節の残り',
  'inline.length.scenes': '次の節',
  'inline.noBeats': 'この節にはまだビートがありません。',
  'inline.alternativeHint': '節の別案として残す。作品はそのまま',
  'inline.scopes.scene': 'この節',
  'inline.followBeats': '節のビートに従う',
  'inline.notice.proposed':
    'Shiroの読み取りは異なります。その読み取りは節の詳細で待機しています。 | Shiroの読み取りでは{n}個のフィールドが異なります。読み取り結果は節の詳細で待機しています。',
  'inline.next.title': '次の節を書く',
  'inline.next.hint':
    'Shiroは、説明かビートのある空の節を下書きします。次の{n}節にはチェックが入っており、さらに追加できます。各下書きは、承認するまでその節で待機します。',
  'inline.next.none': 'この節のあとに、説明かビートのある空の節はありません。',
  'inline.next.start': '1節を書く | {n}節を書く',
  'inline.next.state.running': '{total}節を執筆中 · {total}節中{n}節目',
  'inline.next.state.done':
    '{total}件中{done}件の下書きを書きました。節を開いて下書きを読んでください。',
  'inline.next.state.doneFailed':
    '{total}件中{done}件の下書きを書きました。1節は書けませんでした。節を開いて下書きを読んでください。 | {total}件中{done}件の下書きを書きました。{n}節は書けませんでした。節を開いて下書きを読んでください。',
  'scenePlan.step.hint':
    '{name}の1段階。段階は1つの節にだけ属します。ここで選ぶと、ほかの節からは外れます。',
  'scenePlan.step.at': 'この節：{pc}%の位置',
  'scenePlan.step.add': 'この節を{name}の段階にする',
  'scenePlan.step.off': 'この節から外す',
  'scenePlan.aimPrompt': 'この節が果たすべきことは？',
  'scenePlan.newTip': 'この節へのヒント',
  'beatsCard.hint': '1行に1つの要点。節がその要点を満たすと、Shiroがチェックを入れます。',
  'beatsCard.structure': '節の構成',
  'notes.pin': '節の横にピン留め',
  'notes.linkScene': 'この節にリンク',
  'notes.unlinkScene': 'この節とのリンクを解除',
  'notes.linkSearch': '節または項目を検索',
  'notes.linkedScene': 'この節',
  'notes.quickAdd': 'この節にメモを追加',
  'notes.added': '{title}をこの節に追加しました。',
  'links.scene': '節',
  'bookmarks.empty':
    'まだ何もスターを付けていません。節、メモ、項目のヘッダーからスターを付けられます。',
  'bookmarks.scene': '節',
  'here.nobody': 'この節にはまだ誰もいません。節の登場人物に追加してください。',
  'here.card': 'この節の時点で{name}が知っていること',
  'here.noChanges': 'この節では事実の変化はありません。',
  'here.noFindings': 'この節に指摘はありません。',
  'projectSnapshots.hint':
    'Shiro Cloudは、プロジェクト全体を1時間ごと・1日ごとの状態で保管します。日を選ぶと、すべてをその状態に戻せます：節、メモ、世界観、ファイル、設定。無料アカウントは前日まで、Shiro Cloudは90日前まで戻れます。',
  'projectSnapshots.hintStore':
    'Shiro Cloudは、プロジェクト全体を1時間ごと・1日ごとの状態で保管します。日を選ぶと、すべてをその状態に戻せます：節、メモ、世界観、ファイル、設定。',
  'projectSnapshots.confirmMessage':
    'すべての節、メモ、項目、ファイルが、すべてのデバイスでその時点の状態に戻ります。それ以降に追加されたものはゴミ箱に移り、現在のプロジェクトも保管されるので、あとで戻ることができます。',
  'versions.outlineLede':
    'アウトラインへのすべての変更（新しい順）。どれでも元に戻せ、そのあとの変更は残ります。本文の変更は、各節の「履歴」にあります。',
  'bookPage.cast.scenes': '1節 | {n}節',
  'scenePage.showScene': 'カーソル位置の節、{name}に戻る',
  'scenePage.sceneTab': '節',
  'scenePage.alternativesScenes': '1節に別案あり | {n}節に別案あり',
  'scenePage.scene': 'この節',
  'scenePage.tips.note': '詳細と、リンクしている節。',
  'scenePage.tips.findings': 'この節のマークと、Shiroが見つけたもの。',
  'scenePage.tips.versions': 'この節の以前の本文と、すべての変更。',
  'scenePage.tips.alternatives': 'この節の別の書き方。すべて保管され、1つが作品に入っています。',
  'scenePage.tips.structure': '作品の構成、幕、各ビートを担う節。',
  'scenePage.tips.cast': '世界観の人物と場所を、登場する節の数順に。',
  'agentNews.changed': '{by}がこの節を変更しました',
  'agentNews.changedWords': '{by}がこの節を変更しました：{words}語',
  'agentNews.board.changed': '{by}が{n}節を変更しました | {by}が{n}節を変更しました',
  'alternatives.hint':
    'この節の別案です。すべて保管されます。作品に入っている案がコンパイルされ、カウントされます。別の案を開くと、そこに書けます。',
  'alternatives.empty': 'この節の別案を試してみましょう。別の視点や別の結末を、今の案を失わずに。',
  'alternatives.overview': '別案のある節と、それぞれ作品に入っている案。',
  'alternatives.noneHere': 'ここにはまだ別案のある節がありません。',
  'alternatives.proposeHint':
    'この節では提案モードです。新しい別案は提案としてオーナーに送られます。',
  'alternatives.settleText': '節は1つの本文に戻ります：作品に入っているこの案です。',
  'alternatives.taken': 'この節には、その名前の別案がすでにあります。',
  'alternatives.limit':
    '1つの節に保管できる別案は最大{n}件です。先に1つを確定するか削除してください。',
  'alternatives.notAllowed': 'この権限では、この節の別案を変更できません。',
  'alternatives.compile.option': '{name}、1節 | {name}、{n}節',
  'alternatives.compile.label': '節の別案',
  'alternatives.compile.inBook': '作品に入っている案（節ごと）',
  'alternatives.compile.hint':
    'その名前の別案がない節は、作品に入っている案を使います。別の版や読者用のコピーに。',
  'alternatives.compile.none': '別案のある節はまだありません。',
  'beside.noAlternativeText':
    'この節には、作品に入っている本文しかありません。別案のある節までスクロールすると、パネルに次の別案が表示されます。',
  'beside.keepThis': 'この節を横に固定',
  'beside.search': '節、メモ、項目、ファイルを検索',
  'beside.groups.scenes': '節',
  'beside.kinds.scene': '節',
  'beside.editedThere': '読み取り専用：本文にもこの節が表示されています',
  'itemMenu.newSceneHere': 'この章に新しい節',
  'itemMenu.renameScene': '節の名前を変更',
  'itemMenu.scenes': '{n}節 | {n}節',
  'itemMenu.trashScenes': '{n}節をゴミ箱へ移動 | {n}節をゴミ箱へ移動',
  'itemMenu.trashed': '{n}節をゴミ箱に移動しました。',
  'tabs.search': '節、メモ、項目を検索、または新規作成',
  'tabs.groups.scenes': '節',
  'tabs.kindScene': '節',
  'live.settingHint':
    '開いている各節に、ほかの人の入力がリアルタイムで表示され、自分の入力も相手に表示されます。オフ：節が保存されたときに変更が反映されます。',
  'continuous.scene': '節',
  'continuous.thisSceneAlone': 'この節だけ',
  'continuous.scenes': '{n}節 | {n}節',
  'continuous.empty': 'ここにはまだ節がありません。',
  'continuous.locked': 'ここにはロック中の節があるため、この本文は読み取り専用です。',
  'continuous.blocked':
    '1つの編集を節から次の節へまたがって行うことはできません。1つの節の中で選択してください。',
  'continuous.changedOutside': '節がShiroの外で変更されたため、再読み込みしました。',
  'continuous.someReadOnly': 'ここには読み取り専用の節があります。ほかの節は編集できます。',
  'continuous.loadFailed':
    'Shiroはここにある1つの節をすべて開けませんでした。そのためこの表示は読み取り専用になり、ファイルは元のままです。 | Shiroはここにある{n}節をすべて開けませんでした。そのためこの表示は読み取り専用になり、ファイルは元のままです。',
  'slash.groups.scene': '節と章',
  'slash.commands.rest-of-scene.title': '節の残り',
  'slash.commands.rest-of-scene.description': 'ビートに沿って、節の終わりまで書き進めます。',
  'slash.commands.next-scenes.title': '次の節',
  'slash.commands.next-scenes.description': '続く空の節を、説明とビートから下書きします。',
  'slash.commands.new-scene.title': '新しい節',
  'slash.commands.new-scene.description': 'この節のあとに節を始めます。',
  'slash.commands.split-scene.title': 'ここで節を分割',
  'slash.commands.split-scene.description': 'カーソル以降の本文を新しい節に移します。',
  'slash.commands.merge-scene.title': '次の節と結合',
  'slash.commands.merge-scene.description': 'この章の次の節を、この節に結合します。',
  'slash.commands.new-chapter.description': 'この章のあとに、最初の節付きで章を始めます。',
  'slash.commands.section-break.description': '節の中の区切り。時間や場所が飛ぶときに。',
  'slash.commands.snapshot.description': 'この節の現在の状態のコピーを残します。',
  'slash.commands.scene-index.title': 'この節の中',
  'slash.commands.snapshot-view.description':
    '表示中のすべての節の名前付きスナップショットを1つ作成します。比較したり戻ったりするために。',
  'slash.commands.fix-typography.description':
    '引用符、ダッシュ、三点リーダー、スペースを、選択範囲または節で整えます。',
  'prose.rules.overused':
    '作品のほかの部分よりも、ここではるかに多く使われている語。このプロジェクトのすべての節と比較しています。',
  'revise.list.everyScene': 'すべての節（{n}）',
  'revise.list.keepsCopy': '先に各節のコピーを残します。',
  'revise.clearConfirm':
    'すべての節の{name}の色と削除された文字を消去しますか？本文はそのままです。',
  'revise.cleared': '1節の{name}の色を消去しました。 | {n}節の{name}の色を消去しました。',
  'revise.panel.doneNext': '完了、次の節へ',
  'revise.panel.next': '次の節',
  'revise.panel.allDone': 'この見直しのすべての節が完了しました。',
  'revise.panel.progress': '{total}節中{done}節が完了',
  'revise.panel.checklist': 'この節で',
  'revise.panel.noScene': 'チェックリストにチェックを入れるには、節を開いてください。',
  'revise.panel.notInPass': 'この節は{name}に含まれていません。',
  'revise.panel.step': '見直し中のこの節',
  'revise.panel.tasks': 'この節のタスク',
  'revise.panel.removeConfirm':
    '{name}を削除しますか？その色と、各節の段階も削除されます。本文は残ります。',
  'revise.panel.emptyText':
    '見直しとは、作品を1つの観点で集中して読むことです：構成、節、文、校正。それぞれにチェックリストと色があり、その中で変更した部分はその色で表示されます。',
  'revise.start.scope': '対象の節',
  'revise.start.scopeAll': 'すべての節（{n}）',
  'revise.start.checklist': '各節でチェックすること',
  'revise.start.sentenceLevel': 'Shiroが節全体を移動・結合・書き直す前に確認する',
  'revise.start.snapshot': '比較したり戻ったりできるよう、先に各節のコピーを残す',
  'revise.board.through.scene': '{total}節中{done}節が完了 | {total}節中{done}節が完了',
  'revise.starters.check': 'この節を{name}のチェックリストでチェック',
  'rhythm.notice.hour.body':
    '**いつも書く時間帯を選んでください**。まだ何もカウントされていない執筆日には、==その時刻にShiroが通知を1回送ります==。前回止めた節も一緒にお知らせします。',
  'tour.board.cards.text':
    '列が章、カードが節です。カードをドラッグすると、本文も一緒に移動します。',
  'tour.board.drawer.text': 'サイドパネルには、選んだものが表示されます：節の詳細、メモ、履歴。',
  'tour.write.outline.text':
    '章と節。クリックで移動、ドラッグで並べ替え、作品全体と1節ずつの表示を切り替えられます。',
  'tour.write.drawer.text': '今いる節に属するもの：詳細、メモ、コメント、履歴、スナップショット。',
  'tips.list.palette.body':
    '{keys}で何でも見つかります：作品、節、項目、コマンド、ヘルプ。\n探したいものを数文字入力してEnterを押してください。==どこにあるかを知らなくても大丈夫です。==',
  'tips.list.trash.body':
    '削除した節や項目は、**出版**にある作品のゴミ箱で==30日間保管され==、そのあと消えます。\nゴミ箱を開けば、削除した内容を読んだり、元に戻したりできます。',
  'tips.list.lenses.body':
    'ボード、執筆、創作ノート、出版は、==同じ作品を4つの見方で見たもの==です。\n**1つで変更すると、ほかにも反映されます**：ボードでカードを動かせば、執筆でその節が動きます。',
  'tips.list.cards.title': 'カードから節を開く',
  'tips.list.cards.body':
    'ボードで**カードをダブルクリック**すると、==執筆でその節が開きます==。\nボードは作品の形を示し、執筆には言葉があります。好きなだけ行き来してください。',
  'tips.list.snapshot.body':
    '大きな変更の前に、{keys}で今いる節の==スナップショットを作成==し、「*書き直し前*」のように名前を付けましょう。\n変更がうまくいかなくても、**スナップショットは残っています**。節の履歴から戻れます。',
  'tips.list.find.body':
    '{keys}で、今いる節の中または**作品全体**を検索します。\n{replaceKeys}で置換を開き、==名前やフレーズをすべての場所で一度に変更==できます。',
  'tips.list.inbox.body':
    '左の**インボックス**は、==置き場所が決まる前の考えを受け止めます==。\nメモしたら節に戻りましょう。インボックスの整理は、計画を立てるときに。',
  'tips.list.drawer.title': '詳細パネルは節についてくる',
  'tips.list.drawer.body':
    '詳細パネルは==今いる節についてきます==：詳細、メモ、コメント、履歴。\n別の節に移ると、一緒に切り替わります。',
  'tips.list.board.title': 'カードを動かして節を動かす',
  'tips.list.board.body':
    '==カードをドラッグすると節が移動します==。本文も執筆で一緒に移動します。\n**何もコピーされず、何も失われません**：同じ節が新しい場所に移るだけです。',
  'library.kinds.scene': '節',
  'library.kindOf.scene': '節',
  'library.left.scenes': '1節が未完成 | {n}節が未完成',
  'itemMenu.chapterTrashedScenes':
    '「{title}」とその節をゴミ箱に移動しました。 | 「{title}」とその{n}節をゴミ箱に移動しました。',
  'review.keptMany': '{n}節を採用しました | {n}節を採用しました',
  'board.chosenBar.count': '1節 | {n}節',
  'board.chosenBar.statusSet': '1節が{status}になりました。 | {n}節が{status}になりました。',
  'board.chosenBar.labelSet':
    '1節にラベル{label}が付きました。 | {n}節にラベル{label}が付きました。',
  'board.chosenBar.labelCleared': '1節のラベルがなくなりました。 | {n}節のラベルがなくなりました。',
  'revise.how.revise': '節ごとに。変更した部分には見直しの色が付きます。',
  'revise.readStep.done': '読了 · {n}節を推敲 | 読了 · {n}節を推敲',
  'revise.readStep.doneAll':
    'または見直しのすべての節（{n}）を推敲 | または見直しのすべての節（{n}）を推敲',
  'revise.readStep.doneNothing': '読了 · 節（{n}）を推敲 | 読了 · すべての節（{n}）を推敲',
  'revise.readStep.narrowed':
    '印を付けた{n}節を推敲しています。 | 印を付けた{n}節を推敲しています。',
  'revise.readStep.widen': 'すべての節（{n}）を推敲 | すべての節（{n}）を推敲',
  'revise.finish.title': '{name}のすべての節が終わりました',
  'revise.list.inScene': 'すべての節で',
  'revise.list.flow.directHint': '見直しのすべての節を、1つずつ「推敲」で。',
  'revise.list.summary.copy.read':
    'Shiroが先に{n}節のコピーを残し、そのあと執筆が「読む」に切り替わります。 | Shiroが先に{n}節のコピーを残し、そのあと執筆が「読む」に切り替わります。',
  'revise.list.summary.copy.revise':
    'Shiroが先に{n}節のコピーを残し、そのあと執筆が「推敲」に切り替わります。 | Shiroが先に{n}節のコピーを残し、そのあと執筆が「推敲」に切り替わります。',
  'revise.start.bookChecksHint':
    '「中間点で物語が転換する」のように、1つの節だけではチェックできないこと。',
  'settings.actions.builtin.pass-checks.hint': '節について、見直しのチェック項目に答えます',
  'revise.ask.asking': 'Shiroが節を読んでいます…',
  'report.plan.lead':
    'このレポートが求める見直しを、編集者が作業する順に並べています：まず構成、最後に文。それぞれ指摘に関係する節だけを対象とし、その指摘はその見直しの作業リストに入ります。',
  'report.plan.scenes': '{n}節 | {n}節',
  'write.step.new': '新しい節、章、部',
  'write.step.newScene': '新しい節',
  'write.step.fromTemplate': 'テンプレートから新しい節',
  'write.step.breakMade': '区切りから新しい節を作成しました。',
  'settings.shortcuts.splitHere': 'カーソル位置で節を分割',
  'slash.commands.start-chapter.description':
    'この節と、章内でそれに続く節から、新しい章を始めます。',
  'start.beatsPage.line':
    'アウトラインが作品に入りました。Shiroは各節で扱う内容から、その節の要点を計画します。要点をクリックして変更、Altと矢印キーで移動、節のタイトル横の円相でもう一度計画できます。',
  'start.beatsPage.failed': 'Shiroがある節で止まりました',
  'start.beatsPage.left': '1節に要点がありません | {n}節に要点がありません',
  'start.beatsPage.someFailed': '1節を計画できませんでした | {n}節を計画できませんでした',
  'start.beatsPage.noSynopsis':
    '要点を埋めました · 1節には計画の元になるあらすじがありません | 要点を埋めました · {n}節には計画の元になるあらすじがありません',
  'start.beatsPage.why': 'Shiroはこれらの節を計画できませんでした。',
  'start.beatsPage.ask':
    '1節にまだ要点がありません。それでも下書きを書きますか？ | {n}節にまだ要点がありません。それでも下書きを書きますか？',
  'start.beatsPage.againFailed': 'Shiroはこの節をもう一度計画できませんでした。',
  'start.beatsPage.contents': '節',
  // A book of sections plans key points, not beats (docs/start-with-ai, "Beats").
  'start.steps.beats': '要点',
  'start.flow.stage.beats': '要点',
  'start.strip.filling': '要点を埋めています：{done}/{total}',
  'start.beatsPage.again': '{title}の要点を計画し直す',
  'start.beatsPage.fill': '要点を埋める',
  'start.beatsPage.sceneFailed': 'Shiroはこの節を計画できませんでした。',
  'start.beatsPage.done': '要点を埋めました',
  'start.beatsPage.planning': '要点を計画しています…',
  'start.beatsPage.kicker': 'AIと · 要点',
  'beatsCard.add': '要点を追加',
  'beatsCard.replan': '要点を再計画',
  'beatsCard.plan': '要点を計画',
  'beatsCard.options': '要点のオプション',
  'beatsCard.goTo': '本文の要点{n}へ移動',
  'beatsCard.first': '最初に来るのは？',
  'beatsCard.slot': '要点{n}：{name}',
  'beatsCard.beat': '要点{n}',
  'beatsCard.title': '要点',
  'start.draftPage.line':
    'Shiroはすべての節をビートから順に下書きします。ここまでの作品の記録（誰がどこにいて、何を知っていて、何が未解決か）をつけながら、章を書き終えるごとにチェックします。各節はShiroが書いたそばから「執筆」で作品に入り、読んだりコメントしたりできます。Shiroによる1つの変更として扱われ、「履歴」で取り消せます。',
  'start.flow.stageLine.outline': '章と節。コメントでShiroと一緒に形にします。',
  'start.flow.stageLine.beats': '各節で起きることを、段階ごとに。',
  'start.flow.stageLine.draft': 'すべての節をビートから書き、「執筆」に用意します。',
  'start.flow.scene': '全{total}節中の第{n}節',
  'start.guide.beats':
    'アウトラインが作品に入りました。いま、各節のビートを計画しています：そこで何が起きるかを、段階ごとに。シート上のビートはどれでも変更できます。',
  'start.guide.draft':
    'ビートが決まりました。それをもとに、節ごとに初稿を書いています。最初の章のあとで止めるので、読んだ感想を教えてください。',
  'start.guide.taste':
    '最初の章を書きました。読んでみてどうですか？どの言葉にでも、または下のボタンで章全体にコメントしてください。それをルールにして、以降のすべての節に反映します。',
  'start.draftPage.progress': '下書きを執筆中：{total}節中{done}節',
  'start.draftPage.failed': 'Shiroがある節で止まりました',
  'start.draftPage.left': '1節に下書きがありません | {n}節に下書きがありません',
  'start.why.notApplied': '文章を節に入れられませんでした。',
  'start.draftPage.someFailed': '1節を書けませんでした | {n}節を書けませんでした',
  'start.draftPage.why': 'Shiroはこれらの節を書けませんでした。',
  'start.draftPage.reading': 'ここまでの作品を読んでいます',
  'start.draftPage.notesOff':
    'Shiroはここまでの作品の記録をつけられなかったため、この下書きでは記録をやめました。節は計画に沿って書き進めます。',
  'start.stop.taste.sub':
    'どの言葉にでも、または章全体にコメントしてください。それをルールにして、以降のすべての節に反映します。',
  'start.stop.left': '1節が待機中 | {n}節が待機中',
  'start.ledger.intro':
    'Shiroが下書きした各節のあとに記録したことで、次の節はすべてこれをもとに書かれます。行を変更すると、以降の節はそれに従います。',
  'start.ledger.empty': 'Shiroは各節を下書きしながら、ここに作品の記録をつけます。',
  'start.ledger.voiceHint':
    'すべての節がこの文章のリズムと語調を保ちます。作品に自分の文章があればそれを、なければShiroが最初に下書きした節を使います。自分の文章を貼り付けると変更できます。',
  'start.ledger.add.facts': 'どの節も矛盾してはならない細部',
  'start.plan.size': '1節で約{words}語 | {n}節で約{words}語',
  'start.ledger.payoffsHint':
    '下書きが早めに張り、あとで回収するもの。それぞれビートに結び付いています。行を変更すると、まだ下書きされていない節がそれに従います。',
  'start.ledger.nothing':
    'まだ仕込みは計画されていません：Shiroが最初の節を下書きする前に計画します。',
  'japanese.site.scene': 'この節',
  'offline.sync.scenes': '{n}節 | {n}節',
  'shareScene.menu': 'この節を共有…',
  'shareScene.hint':
    'リンクを知っている人は、アカウントなしでこの節をブラウザで読めます。コメントは Shiro パネルの該当箇所に届きます。',
  'shareScene.needsPlan': '節へのリンクは Shiro Cloud の有料プランでホストされます。',
  'shareScene.tooLarge': '1 つのリンクには文章が多すぎます。節を分割して一部を共有してください。',
} satisfies Record<string, string>
