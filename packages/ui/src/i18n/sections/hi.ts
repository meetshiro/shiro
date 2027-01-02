// What the interface says in a book whose scenes are sections (Settings › Book › Names, `bookNames`
// in core), key by key: each string here stands in for the one at that key while such a book is
// open (`setSceneWord` in messages.ts). Only strings that name scenes are here; test/i18n-sections.test.ts holds
// that every new one is.

export default {
  'start.outlineRated.one':
    'मैंने हर खंड को {name} के लिए 1 से 10 तक अंक भी दिए हैं, ताकि आप देख सकें कि पूरी किताब में यह कैसे चढ़ता-उतरता है। अगर आपको इसकी ज़रूरत न हो, तो मुझसे इसे हटाने को कहें।',
  'start.outlineRated.two':
    'मैंने हर खंड को {a} और {b} के लिए 1 से 10 तक अंक भी दिए हैं, ताकि आप देख सकें कि पूरी किताब में ये कैसे चढ़ते-उतरते हैं। अगर आपको किसी की ज़रूरत न हो, तो मुझसे उसे हटाने को कहें।',
  'shell.closeBlocked.body':
    'Shiro उन्हें सहेज नहीं पाया और कोशिश कर रहा है। फिर भी बंद करना हो तो दोबारा बंद करें: एक रिकवरी कॉपी रखी जाती है, और खंड खोलते ही आपके शब्द लौट आते हैं।',
  'shiro.start.outlined': '{n} खंडों की रूपरेखा बनी · {m} लिखे गए',
  'shiro.start.barProse': '{total} में से {n} खंडों में गद्य है',
  'start.voice.keepingCount': 'रूपरेखा किताब में डाली जा रही है: {total} में से {done} खंड',
  'shiro.start.barPass': 'इस दौर में {total} में से {n} खंड पूरे',
  'shiro.addContext': 'संदर्भ जोड़ें: कोई खंड, एंट्री या नोट',
  'shiro.mention': 'किसी खंड या एंट्री का ज़िक्र करें',
  'shiro.voice.sortPrompt':
    'मैंने अभी जो कहा, उसे किताब में छाँटकर रखें: खंडों और कथानक के लिए रूपरेखा के आइटम, मेरे बताए लोगों, जगहों और चीज़ों के लिए कथा-संसार की एंट्रियाँ, और बाकी सबके लिए एक नोट। फिर मुझे थोड़े में बताएँ कि क्या कहाँ गया।',
  'shiro.changes.check.tenses': 'खंड {scene} में है, यह {edit} में है',
  'shiro.changes.created': 'नया खंड',
  'shiro.changes.fields': 'खंड के फ़ील्ड',
  'shiro.cards.addScenes': 'खंड जोड़ें | {n} खंड जोड़ें',
  'shiro.kinds.scene': 'खंड',
  'count.first.why':
    'आपकी अपनी किसी भी किताब में जोड़ा गया हर शब्द गिना जाता है, चाहे टाइप किया हो या पेस्ट। इम्पोर्ट की गई किताबें, नमूने और Shiro के शब्द नहीं गिने जाते, इसलिए यह संख्या खंड की शब्द संख्या से कम हो सकती है।',
  'count.target': 'खंड के लक्ष्य की ओर प्रगति',
  'suggestions.none': 'इस खंड में कोई सुझाव नहीं है।',
  'sceneIndex.label': 'इस खंड में',
  'cleanImages.hint':
    'प्रोजेक्ट में अब कहीं भी ये चित्र इस्तेमाल नहीं होते: न किसी खंड में, न नोट, कथा-संसार की एंट्री, स्नैपशॉट या पुराने ड्राफ़्ट में। जिन्हें ट्रैश में ले जाना है, उन पर निशान लगाएँ।',
  'comments.removedScene': 'हटाया गया खंड',
  'palette.readScene': 'खंड पढ़कर सुनाएँ',
  'settings.privacy.spotlightHint':
    'जब आप अपने iPhone या iPad पर खोजते हैं, तो आपके खंड और किरदार दिखते हैं। वे केवल इसी डिवाइस पर रहते हैं।',
  'palette.phonePlaceholder': 'खंड, नाम या नोट खोजें',
  'palette.placeholderScope.scenes': 'खंड और नोट खोजें',
  'palette.replaceHint':
    'इन शब्दों के साथ प्रोजेक्ट का ढूँढें और बदलें खोलता है, ताकि जिन खंडों में ये हैं, उन सबमें इन्हें बदला जा सके।',
  'palette.askHint': 'इस सवाल के साथ नई बातचीत शुरू करता है, ऊपर मिले खंड साथ जोड़कर।',
  'palette.category.scene': 'खंड',
  'palette.scenes': 'खंड और नोट',
  'palette.newScene': 'नया खंड',
  'palette.splitScene': 'कर्सर पर खंड बाँटें',
  'palette.mergeScene': 'अगले खंड से मिलाएँ',
  'palette.trashScene': 'खंड को ट्रैश में ले जाएँ',
  'inspect.docs.title': 'भेजे गए खंड और नोट',
  'replace.scopes.scene': 'यह खंड',
  'replace.replaced':
    '{n} मिलान बदला गया। खंड का ठीक पहले का एक स्नैपशॉट है। | {n} मिलान बदले गए। हर बदले गए खंड का ठीक पहले का एक स्नैपशॉट है।',
  'replace.skippedLocked':
    'एक लॉक खंड को जैसा था वैसा ही छोड़ दिया गया। | {n} लॉक खंडों को जैसा था वैसा ही छोड़ दिया गया।',
  'inbox.to.scene': 'नया खंड यहाँ',
  'inbox.filed.scene': 'खंड “{title}” के रूप में रखा गया।',
  'history.scenes': '{n} खंड | {n} खंड',
  'progress.partEmpty': '{percent}%, {n} खंड खाली | {percent}%, {n} खंड खाली',
  'progress.shareHint':
    '{part} में इसका हिस्सा: {n} खंड पर {words} शब्द। खंड का अपना लक्ष्य उसके साइड पैनल में तय करें। | {part} में इसका हिस्सा: {n} खंडों पर {words} शब्द। खंड का अपना लक्ष्य उसके साइड पैनल में तय करें।',
  'progress.aimLabel': 'इस खंड के {aim} शब्दों के लक्ष्य में से {words}',
  'sprint.onScene': 'इस खंड पर स्प्रिंट, {minutes} मिनट',
  'sprint.noteHint': 'आप कहाँ रुके, आगे क्या आता है। यह खंड दोबारा खोलने पर दिखता है।',
  'sprint.onSceneLeft': 'इस खंड पर स्प्रिंट, {minutes} मिनट, {n} शब्द बाकी',
  'whiteboard.scenes': 'खंड और नोट',
  'whiteboard.empty':
    'खाली व्हाइटबोर्ड। नोट, खंड, एंट्रियाँ और चित्र जोड़ें, उनके बीच तीर बनाएँ, फिर वह क्रम पांडुलिपि में लागू करें।',
  'whiteboard.everyScene': 'हर खंड यहाँ बिछाएँ',
  'whiteboard.makeScene': 'इसे खंड बनाएँ',
  'whiteboard.madeScene': '{title} अब {chapter} में एक खंड है।',
  'whiteboard.sceneCardAt': '{title}, अध्याय {chapter} का खंड {n}। {synopsis}',
  'whiteboard.sceneCardLoose': '{title}, खंड {n}। {synopsis}',
  'whiteboard.positionLoose': 'खंड {n}',
  'whiteboard.missingScenes': '{n} खंड व्हाइटबोर्ड पर नहीं है। | {n} खंड व्हाइटबोर्ड पर नहीं हैं।',
  'whiteboard.sceneTitle': 'खंड का शीर्षक',
  'whiteboard.sceneCreate': 'खंड बनाएँ',
  'whiteboard.sceneCard': '{title}, खंड। {synopsis}',
  'whiteboard.picker.docs': 'खंड और नोट जोड़ें',
  'whiteboard.commitView.intro':
    'खंड-कार्ड किताब में अपने खंडों का क्रम तय करते हैं। किसी अध्याय के नाम वाला समूह अपने खंडों को उस अध्याय की शुरुआत में भेजता है, और नए नाम वाला समूह एक नया अध्याय बन जाता है। जो खंड व्हाइटबोर्ड पर नहीं हैं, वे जहाँ हैं वहीं रहते हैं।',
  'whiteboard.commitView.moves': '{n} खंड अपनी जगह बदलता है। | {n} खंड अपनी जगह बदलते हैं।',
  'whiteboard.commitView.noScenes': 'व्हाइटबोर्ड पर अभी कोई खंड-कार्ड नहीं है।',
  'whiteboard.commitView.done':
    'पांडुलिपि का क्रम अपडेट हुआ: {n} खंड ले जाया गया। | पांडुलिपि का क्रम अपडेट हुआ: {n} खंड ले जाए गए।',
  'board.start.blankText': 'एक अध्याय और एक खंड। योजना चलते-चलते बनाएँ।',
  'board.start.shiroText': 'बताएँ कि किताब किस बारे में है। Shiro अध्याय और खंड सुझाता है।',
  'board.outline.scenes': '{n} खंड | {n} खंड',
  'board.splitAtBreak': 'खंड-विराम पर बाँटें',
  'board.splitHelp':
    'टेक्स्ट यहाँ टूटता है। इसे दो खंडों में बाँटें; पहले एक स्नैपशॉट लिया जाता है।',
  'board.gaps.away':
    '“{title}” के बाद {n} खंड तक {who} मौजूद नहीं है | “{title}” के बाद {n} खंडों तक {who} मौजूद नहीं है',
  'board.gaps.pov':
    '“{title}” के बाद {n} खंड तक {who} के दृष्टिकोण से कोई खंड नहीं | “{title}” के बाद {n} खंडों तक {who} के दृष्टिकोण से कोई खंड नहीं',
  'board.gaps.flat': '“{title}” से लगातार {n} शांत खंड | “{title}” से लगातार {n} शांत खंड',
  'board.gaps.still':
    '“{title}” से {n} खंड, जिसमें कुछ नहीं पलटता | “{title}” से लगातार {n} खंड, जिनमें कुछ नहीं पलटता',
  'board.suggest.discussAsk': '{title} के बाद कौन-सा खंड छूट रहा है?',
  'board.suggest.ask': 'खंड सुझाएँ',
  'board.suggest.busy': 'खंड सुझाए जा रहे हैं…',
  'board.suggest.card': 'सुझाया गया खंड: {title}',
  'board.suggest.add': 'खंड जोड़ें',
  'board.suggest.failed.model': 'खंड सुझाने के लिए कोई मॉडल चुनें।',
  'board.suggest.failed.none': 'Shiro को कोई खंड छूटा हुआ नहीं मिला।',
  'board.suggest.failed.error': 'Shiro खंड नहीं सुझा पाया। फिर कोशिश करें।',
  'board.reading.showScenes': 'खंड दिखाएँ',
  'board.reading.name': 'अध्याय या खंड',
  'board.charts.empty': 'इन खंडों के लिए अभी बनाने को कुछ नहीं है।',
  'board.charts.at': 'खंड या अध्याय',
  'board.charts.marks.cast': 'खंड में',
  'board.chosen': '{n} खंड चुने गए',
  'board.onScenes': '{n} खंडों पर',
  'board.empty': 'अभी कोई खंड नहीं है। नया खंड शुरू करने के लिए {keys} दबाएँ।',
  'board.emptyPlain': 'अभी कोई खंड नहीं है।',
  'board.cannotMove': 'आपकी भूमिका आपको यह खंड {chapter} में ले जाने नहीं देती।',
  'board.mergeNotAllowed': 'आपकी भूमिका आपको ये खंड मिलाने नहीं देती।',
  'board.scenes': '{n} खंड | {n} खंड',
  'board.toolsTitle': 'खंडों की प्रॉपर्टी पढ़ने वाले टूल',
  'board.toolInfo.timeline': 'घटनाओं के क्रम में खंड',
  'board.toolInfo.grid': 'हर प्लॉटलाइन की एक बीट, खंड-दर-खंड',
  'board.noMatch': 'कोई खंड इन फ़िल्टर से मेल नहीं खाता।',
  'board.newScene': 'खंड',
  'board.newSceneIn': '{chapter} में नया खंड',
  'board.newSceneTitle': '{chapter} में नए खंड का शीर्षक',
  'board.composerHint':
    'Enter खंड जोड़ता है और अगला शुरू करता है; शीर्षक न हो तो Shiro उसे नंबर देता है। Shift और Enter उसे जोड़कर उसका विवरण दिखाते हैं। Escape रद्द करता है।',
  'board.statusLine': '{chapter} में स्थिति के अनुसार खंड: {list}',
  'board.cardHelp':
    'Enter खंड खोलता है। Shift और Space उसके टेक्स्ट की झलक दिखाते हैं। Space उसे उठाता है, ताकि आप तीर कुंजियों से उसे ले जा सकें। क्लिक करने पर वह पैनल में दिखता है, और Escape पैनल बंद करता है।',
  'board.drag.landsMany': '{n} खंड {chapter} में पहुँचते हैं',
  'board.drag.movedMany': '{n} खंड {chapter} में ले जाए गए',
  'board.drag.pickedMany': '{title} के साथ {n} खंड उठाए गए।',
  'board.insertHere': 'यहाँ नया खंड',
  'board.insertAfter': '{title} के बाद नया खंड',
  'board.mergeNext': 'अगले खंड से मिलाएँ',
  'board.merged': '{title} में अब {n} खंडों का टेक्स्ट है। बाकी ट्रैश में हैं।',
  'board.mergeLocked': 'लॉक खंड को मिलाया नहीं जा सकता।',
  'board.allScenes': 'सभी खंड',
  'board.gridView.filter': 'सिर्फ़ इस प्लॉटलाइन वाले खंड दिखाएँ',
  'board.gridView.showAll': 'सभी खंड दिखाएँ',
  'board.gridView.idle': 'यह खंड किसी प्लॉटलाइन को आगे नहीं बढ़ाता',
  'board.gridView.taken': 'उस खंड में इस प्लॉटलाइन की एक बीट पहले से है।',
  'board.gridView.hint':
    'बीट लिखने के लिए किसी सेल पर क्लिक करें। बीट को दूसरे खंड में ले जाने के लिए उसे खींचें, या Alt के साथ तीर कुंजियाँ दबाएँ। बीट हटाने के लिए उसे खाली करें।',
  'board.timelineView.pathHint':
    'किताब के क्रम में खंडों से गुज़रती एक रेखा। जहाँ यह पीछे लौटती है, वहाँ किताब समय में पीछे जाती है।',
  'board.timelineView.empty':
    'हर खंड को कहानी का समय दें, जैसे 1912-04-14, 1912-04-14 22:00 या Day 3, और टाइमलाइन किताब को उसी क्रम में दिखाती है जिसमें घटनाएँ होती हैं, न कि जिस क्रम में वह पढ़ी जाती है।',
  'board.timelineView.fillHint':
    'Shiro बिना कहानी के समय वाले हर खंड को AI से पढ़ता है, और जहाँ टेक्स्ट बताता है कि घटना कब होती है, वहाँ समय भर देता है। जहाँ खाली हों, वहाँ दृष्टिकोण, पात्र-सूची और स्थान भी भर देता है।',
  'board.timelineView.sample.alt':
    'टाइमलाइन का एक उदाहरण: चार दिनों में दो लेन, Ana और Tom। खंड 4 एक फ़्लैशबैक है जो बरसों पहले का है; खंड 6 का अभी कोई कहानी का समय नहीं है और वह खंड 5 के बाद इंतज़ार करता है।',
  'board.timelineView.sample.points.placed':
    'बिना कहानी के समय वाला खंड, डैश वाली रेखा में, किताब में अपने से पहले वाले खंड के बाद इंतज़ार करता है।',
  'board.timelineView.setFirst': 'पहले खंड का कहानी का समय तय करें',
  'board.timelineView.noneShown': 'फ़िल्टर में दिख रहे किसी खंड का कहानी का समय नहीं है।',
  'board.timelineView.placed':
    '{title}, अभी कोई कहानी का समय नहीं, किताब में अपने से पहले वाले खंड के बाद',
  'board.timelineView.placedOther':
    '{title}, {time}, ज़्यादातर खंडों से अलग तरह से दिनांकित, किताब में अपने से पहले वाले खंड के बाद',
  'board.timelineView.hint':
    'कहानी का समय बदलने के लिए खंड को किसी दूसरे पल पर खींचें, या Alt के साथ तीर कुंजियाँ दबाएँ। Enter उसे खोलता है।',
  'board.timelineView.placedHint':
    'डैश वाले खंड का अभी कोई कहानी का समय नहीं है: वह किताब में अपने से पहले वाले खंड के बाद इंतज़ार करता है।',
  'board.table.label': 'किताब के खंड',
  'board.table.help':
    'तीर कुंजियाँ सेलों के बीच ले जाती हैं। Enter दबाने या टाइप करने से सेल संपादित होता है, Escape उससे बाहर लाता है। Space पैनल में खंड दिखाता है; उसके नंबर पर Space खंड को ले जाने के लिए उठाता है। Alt और तीर कुंजियाँ खंड को ले जाती हैं। Shift और तीर कई खंड चुनते हैं, जिनके सेल फिर एक साथ बदलते हैं।',
  'board.table.many': '{n} खंड बदलता है',
  'board.table.sortedNote': 'खंड किताब के क्रम में ही ले जाए जाते हैं।',
  'board.table.sortedNoMove': 'खंड ले जाने के लिए किताब के क्रम पर वापस जाएँ।',
  'board.table.scenes': '{n} खंड | {n} खंड',
  'board.table.total': '{n} खंड | {n} खंड',
  'board.table.newPlaceholder': 'नए खंड का शीर्षक, या नंबर देने के लिए Enter',
  'board.table.composerHint':
    'खंड का शीर्षक टाइप करें, या Shiro से नंबर दिलवाने के लिए खाली छोड़ें। Enter उसे जोड़कर अगला शुरू करता है, Tab उसे जोड़कर उसके विवरण पर ले जाता है, Shift और Enter उसे जोड़कर उसका विवरण दिखाते हैं, Escape रद्द करता है।',
  'board.table.setMany': '{n} खंडों पर {column} तय किया गया',
  'scene.details': 'खंड का विवरण',
  'scene.formatSoonPoetry':
    'कविता का अभी अपना कोई एडिटर नहीं है। जब तक नहीं आता, यह खंड गद्य के रूप में लिखा जाता है।',
  'scene.castShort': 'खंड में',
  'scene.synopsisPlaceholder': 'इस खंड में क्या होता है?',
  'scene.help.status':
    'आपके काम में खंड कहाँ तक पहुँचा है, पहले विचार से अंतिम रूप तक। चरण आप प्रॉपर्टी में चुनते हैं।',
  'scene.help.label':
    'खंडों को एक नज़र में अलग पहचानने के लिए आपका अपना एक रंग: कोई उप-कथानक, कोई धागा, कोई दिन।',
  'scene.help.keywords':
    'खुले टैग, जिनसे आप बाद में खंड ढूँढ और फ़िल्टर कर सकते हैं। जितने चाहें जोड़ें।',
  'scene.help.inBook':
    'खंड किताब का हिस्सा है या नहीं। बंद करने पर यह प्रोजेक्ट में रहता है, पर एक्सपोर्ट या प्रकाशित करते समय छोड़ दिया जाता है।',
  'scene.help.pov': 'वह पात्र जिसकी आँखों से हम यह खंड देखते हैं।',
  'scene.help.cast': 'वे पात्र जो इस खंड में मौजूद हैं।',
  'scene.help.mentioned': 'वे पात्र जिनकी इस खंड में बात होती है, पर जो मौजूद नहीं हैं।',
  'scene.help.location': 'खंड कहाँ घटता है।',
  'scene.help.storyTime':
    'कहानी के अपने समय में खंड कब घटता है: “Day 3, रात”, “12 मई 1944”। टाइमलाइन खंडों को इसी क्रम में रखती है।',
  'scene.help.frame':
    'खंड कहानी के वर्तमान में घटता है, या वह कोई फ़्लैशबैक, सपना, कहानी के भीतर की कहानी… है।',
  'scene.help.sees':
    'Shiro इस खंड का क्या पढ़ सकता है: हर संदेश के साथ, सिर्फ़ ज़रूरत पड़ने पर, या कभी नहीं।',
  'scene.help.words': 'खंड में अभी कितने शब्द हैं।',
  'scene.help.target': 'इस खंड के लिए आप कितने शब्द लिखना चाहते हैं।',
  'scene.help.beat': 'किताब की संरचना की वह बीट जो इस खंड में शुरू होती है।',
  'scene.help.format': 'खंड किस रूप में लिखा है: गद्य, पटकथा, मंच नाटक या कविता।',
  'scene.sync.why':
    'Shiro खंड पढ़ता है और आपके लिखते-लिखते इसे अपडेट करता है। इसे संपादित करें, तो यह आपका हो जाता है।',
  'scene.sync.reading': 'Shiro यह खंड पढ़ रहा है…',
  'scene.sync.stopHere': 'सिर्फ़ इस खंड में',
  'scene.sync.stopHereHint': 'बाकी खंड सिंक में रहते हैं।',
  'scene.sync.stopEverywhere': 'हर खंड में',
  'read.readScene': 'खंड पढ़कर सुनाएँ',
  'read.scene': 'खंड',
  'read.inChapter': '{chapter} · {total} में से खंड {n}',
  'read.inBook': 'किताब · {total} में से खंड {n}',
  'write.menuGroups.scene': 'खंड',
  'write.untitled': 'बिना शीर्षक का खंड',
  'write.titleLabel': 'खंड का शीर्षक',
  'write.newScene': 'नया खंड',
  'write.outlineNew.scene': 'खंड',
  'write.new.main.scene': 'नया खंड',
  'write.new.aliases.scene': 'नया खंड, नया दृश्य, new section, new scene',
  'write.upload.marker': 'खंड-विराम की पंक्ति',
  'write.upload.asScenes': 'यह खंडों के रूप में आता है, एक ऐसे अध्याय में जिसमें आप लिख सकते हैं।',
  'write.firstScene': 'खंड 1',
  'write.changedOutside': 'यह खंड Shiro के बाहर बदला गया और फिर से लोड किया गया।',
  'write.pickScene': 'खंड पर जाएँ',
  'write.snapshotsTaken': '{n} खंडों के स्नैपशॉट लिए गए।',
  'write.snapshotMany': '{n} खंडों का स्नैपशॉट',
  'write.step.nav': 'पहले और बाद के खंड',
  'write.step.prevLabel': 'पिछला खंड: {title}',
  'write.step.nextLabel': 'अगला खंड: {title}',
  'write.step.position': '{of} में से खंड {at}',
  'write.lastScene': 'यह किताब का आख़िरी खंड है।',
  'write.firstSceneReached': 'यह किताब का पहला खंड है।',
  'write.loadFailed':
    'Shiro यह पूरा खंड नहीं खोल पाया ({expected} में से {got} शब्द), इसलिए यह सिर्फ़ पढ़ने के लिए है और फ़ाइल जैसी थी वैसी ही छोड़ दी गई है।',
  'write.conflict.title': 'आपके लिखते समय यह खंड Shiro के बाहर बदल गया। सहेजना रुका हुआ है।',
  'write.coMerged': 'कहीं और किए गए बदलाव इस खंड में मिला दिए गए।',
  'write.longScene.title':
    'इस खंड में {words} शब्द हैं, यानी एक पूरी किताब: इतनी लंबाई पर टाइपिंग धीमी हो जाती है। इसे हर अध्याय के लिए एक खंड में बाँटें? कुछ भी नहीं खोता, और एक स्नैपशॉट इसे पूरा सँभालकर रखता है।',
  'write.longScene.noChapters':
    'इस खंड में {words} शब्द हैं, यानी एक पूरी किताब: इतनी लंबाई पर टाइपिंग धीमी हो जाती है। हर अध्याय एक शीर्षक (# अध्याय एक) से शुरू करें, तो Shiro इसे हर अध्याय के लिए एक खंड में बाँट सकता है।',
  'write.longScene.split': '{n} खंडों में बाँटें',
  'write.longScene.done':
    '{n} खंडों में बाँटा गया, हर अध्याय के लिए एक। पूरा खंड उसके स्नैपशॉट में है।',
  'write.longScene.failed': 'खंड को बाँटा नहीं जा सका। कुछ नहीं बदला गया।',
  'write.saveStatus.hint.paused':
    'यह खंड कहीं और बदला गया। टेक्स्ट के ऊपर चुनें कि कौन-सा वर्ज़न रखना है।',
  'write.menu': 'खंड के विकल्प',
  'write.noSnapshots': 'इस खंड का अभी कोई स्नैपशॉट नहीं है।',
  'write.merged': '{title} को इस खंड में मिला दिया गया। उसकी फ़ाइल ट्रैश में है।',
  'write.noNextScene': 'इसके अध्याय में इसके बाद कोई खंड नहीं है।',
  'write.restructureLocked': 'यह खंड लॉक है। इसे बाँटने या मिलाने के लिए अनलॉक करें।',
  'write.cloudHistoryHint': 'इस खंड के वे स्नैपशॉट जो Shiro Cloud ने 90 दिनों तक रखे।',
  'world.threadsPage.lede':
    'वे रहस्य, वादे और रिश्ते जिन्हें पाठक किताब-दर-किताब पढ़ते चलते हैं, हर एक को खोलने वाले खंड और उसे पूरा करने वाले खंड के साथ। ये सीरीज़ के अपने हैं, इसलिए हर किताब इन्हें देखती है।',
  'world.scan.lede':
    'वे नई एंट्रियाँ और तथ्य जो Shiro को आपके खंडों में मिले, हर एक उस वाक्य के साथ जिससे वह आया। जब तक आप स्वीकार नहीं करते, कथा-संसार में कुछ नहीं बदलता।',
  'world.scan.ledeAuto':
    'Auto मोड में Shiro आपके खंडों से नई एंट्रियाँ और तथ्य मिलते ही जोड़ देता है। वे यहाँ सूचीबद्ध हैं ताकि आप उन्हें जाँच सकें।',
  'world.scan.scanning': 'बदले गए खंड पढ़े जा रहे हैं',
  'world.scan.failed': 'Shiro खंड नहीं पढ़ पाया। फिर कोशिश करें।',
  'world.rule.hint':
    'जब आप कथा-संसार की जाँचों में कहते हैं, तो Shiro उन खंडों को पढ़ता है जिनमें इस एंट्री या इसके किसी दूसरे नाम का ज़िक्र है, और उन अंशों के बारे में बताता है जो इसे तोड़ते हैं।',
  'world.trackers.editHint':
    'front matter इसके तथ्यों, जाँचों और व्यू के नाम बताता है; उसके नीचे का टेक्स्ट वह प्रॉम्प्ट है जिसके साथ Shiro हर खंड पढ़ता है। बिना प्रॉम्प्ट वाला ट्रैकर वही रखता है जो आप हाथ से दर्ज करते हैं।',
  'world.trackers.try': 'इस खंड पर आज़माएँ',
  'world.trackers.scene': 'खंड',
  'world.trackers.nothing': 'इसे इस खंड में कुछ नहीं मिलता।',
  'world.continuity.rulesReading': 'उनका ज़िक्र करने वाले खंड पढ़े जा रहे हैं…',
  'world.map.asOf': 'खंड {n} तक: {title}',
  'world.map.asOfScene': 'खंड {n} तक',
  'world.map.scenes': '{n} खंड | {n} खंड',
  'world.map.together': '{n} खंड साथ में | {n} खंड साथ में',
  'world.map.focus.showScenes': 'खंड दिखाएँ',
  'world.map.focus.hideScenes': 'खंड छिपाएँ',
  'world.map.time.valueScene': '{where}, {n} में से खंड {s}',
  'world.map.time.follow': 'जो खंड लिखा जा रहा है, उसके साथ चलें',
  'world.map.time.marks':
    'बिंदु उन खंडों को दिखाते हैं जहाँ कोई रिश्ता शुरू होता है, बदलता है या ख़त्म होता है',
  'world.map.changed.open': 'खंड खोलें',
  'world.map.suggest.text':
    '{a} और {b} {n} खंडों में साथ हैं, पर नक्शे पर उनका कोई रिश्ता नहीं है।',
  'world.map.suggest.label': '{n} खंड साथ में',
  'world.map.start.intro':
    'Shiro को आपके खंडों में ये नाम मिले। जो ज़रूरी हैं, उन पर निशान लगाएँ और वे नक्शे पर आ जाते हैं।',
  'world.calendarMonths.iso':
    'किताब के खंड ISO तारीख़ों में दिनांकित हैं: यहाँ वे ग्रेगोरियन कैलेंडर पर हैं। कथा-संसार का अपना कैलेंडर, जब किताब अपने कहानी के समय उसमें पढ़ती है, तो उसके महीने उसके पेज पर होते हैं।',
  'world.calendarMonths.monthScenes': '{month}, कोई खंड नहीं | {month}, एक खंड | {month}, {n} खंड',
  'world.calendarMonths.days':
    'एक खंड कहानी के दिनों में दिनांकित है और कैलेंडर पर उसका कोई दिन नहीं है। | {n} खंड कहानी के दिनों में दिनांकित हैं और कैलेंडर पर उनका कोई दिन नहीं है।',
  'world.panel.scenes': 'खंड',
  'world.panel.scenesHere': 'इस किताब के {n} खंड में ज़िक्र। | इस किताब के {n} खंडों में ज़िक्र।',
  'world.panel.nothingFound':
    'इस एंट्री के लिए कुछ इंतज़ार में नहीं है। कथा-संसार के लिए स्कैन बदले गए खंड पढ़ता है।',
  'world.panel.noChanges':
    'पूरी किताब में इस एंट्री के लिए कुछ नहीं बदलता। पेज पर, किसी फ़ील्ड का ⋯ › किसी खंड से बदलाव… एक चरण जोड़ता है।',
  'world.panel.strip.pov': '{n} खंड में दृष्टिकोण। | {n} खंडों में दृष्टिकोण।',
  'world.panel.strip.setHere': '{n} खंड यहाँ घटता है। | {n} खंड यहाँ घटते हैं।',
  'world.panel.strip.named': '{n} खंड में ज़िक्र | {n} खंडों में ज़िक्र',
  'world.panel.strip.cardScenes': '{total} में से {hits} खंड | {total} में से {hits} खंड',
  'world.panel.lines.comments': 'इसके खंडों में {n} खुली | इसके खंडों में {n} खुली',
  'world.panel.tips.scenes': 'वे खंड जिनमें इस एंट्री का ज़िक्र है।',
  'world.panel.tips.changes': 'पूरी किताब में इस एंट्री के लिए क्या बदलता है, और किस खंड से।',
  'world.panel.tips.shiro':
    'आपके खंडों में Shiro को मिले तथ्य, जो आपकी स्वीकृति का इंतज़ार कर रहे हैं।',
  'world.panel.tips.comments': 'उन खंडों की टिप्पणियाँ जिनमें इस एंट्री का ज़िक्र है।',
  'world.scenesN': '{n} खंड | {n} खंड',
  'world.asOf.scene': 'खंड {n}: {title}',
  'world.changes.fromScene': 'किसी खंड से बदलाव…',
  'world.changes.scene': 'खंड से',
  'world.maps.noJourney': 'यहाँ तक किसी खंड में उनका कोई स्थान नहीं है।',
  'world.rename.body':
    'इस किताब में {name} का ज़िक्र {n} बार है। टेक्स्ट में भी इसे {to} में बदलें? हर बदले जाने वाले खंड का पहले एक स्नैपशॉट लिया जाता है। | इस किताब में {name} का ज़िक्र {n} बार है। टेक्स्ट में भी इसे {to} में बदलें? हर बदले जाने वाले खंड का पहले एक स्नैपशॉट लिया जाता है।',
  'authorship.panel.here': 'यह खंड',
  'authorship.dock.scene': 'यह खंड',
  'authorship.replay.lede': 'इस खंड का लेखन, लेखन-रिकॉर्ड से फिर से चलाकर।',
  'authorship.replay.empty':
    'इस खंड के लिए अभी कुछ दर्ज नहीं हुआ। आप इस पर काम करेंगे, तो इसका लेखन यहाँ दिखेगा।',
  'authorship.publish.scenes': 'खंड',
  'authorship.publish.noScenes': 'अभी कोई खंड नहीं है।',
  'authorship.publish.reportLede':
    'यह किताब कैसे लिखी गई, इसका रिकॉर्ड, पाठकों, प्रकाशक या मानव-लेखन कार्यक्रम के लिए: हर स्रोत का हिस्सा, लेखन के सत्र, और हर खंड के टेक्स्ट का फ़िंगरप्रिंट। Shiro इस डिवाइस पर इस पर हस्ताक्षर करता है।',
  'authorship.publish.matches': '{of} में से {n} खंडों का टेक्स्ट इस किताब में एक जैसा है।',
  'authorship.publish.clearHint':
    'इस प्रोजेक्ट के हर खंड का लेखन-रिकॉर्ड मिटाता है। टेक्स्ट जैसा है वैसा ही रहता है।',
  'authorship.publish.clearConfirm':
    'हर खंड के स्रोत और लेखन का इतिहास मिटा दिया जाता है। उसका टेक्स्ट रखा जाता है, और अब से बिना रिकॉर्ड के माना जाता है।',
  'authorship.publish.scene': 'खंड',
  'authorship.publish.verifyHow':
    'इस रिपोर्ट के JSON वर्ज़न में एक हस्ताक्षर है। यह जाँचने के लिए कि इसमें बदलाव नहीं हुआ, इसे Shiro में खोलें (प्रकाशन, लेखन-रिकॉर्ड), या इस पर shiro verify चलाएँ। हर खंड का फ़िंगरप्रिंट उसके सादे टेक्स्ट का SHA-256 है।',
  'publish.storyTime.hint':
    'वह कैलेंडर जिसमें कहानी के समय पढ़े जाते हैं। कोई न हो, तो खंड ISO तारीख़ें (1912-04-14) या कहानी के दिन (Day 3) लेते हैं। सह-लेखक इसे साझा करते हैं।',
  'publish.export.sceneBreak': 'खंड-विराम',
  'publish.export.copies.hints.zip':
    'Markdown फ़ोल्डर की एक zip, उन सब चीज़ों के साथ जो Shiro रखता है: अध्याय और खंड, नोट, {notebook}, बोर्ड, इतिहास, टिप्पणियाँ और सेटिंग। इम्पोर्ट इसे पूरा वापस लाता है, यहाँ या किसी दूसरे कंप्यूटर पर, और कोई भी एडिटर भी इसे खोल लेता है।',
  'publish.export.copies.hints.outline': 'अध्याय और खंड, शब्दों, स्थिति, लेबल और विवरण के साथ।',
  'publish.export.design.sceneBreak': 'खंडों के बीच',
  'publish.export.design.element.break': 'खंड-विराम',
  'publish.translate.estimate':
    '{model} के साथ {scenes} खंडों में अनुवाद के लिए {words} शब्द। लगभग {cost}।',
  'publish.translate.estimateFree':
    '{model} के साथ {scenes} खंडों में अनुवाद के लिए {words} शब्द। इस कंप्यूटर पर मुफ़्त।',
  'publish.translate.working': 'अनुवाद हो रहा है, {total} में से {done} खंड।',
  'publish.translate.hint':
    'Shiro जो अनुच्छेद लिखता है, वे उस भाषा के AI से बने टेक्स्ट माने जाते हैं, आपके दोबारा लिखने के बाद भी; मूल की AI उपयोग रिपोर्ट में अनुवाद शामिल नहीं होते। Shiro से छिपाए गए खंड कभी नहीं भेजे जाते।',
  'publish.translate.view.updateAll': 'इस खंड में {n} अपडेट करें',
  'publish.translate.view.translateScene': 'इस खंड का अनुवाद करें',
  'publish.translate.view.prev': 'पिछला खंड',
  'publish.translate.view.next': 'अगला खंड',
  'publish.translate.view.hidden': 'यह खंड Shiro से छिपा है: इसका अनुवाद ख़ुद लिखें।',
  'publish.translate.view.empty': 'इस खंड में अभी कोई टेक्स्ट नहीं है।',
  'publish.aiReport.scenes': 'खंड के अनुसार',
  'publish.aiReport.scene': 'खंड',
  'publish.ai.lede':
    'हर खंड में लिखना थमने पर Shiro उसे पढ़ता है और वह भर देता है जो आपने नहीं भरा: उसका विवरण, दृष्टिकोण, पात्र-सूची, स्थान और समय। हर मान उन शब्दों को साथ रखता है जिनसे वह आया। ये सेटिंग इस प्रोजेक्ट की हैं और इसके साथ सिंक होती हैं। आपके मॉडल Shiro AI › मॉडल में हैं।',
  'publish.trash.kinds.scene': 'खंड',
  'publish.review.noChapters': 'इस किताब में अभी खंडों वाला कोई अध्याय नहीं है।',
  'import.split': 'यहाँ खंडों में बाँटें',
  'import.splits.marker': 'खंड-विराम की पंक्तियाँ (* * * या #)',
  'starts.outline.done':
    'मैंने बोर्ड पर एक रूपरेखा रखी है: {chapters} अध्याय और {scenes} खंड, डैश वाले कार्डों के रूप में। जब तक आप इन्हें रखते नहीं, किताब में कुछ नहीं जुड़ता। मुझे बताएँ कि क्या बदलना है।',
  'ideas.chapter.label': 'इस अध्याय के लिए नाम, इसके खंडों से',
  'plugins.board.divider':
    '{title}, {detail}। यह कहाँ से शुरू हो, यह बदलने के लिए इसे किसी खंड पर खींचें, या Alt के साथ कोई तीर कुंजी दबाएँ।',
  'plugins.board.changed': '{plugin} ने {n} खंड बदला। | {plugin} ने {n} खंड बदले।',
  'templates.skipped':
    'नए खंड में छोड़ दिया गया, क्योंकि इस किताब में उस नाम का कोई फ़ील्ड या प्लॉटलाइन नहीं है: {names}।',
  'templates.project.groups.outline.hint':
    'बाइंडर में क्या है और खंड कैसे छाँटे जाते हैं: शीर्षक, प्लॉटलाइन, फ़ील्ड, लेबल और कीवर्ड।',
  'templates.project.keep.binder':
    'बाइंडर: भाग, अध्यायों और खंडों के शीर्षक, हर अध्याय का अपना टेम्पलेट, और शीर्षक के अनुसार नोट',
  'templates.project.keep.synopses':
    'खंडों के सारांश और बीट, अगली किताब के लिए प्रॉम्प्ट के रूप में',
  'templates.project.keep.details':
    'खंड के विवरण का लेआउट: उसकी श्रेणियाँ और हर एक में क्या दिखता है',
  'templates.project.keep.templatesNone':
    'नए खंडों, एंट्रियों और नोटों के लिए इस किताब के डिफ़ॉल्ट',
  'templates.project.never':
    'टेक्स्ट, नोटों में लिखी बातें, टिप्पणियाँ, एंट्रियों की सामग्री और खंडों के मान कभी शामिल नहीं होते।',
  'templates.newScene': 'टेम्पलेट से नया खंड',
  'templates.folderDefault.menu': 'यहाँ नए खंड इस्तेमाल करते हैं…',
  'templates.folderDefault.current': 'यहाँ नए खंड {name} इस्तेमाल करते हैं',
  'templates.folderDefault.currentBook': 'यहाँ नए खंड किताब का डिफ़ॉल्ट इस्तेमाल करते हैं',
  'templates.save.title.scene': 'इस खंड को टेम्पलेट के रूप में सहेजें',
  'templates.save.hint.chapter':
    'इसके खंडों के शीर्षक रखे जाते हैं, साथ में उनके दृष्टिकोण और विवरण में से वह जिस पर आप निशान लगाते हैं। उनका टेक्स्ट कभी नहीं रखा जाता।',
  'templates.save.keep.synopsis': 'विवरण, अगले खंड के विवरण के लिए प्रॉम्प्ट के रूप में',
  'templates.addFromTemplate.keeps': 'आपके अध्याय, खंड और टेक्स्ट जैसे हैं वैसे ही रहते हैं।',
  'templates.addFromTemplate.makes':
    'यह किताब अभी खाली है: टेम्पलेट इसे बनाता है, इसके अध्याय और खंड भी।',
  'templates.addFromTemplate.defaultsHint':
    'इस किताब में नया खंड, नई एंट्री और नया नोट क्या इस्तेमाल करते हैं। किसी को जैसा है वैसा छोड़ने के लिए उसका निशान हटाएँ।',
  'templates.addFromTemplate.defaultTargets.scene': 'नए खंड',
  'templates.settings.intro':
    'अध्याय, खंड, एंट्री और नोट के वे टेम्पलेट जो यह किताब अपने टेम्पलेट फ़ोल्डर में रखती है। नया अध्याय, नया खंड, नई एंट्री और नया नोट में ये सबसे पहले आते हैं, डिफ़ॉल्ट सबसे ऊपर।',
  'templates.settings.kinds.scene': 'खंड टेम्पलेट',
  'templates.settings.kindOne.scene': 'खंड',
  'templates.settings.defaultFor.scene': 'नए खंडों के लिए डिफ़ॉल्ट',
  'templates.settings.rowHint':
    'इस किताब के खंड, एंट्री और नोट टेम्पलेट, और वे जिन्हें नया खंड, नई एंट्री और नया नोट इस्तेमाल करते हैं।',
  'templates.editing.hint':
    'टेम्पलेट कोई टेक्स्ट नहीं रखता: खंड के प्रॉम्प्ट उसके खंड टेम्पलेट से आते हैं, सेटिंग › किताब › टेम्पलेट में।',
  'templates.share.kinds.scene': 'एक खंड टेम्पलेट',
  'templates.chapter.scenes': 'कोई खंड नहीं। | एक खंड। | {n} खंड।',
  'templates.questions.title.scene': '{name} से नया खंड',
  'templates.questions.scenes': 'खंड',
  'templates.questions.confirm.scene': 'खंड बनाएँ',
  'labelMenu.empty': 'लेबल बोर्ड पर खंड को उसका रंग देता है। नया बनाने के लिए कोई नाम टाइप करें।',
  'labelMenu.used':
    '{count} खंड इसे इस्तेमाल करता है। उसका कोई लेबल नहीं रहेगा। | {count} खंड इसे इस्तेमाल करते हैं। उनका कोई लेबल नहीं रहेगा।',
  'values.labelsHint':
    'खंडों के लिए रंगों वाली श्रेणियाँ। किसी लेबल का नाम बदलने या उसे मिटाने से वे सभी खंड बदल जाते हैं जो उसे इस्तेमाल करते हैं।',
  'values.statusesHint':
    'आपके काम के क्रम में हर खंड कहाँ है, क्रम से। नए खंड पहली स्थिति से शुरू होते हैं।',
  'values.keywordsHint':
    'ऐसे टैग जो किसी खंड पर कई हो सकते हैं, जैसे कोई विषय, मोटिफ़ या धागा। किसी का नाम बदलने या उसे मिटाने से वे सभी खंड बदल जाते हैं जिनमें वह है।',
  'values.updated': 'सहेजा गया। {n} खंड अपडेट हुआ। | सहेजा गया। {n} खंड अपडेट हुए।',
  'values.deleteText.label':
    '{n} खंड लेबल “{name}” इस्तेमाल करता है। उसके लिए कोई लेबल चुनें। | {n} खंड लेबल “{name}” इस्तेमाल करते हैं। उनके लिए कोई लेबल चुनें।',
  'values.deleteText.status':
    '{n} खंड की स्थिति “{name}” है। उसके लिए कोई स्थिति चुनें। | {n} खंडों की स्थिति “{name}” है। उनके लिए कोई स्थिति चुनें।',
  'values.deleteText.keyword':
    '{n} खंड में कीवर्ड “{name}” है। उसकी जगह देने के लिए कोई कीवर्ड चुनें, या कोई नहीं। | {n} खंडों में कीवर्ड “{name}” है। उनकी जगह देने के लिए कोई कीवर्ड चुनें, या कोई नहीं।',
  'drag.kind.scene': 'खंड',
  'drag.kind.chapter': 'अध्याय · {n} खंड | अध्याय · {n} खंड',
  'drag.lastScene':
    '{notebook} में {name} के रूप में कॉपी किया गया। किताब अपना आख़िरी खंड रखती है।',
  'notebook.about.people':
    'पात्र या असली लोग, और समूह। दृष्टिकोण, खंड में और खंडों में ज़िक्र। रिश्तों का नक्शा।',
  'notebook.about.places': 'स्थान, और हर खंड का स्थान।',
  'notebook.about.timeline':
    'घटनाएँ और कैलेंडर, खंडों में कहानी का समय और फ़्रेम। जाँचें और ट्रैकर।',
  'notebook.offScenes': '{n} खंड में इसके विवरण के मान हैं। | {n} खंडों में इसके विवरण के मान हैं।',
  'notebook.offClean': 'बंद करें और खंडों के मान हटाएँ',
  'properties.tabs.scene': 'खंड',
  'fields.defaultOn': 'नए खंडों के लिए चालू',
  'fields.defaultHint': 'नए खंड किससे शुरू होते हैं। जो खंड पहले से हैं, वे अपने मान रखते हैं।',
  'fields.inDetails': 'खंड के विवरण में दिखाएँ',
  'fields.hint':
    'हर फ़ील्ड जो किसी खंड में हो सकता है, उसी तरह समूहों में जैसे खंड का विवरण उन्हें दिखाता है। किसी फ़ील्ड को ले जाने के लिए उसे खींचें। सूची मोड हर फ़ील्ड को एक कॉलम के रूप में दिखाता है।',
  'fields.synced': 'हर खंड में Shiro इसे सिंक में रखता है। रोकने के लिए क्लिक करें।',
  'fields.unsynced':
    'सिंक में नहीं रखा गया। Shiro को इसे हर खंड में सिंक में रखने देने के लिए क्लिक करें।',
  'fields.hide': 'खंड के विवरण में छिपाएँ',
  'fields.list': 'खंड का विवरण',
  'fields.deleteText':
    '{n} खंड में {name} का मान है। फ़ील्ड मिटाने से वह उस खंड से हट जाता है। | {n} खंडों में {name} का मान है। फ़ील्ड मिटाने से वह उन खंडों से हट जाता है।',
  'fields.deleteChoice':
    '{n} खंड का {field} {name} है। उसका कोई नहीं रहेगा। | {n} खंडों का {field} {name} है। उनका कोई नहीं रहेगा।',
  'fields.filterLabel': 'खंड के फ़ील्ड से फ़िल्टर करें',
  'fields.filledBy': 'हर खंड में लिखना थमने पर Shiro इसे भरता है',
  'fields.question': 'हर खंड में {name} के लिए Shiro को क्या जवाब देना चाहिए?',
  'fields.filledOn': 'हर खंड में लिखना थमने पर Shiro {name} भरता है',
  'settings.notifications.peopleHints.takes':
    'किसी एजेंट का बनाया किसी खंड का विकल्प, आपकी किताब में के तहत।',
  'settings.editor.viewHint':
    'पूरी किताब एक टेक्स्ट के रूप में, या एक बार में एक खंड। कोई किताब प्रकाशन में, लेखन के तहत, अपना ख़ुद का चुन सकती है।',
  'settings.editor.viewValues.scene': 'एक खंड',
  'settings.editor.focusAnywhereHint':
    'टाइपराइटर स्क्रॉलिंग और धुंधलापन खंड में और पूरी किताब वाले व्यू में भी।',
  'settings.editor.continueHint': 'खंड के आख़िर में जारी रखें का विकल्प दें',
  'settings.editor.liveCountHint':
    'खंड, चुने गए हिस्से, अध्याय और किताब के शब्द, और खंड का लक्ष्य।',
  'settings.actions.builtin.draft-notes.hint':
    'पहले ड्राफ़्ट के हर खंड का ब्रीफ़ बनाता है और अब तक की किताब का हिसाब रखता है',
  'settings.actions.builtin.suggested-scenes.title': 'सुझाए गए खंड',
  'settings.actions.builtin.suggested-scenes.hint': 'वे खंड जो रूपरेखा में शायद छूट गए हों',
  'settings.actions.builtin.reading.title': 'खंड पढ़ना',
  'settings.actions.builtin.reading.hint': 'हर खंड में लिखना थमने पर खंड का विवरण भरता है',
  'settings.actions.drawer.wholeScene': 'पूरा खंड {model} पर चलता है।',
  'settings.actions.runOn.settle': 'जब किसी खंड में लिखना थमे',
  'settings.actions.readsValues.scene': 'खंड',
  'settings.actions.resultValues.data': 'खंड का डेटा',
  'settings.actions.toValues.fields': 'खंड के फ़ील्ड',
  'settings.shortcuts.keepGhostAlternative': 'Shiro के टेक्स्ट को खंड के विकल्प के रूप में रखें',
  'settings.shortcuts.find': 'खंड में ढूँढें',
  'settings.shortcuts.findReplace': 'खंड में ढूँढें और बदलें',
  'settings.shortcuts.nextScene': 'अगला खंड',
  'settings.shortcuts.previousScene': 'पिछला खंड',
  'settings.shortcuts.print': 'खंड प्रिंट करें',
  'settings.shortcuts.tabFind': 'किसी खंड, नोट या एंट्री पर जाएँ',
  'settings.skills.learn.intro':
    'Shiro आपके लिखे खंड पढ़ता है और एक आवाज़ स्किल का ड्राफ़्ट बनाता है: शब्द-चयन, लय, दृष्टिकोण और काल, संवाद, और वे शब्द जो आप कभी इस्तेमाल नहीं करते। लिखें और फिर से लिखें इसका पालन करते हैं, और आवाज़ में भटकाव खंडों को इसके सामने जाँचता है। सहेजने से पहले आप इसे संपादित कर सकते हैं।',
  'settings.skills.learn.bookHint': 'हर उस खंड में इस्तेमाल होता है जिसकी अपनी कोई आवाज़ नहीं है।',
  'settings.skills.learn.povHint':
    'सिर्फ़ उन खंडों में इस्तेमाल होता है जो {name} के दृष्टिकोण से कहे गए हैं, किताब की आवाज़ की जगह।',
  'settings.skills.learn.noScenes':
    'अभी टेक्स्ट वाला कोई खंड नहीं है। नीचे कुछ लेखन पेस्ट या अपलोड करें।',
  'settings.skills.learn.cap': 'Shiro {n} शब्दों तक पढ़ता है, हर खंड का एक हिस्सा।',
  'settings.skills.learn.learning': 'आपके खंड पढ़े जा रहे हैं',
  'settings.skills.learn.empty':
    'सीखने के लिए कुछ बचा नहीं। ऐसे खंड चुनें जो आपने ख़ुद लिखे हों, या टेक्स्ट जोड़ें।',
  'settings.skills.editor.povHint':
    'दृष्टिकोण वाले पात्र, कॉमा से अलग किए हुए। उनके खंड किताब की आवाज़ की जगह यह आवाज़ इस्तेमाल करते हैं।',
  'settings.skills.editor.measured':
    'आपके {n} शब्दों से मापा गया। आवाज़ में भटकाव इन मापों के सामने खंडों को अंक देता है।',
  'settings.plugins.templateKinds.template-scenes': 'खंड',
  'settings.ai.tasks.analysis': 'बैकग्राउंड में खंड का विवरण भरें',
  'settings.ai.tasks.analysisHint':
    'आपके लिखना रोकने के बाद हर खंड पढ़ता है और खाली फ़ील्ड भरता है: विवरण, दृष्टिकोण, स्थान, समय।',
  'settings.ai.tasks.meaningHint':
    'हर खंड एक बार पढ़ता है, फिर सिर्फ़ वह जो बदलता है, ताकि ⌘K और Shiro अर्थ के आधार पर अंश ढूँढ सकें।',
  'analysis.on.settle': 'जब किसी खंड में लिखना थमे',
  'analysis.reread.ask':
    'आपका {name} विश्लेषक बदल गया है। खंड फिर से पढ़ें? लगभग {words} शब्द। | आपका {name} विश्लेषक बदल गया है। {n} खंड फिर से पढ़ें? लगभग {words} शब्द।',
  'analysis.clear.done': 'हटा दिया गया। खंड बदलने पर फिर से पढ़े जाते हैं।',
  'analysis.sign.many': '{n} खंड पढ़े जा रहे हैं',
  'analysis.sign.offline':
    'एक खंड आपके ऑनलाइन होने का इंतज़ार कर रहा है | {n} खंड आपके ऑनलाइन होने का इंतज़ार कर रहे हैं',
  'analysis.sign.why': 'खंड के साइड पैनल को टेक्स्ट के साथ सिंक में रखने के लिए।',
  'analysis.sign.stopped': 'पढ़ना रुक गया। खंड बदलने पर फिर से पढ़े जाते हैं।',
  'inline.length.scene': 'खंड का बाकी हिस्सा',
  'inline.length.scenes': 'अगले खंड',
  'inline.noBeats': 'इस खंड में अभी कोई बीट नहीं है।',
  'inline.alternativeHint': 'खंड के विकल्प के रूप में रखें; किताब जैसी है वैसी रहती है',
  'inline.scopes.scene': 'यह खंड',
  'inline.followBeats': 'खंड की बीट का पालन करें',
  'inline.notice.proposed':
    'Shiro इसे अलग तरह से पढ़ता है। उसकी व्याख्या खंड के विवरण में इंतज़ार कर रही है। | Shiro {n} फ़ील्ड अलग तरह से पढ़ता है। उसकी व्याख्याएँ खंड के विवरण में इंतज़ार कर रही हैं।',
  'inline.next.title': 'अगले खंड लिखें',
  'inline.next.hint':
    'Shiro उन खाली खंडों का ड्राफ़्ट लिखता है जिनमें विवरण या बीट हैं; अगले {n} पर निशान लगा है, और आप और भी चुन सकते हैं। हर ड्राफ़्ट अपने खंड में तब तक इंतज़ार करता है जब तक आप उसे स्वीकार नहीं करते।',
  'inline.next.none': 'इसके बाद विवरण या बीट वाला कोई खाली खंड नहीं आता।',
  'inline.next.start': '1 खंड लिखें | {n} खंड लिखें',
  'inline.next.state.running': '{total} खंड लिखे जा रहे हैं · {total} में से {n}',
  'inline.next.state.done':
    '{total} में से {done} ड्राफ़्ट लिखे गए। ड्राफ़्ट पढ़ने के लिए कोई खंड खोलें।',
  'inline.next.state.doneFailed':
    '{total} में से {done} ड्राफ़्ट लिखे गए; 1 खंड नहीं लिखा जा सका। ड्राफ़्ट पढ़ने के लिए कोई खंड खोलें। | {total} में से {done} ड्राफ़्ट लिखे गए; {n} खंड नहीं लिखे जा सके। ड्राफ़्ट पढ़ने के लिए कोई खंड खोलें।',
  'scenePlan.step.hint':
    '{name} का एक चरण। एक चरण एक ही खंड का होता है: इसे यहाँ चुनने पर यह बाकी किसी भी खंड से हट जाता है।',
  'scenePlan.step.at': 'यह खंड: {pc}% पर',
  'scenePlan.step.add': 'इस खंड को {name} का एक चरण बनाएँ',
  'scenePlan.step.off': 'इसे इस खंड से हटाएँ',
  'scenePlan.aimPrompt': 'इस खंड को क्या करना है?',
  'scenePlan.newTip': 'इस खंड के लिए एक टिप',
  'beatsCard.hint':
    'हर पंक्ति में एक मुख्य बिंदु। खंड में कोई बिंदु आ जाने पर Shiro उस पर निशान लगा देता है।',
  'beatsCard.structure': 'खंड की संरचना',
  'notes.pin': 'खंड के बगल में पिन करें',
  'notes.linkScene': 'इस खंड से लिंक करें',
  'notes.unlinkScene': 'इस खंड से लिंक हटाएँ',
  'notes.linkSearch': 'कोई खंड या एंट्री ढूँढें',
  'notes.linkedScene': 'यह खंड',
  'notes.quickAdd': 'इस खंड में एक नोट जोड़ें',
  'notes.added': '{title} इस खंड में जोड़ा गया।',
  'links.scene': 'खंड',
  'bookmarks.empty':
    'अभी किसी पर स्टार नहीं लगा। किसी खंड, नोट या एंट्री के हेडर से उस पर स्टार लगाएँ।',
  'bookmarks.scene': 'खंड',
  'here.nobody': 'इस खंड में अभी कोई नहीं है। उन्हें इसकी पात्र-सूची में जोड़ें।',
  'here.card': 'इस खंड तक {name} क्या जानता है',
  'here.noChanges': 'इस खंड में किसी तथ्य में बदलाव नहीं।',
  'here.noFindings': 'इस खंड में कुछ नहीं मिला।',
  'projectSnapshots.hint':
    'Shiro Cloud पूरे प्रोजेक्ट को हर घंटे और हर दिन जैसा था, वैसा रखता है। सब कुछ किसी दिन की स्थिति में वापस लाने के लिए वह दिन चुनें: खंड, नोट, कथा-संसार, फ़ाइलें और सेटिंग। मुफ़्त खाता कल तक पीछे जाता है, Shiro Cloud 90 दिनों तक।',
  'projectSnapshots.hintStore':
    'Shiro Cloud पूरे प्रोजेक्ट को हर घंटे और हर दिन जैसा था, वैसा रखता है। सब कुछ किसी दिन की स्थिति में वापस लाने के लिए वह दिन चुनें: खंड, नोट, कथा-संसार, फ़ाइलें और सेटिंग।',
  'projectSnapshots.confirmMessage':
    'हर खंड, नोट, एंट्री और फ़ाइल हर डिवाइस पर वैसी ही लौट आती है जैसी तब थी। तब से जो जोड़ा गया, वह ट्रैश में जाता है, और प्रोजेक्ट अभी जैसा है वैसा रखा जाता है, ताकि आप उस पर वापस आ सकें।',
  'versions.outlineLede':
    'रूपरेखा का हर बदलाव, सबसे नया पहले। इनमें से कोई भी पूर्ववत करें: उसके बाद जो आया, वह बना रहता है। टेक्स्ट के बदलाव हर खंड के इतिहास में हैं।',
  'bookPage.cast.scenes': 'एक खंड | {n} खंड',
  'scenePage.showScene': '{name} पर वापस जाएँ, कर्सर वाला खंड',
  'scenePage.sceneTab': 'खंड',
  'scenePage.alternativesScenes': 'विकल्पों वाला एक खंड | विकल्पों वाले {n} खंड',
  'scenePage.scene': 'यह खंड',
  'scenePage.tips.note': 'इसका विवरण और वे खंड जिनसे यह लिंक है।',
  'scenePage.tips.findings': 'निशान और जो Shiro को इस खंड में मिला।',
  'scenePage.tips.versions': 'इस खंड का पहले का टेक्स्ट, और इसका हर बदलाव।',
  'scenePage.tips.alternatives': 'इस खंड के दूसरे रूप, सब रखे हुए। एक किताब में है।',
  'scenePage.tips.structure': 'किताब की संरचना, उसके अंक और हर बीट को आगे ले जाने वाले खंड।',
  'scenePage.tips.cast':
    'कथा-संसार के लोग और स्थान, इस हिसाब से कि कितने खंडों में उनका ज़िक्र है।',
  'agentNews.changed': '{by} ने यह खंड बदला',
  'agentNews.changedWords': '{by} ने यह खंड बदला: {words} शब्द',
  'agentNews.board.changed': '{by} ने {n} खंड बदला | {by} ने {n} खंड बदले',
  'alternatives.hint':
    'इस खंड के अलग-अलग रूप, सब रखे हुए। जो किताब में है, वही कंपाइल होता और गिना जाता है; किसी दूसरे में लिखने के लिए उसे खोलें।',
  'alternatives.empty':
    'इस खंड का कोई दूसरा रूप आज़माएँ, कोई दूसरा दृष्टिकोण या दूसरा अंत, इसे खोए बिना।',
  'alternatives.overview': 'विकल्पों वाले खंड, और हर एक का वह रूप जो किताब में है।',
  'alternatives.noneHere': 'यहाँ अभी किसी खंड के विकल्प नहीं हैं।',
  'alternatives.proposeHint':
    'आप इस खंड में सुझाव देते हैं: नया विकल्प प्रस्ताव के रूप में स्वामी के पास जाता है।',
  'alternatives.settleText': 'खंड वापस एक ही टेक्स्ट पर आ जाता है: यही, किताब में।',
  'alternatives.taken': 'इस खंड में उस नाम का एक विकल्प पहले से है।',
  'alternatives.limit':
    'एक खंड ज़्यादा से ज़्यादा {n} विकल्प रखता है। पहले किसी एक को तय करें या मिटाएँ।',
  'alternatives.notAllowed': 'आपकी भूमिका आपको इस खंड के विकल्प बदलने नहीं देती।',
  'alternatives.compile.option': '{name}, एक खंड | {name}, {n} खंड',
  'alternatives.compile.label': 'खंड के विकल्प',
  'alternatives.compile.inBook': 'जो किताब में है, खंड-दर-खंड',
  'alternatives.compile.hint':
    'जिन खंडों में उस नाम का विकल्प नहीं है, वे किताब वाला इस्तेमाल करते हैं। किसी वैकल्पिक संस्करण या पाठक की प्रति के लिए।',
  'alternatives.compile.none': 'अभी किसी खंड के विकल्प नहीं हैं।',
  'beside.noAlternativeText':
    'इस खंड में सिर्फ़ किताब वाला टेक्स्ट है। जब आप विकल्प वाले किसी खंड तक स्क्रॉल करते हैं, तो पैन अगला विकल्प दिखाता है।',
  'beside.keepThis': 'इस खंड को बगल में रखें',
  'beside.search': 'कोई खंड, नोट, एंट्री या फ़ाइल ढूँढें',
  'beside.groups.scenes': 'खंड',
  'beside.kinds.scene': 'खंड',
  'beside.editedThere': 'सिर्फ़ पढ़ने के लिए: टेक्स्ट में भी यह खंड दिख रहा है',
  'itemMenu.newSceneHere': 'इस अध्याय में नया खंड',
  'itemMenu.renameScene': 'खंड का नाम बदलें',
  'itemMenu.scenes': '{n} खंड | {n} खंड',
  'itemMenu.trashScenes': '{n} खंड ट्रैश में ले जाएँ | {n} खंड ट्रैश में ले जाएँ',
  'itemMenu.trashed': '{n} खंड ट्रैश में ले जाए गए।',
  'tabs.search': 'कोई खंड, नोट या एंट्री ढूँढें, या नया बनाएँ',
  'tabs.groups.scenes': 'खंड',
  'tabs.kindScene': 'खंड',
  'live.settingHint':
    'हर खुला खंड दूसरों की टाइपिंग उसी समय दिखाता है, और आपकी उन्हें। बंद: बदलाव तब आते हैं जब कोई खंड सहेजा जाता है।',
  'continuous.scene': 'खंड',
  'continuous.thisSceneAlone': 'सिर्फ़ यह खंड',
  'continuous.scenes': '{n} खंड | {n} खंड',
  'continuous.empty': 'यहाँ अभी कोई खंड नहीं है।',
  'continuous.locked': 'यहाँ एक खंड लॉक है, इसलिए यह टेक्स्ट सिर्फ़ पढ़ने के लिए है।',
  'continuous.blocked': 'कोई संपादन एक खंड से अगले खंड तक नहीं जा सकता। किसी एक खंड के भीतर चुनें।',
  'continuous.changedOutside': 'खंड Shiro के बाहर बदले गए और फिर से लोड किए गए।',
  'continuous.someReadOnly': 'यहाँ कुछ खंड सिर्फ़ पढ़ने के लिए हैं; बाकी संपादित किए जा सकते हैं।',
  'continuous.loadFailed':
    'Shiro यहाँ एक खंड पूरा नहीं खोल पाया, इसलिए यह व्यू सिर्फ़ पढ़ने के लिए है और फ़ाइल जैसी थी वैसी ही छोड़ दी गई है। | Shiro यहाँ {n} खंड पूरे नहीं खोल पाया, इसलिए यह व्यू सिर्फ़ पढ़ने के लिए है और फ़ाइलें जैसी थीं वैसी ही छोड़ दी गई हैं।',
  'slash.groups.scene': 'खंड और अध्याय',
  'slash.commands.rest-of-scene.title': 'खंड का बाकी हिस्सा',
  'slash.commands.rest-of-scene.description': 'खंड के अंत तक आगे लिखता है, बीट-दर-बीट।',
  'slash.commands.next-scenes.title': 'अगले खंड',
  'slash.commands.next-scenes.description':
    'आगे आने वाले खाली खंडों का ड्राफ़्ट उनके विवरण और बीट से लिखता है।',
  'slash.commands.new-scene.title': 'नया खंड',
  'slash.commands.new-scene.description': 'इसके बाद एक खंड शुरू करता है।',
  'slash.commands.split-scene.title': 'खंड यहाँ बाँटें',
  'slash.commands.split-scene.description': 'कर्सर के बाद का टेक्स्ट एक नए खंड में ले जाता है।',
  'slash.commands.merge-scene.title': 'अगले खंड से मिलाएँ',
  'slash.commands.merge-scene.description': 'इस अध्याय के अगले खंड को इससे जोड़ता है।',
  'slash.commands.new-chapter.description': 'इसके बाद एक अध्याय शुरू करता है, एक पहले खंड के साथ।',
  'slash.commands.section-break.description':
    'खंड के भीतर एक विराम, समय या स्थान में छलांग के लिए।',
  'slash.commands.snapshot.description': 'इस खंड की, अभी जैसा है वैसी, एक प्रति रखता है।',
  'slash.commands.scene-index.title': 'इस खंड में',
  'slash.commands.snapshot-view.description':
    'दिखाए गए हर खंड का एक नाम वाला स्नैपशॉट, तुलना करने या वापस जाने के लिए।',
  'slash.commands.fix-typography.description':
    'उद्धरण चिह्न, डैश, एलिप्सिस और स्पेस, चुने गए हिस्से में या खंड में।',
  'prose.rules.overused':
    'वे शब्द जो यहाँ किताब के बाकी हिस्से से कहीं ज़्यादा बार आते हैं। इस प्रोजेक्ट के हर खंड से तुलना की गई।',
  'revise.list.everyScene': 'हर खंड ({n})',
  'revise.list.keepsCopy': 'पहले हर खंड की एक प्रति रखता है।',
  'revise.clearConfirm':
    'हर खंड में {name} के रंग और मिटाया गया टेक्स्ट हटाएँ? टेक्स्ट जैसा है वैसा रहता है।',
  'revise.cleared': '1 खंड में {name} के रंग हटाए गए। | {n} खंडों में {name} के रंग हटाए गए।',
  'revise.panel.doneNext': 'हो गया, अगला खंड',
  'revise.panel.next': 'अगला खंड',
  'revise.panel.allDone': 'इस दौर का हर खंड पूरा हो गया।',
  'revise.panel.progress': '{total} में से {done} खंड पूरे',
  'revise.panel.checklist': 'इस खंड में',
  'revise.panel.noScene': 'चेकलिस्ट पर निशान लगाने के लिए कोई खंड खोलें।',
  'revise.panel.notInPass': 'यह खंड {name} में नहीं है।',
  'revise.panel.step': 'दौर में यह खंड',
  'revise.panel.tasks': 'इस खंड के टास्क',
  'revise.panel.removeConfirm':
    '{name} मिटाएँ? इसके रंग और इसमें हर खंड का चरण भी चले जाते हैं। टेक्स्ट रहता है।',
  'revise.panel.emptyText':
    'एक दौर किताब को एक ख़ास नज़र से पढ़ना है: संरचना, खंड, पंक्तियाँ, प्रूफ़। हर एक की अपनी चेकलिस्ट और रंग होता है, और उसमें आप जो बदलते हैं, वह उसी रंग में दिखता है।',
  'revise.start.scope': 'कौन-से खंड',
  'revise.start.scopeAll': 'हर खंड ({n})',
  'revise.start.checklist': 'हर खंड में क्या जाँचना है',
  'revise.start.sentenceLevel':
    'Shiro पूरा खंड ले जाए, मिलाए या दोबारा लिखे, उससे पहले मुझसे पूछें',
  'revise.start.snapshot': 'पहले हर खंड की एक प्रति रखें, ताकि आप तुलना कर सकें या वापस जा सकें',
  'revise.board.through.scene': '{total} में से {done} खंड पूरा | {total} में से {done} खंड पूरे',
  'revise.starters.check': 'इस खंड को {name} की चेकलिस्ट से जाँचें',
  'rhythm.notice.hour.body':
    '**वह घंटा चुनें जब आप आम तौर पर लिखते हैं**। लिखने के किसी दिन, जब अब तक कुछ भी गिना न गया हो, ==Shiro उस समय एक सूचना भेजता है==, उस खंड के साथ जहाँ आप रुके थे।',
  'tour.board.cards.text':
    'हर कॉलम एक अध्याय है, हर कार्ड एक खंड। कार्ड खींचें, और उसका टेक्स्ट भी साथ चला जाता है।',
  'tour.board.drawer.text':
    'साइड पैनल वह दिखाता है जो आप चुनते हैं: किसी खंड का विवरण, नोट और इतिहास।',
  'tour.write.outline.text':
    'अध्याय और खंड। किसी पर जाने के लिए क्लिक करें, क्रम बदलने के लिए खींचें, पूरी किताब और एक खंड के बीच बदलें।',
  'tour.write.drawer.text':
    'जिस खंड में आप हैं, उससे जुड़ी हर चीज़: विवरण, नोट, टिप्पणियाँ, इतिहास और स्नैपशॉट।',
  'tips.list.palette.body':
    '{keys} कुछ भी ढूँढ देता है: किताबें, खंड, एंट्रियाँ, कमांड और सहायता।\nजो चाहिए, उसके कुछ अक्षर टाइप करें और Enter दबाएँ। ==आपको यह जानने की ज़रूरत नहीं कि वह कहाँ है।==',
  'tips.list.trash.body':
    'मिटाया गया खंड या एंट्री किताब के ट्रैश में, **प्रकाशन** में, ==30 दिन इंतज़ार करती है==, फिर हमेशा के लिए चली जाती है।\nजो आपने काटा, उसे पढ़ने या वापस रखने के लिए ट्रैश खोलें।',
  'tips.list.lenses.body':
    'बोर्ड, लेखन, नोटबुक और प्रकाशन ==एक ही किताब हैं, चार तरह से देखी गई==।\n**एक में किया बदलाव बाकी में दिखता है**: बोर्ड पर कोई कार्ड ले जाएँ, और लेखन में उसका खंड भी चला जाता है।',
  'tips.list.cards.title': 'कार्ड से खंड खोलें',
  'tips.list.cards.body':
    'बोर्ड पर ==लेखन में उसका खंड खोलने== के लिए **किसी कार्ड पर डबल-क्लिक करें**।\nबोर्ड किताब का ढाँचा दिखाता है, लेखन में शब्द होते हैं। जितनी बार चाहें, आते-जाते रहें।',
  'tips.list.snapshot.body':
    'कोई बड़ा बदलाव करने से पहले, जिस खंड में आप हैं, उसका {keys} से ==स्नैपशॉट लें==, और उसे कोई नाम दें, जैसे “*दोबारा लिखने से पहले*”।\nअगर बदलाव ठीक न लगे, तो **स्नैपशॉट वहीं है**, खंड के इतिहास में, वापस जाने के लिए।',
  'tips.list.find.body':
    '{keys} उस खंड में ढूँढता है जिसमें आप हैं, या **पूरी किताब में**।\n{replaceKeys} बदलें खोलता है, ताकि ==किसी नाम या वाक्यांश को हर जगह एक साथ बदला जा सके==।',
  'tips.list.inbox.body':
    'बाईं ओर का **इनबॉक्स** ==किसी विचार को उसकी जगह तय होने से पहले पकड़ लेता है==।\nउसे लिख लें और खंड पर लौट आएँ। इनबॉक्स बाद में छाँटें, जब आप योजना बनाएँ।',
  'tips.list.drawer.title': 'साइड पैनल आपके खंड के साथ चलता है',
  'tips.list.drawer.body':
    'साइड पैनल ==उस खंड के साथ चलता है जिसमें आप हैं==: विवरण, नोट, टिप्पणियाँ और इतिहास।\nकिसी दूसरे खंड पर जाएँ, तो वह भी आपके साथ बदल जाता है।',
  'tips.list.board.title': 'कार्ड ले जाकर खंड ले जाएँ',
  'tips.list.board.body':
    '==खंड ले जाने के लिए उसका कार्ड खींचें==। लेखन में उसका टेक्स्ट भी साथ चला जाता है।\n**कुछ भी कॉपी नहीं होता, न खोता है**: यह वही खंड है, नई जगह पर।',
  'library.kinds.scene': 'खंड',
  'library.kindOf.scene': 'खंड',
  'library.left.scenes': 'एक खंड अंतिम नहीं | {n} खंड अंतिम नहीं',
  'itemMenu.chapterTrashedScenes':
    '“{title}” और उसका खंड ट्रैश में ले जाए गए। | “{title}” और उसके {n} खंड ट्रैश में ले जाए गए।',
  'review.keptMany': '{n} खंड रखा गया | {n} खंड रखे गए',
  'board.chosenBar.count': 'एक खंड | {n} खंड',
  'board.chosenBar.statusSet': 'एक खंड अब {status} है। | {n} खंड अब {status} हैं।',
  'board.chosenBar.labelSet': 'एक खंड का लेबल अब {label} है। | {n} खंडों का लेबल अब {label} है।',
  'board.chosenBar.labelCleared':
    'एक खंड का अब कोई लेबल नहीं है। | {n} खंडों का अब कोई लेबल नहीं है।',
  'revise.how.revise': 'खंड-दर-खंड। आप जो बदलते हैं, वह दौर का रंग ले लेता है।',
  'revise.readStep.done': 'पढ़ना पूरा · {n} खंड संशोधित करें | पढ़ना पूरा · {n} खंड संशोधित करें',
  'revise.readStep.doneAll':
    'या दौर का हर खंड संशोधित करें ({n}) | या दौर का हर खंड संशोधित करें ({n})',
  'revise.readStep.doneNothing':
    'पढ़ना पूरा · खंड संशोधित करें ({n}) | पढ़ना पूरा · हर खंड संशोधित करें ({n})',
  'revise.readStep.narrowed':
    'आपके चिह्नित {n} खंड का संशोधन हो रहा है। | आपके चिह्नित {n} खंडों का संशोधन हो रहा है।',
  'revise.readStep.widen': 'हर खंड संशोधित करें ({n}) | हर खंड संशोधित करें ({n})',
  'revise.finish.title': '{name} का हर खंड पूरा हो गया',
  'revise.list.inScene': 'हर खंड में',
  'revise.list.flow.directHint': 'दौर का हर खंड, एक-एक करके, संशोधन मोड में।',
  'revise.list.summary.copy.read':
    'Shiro पहले {n} खंड की एक प्रति रखता है, फिर लेखन पढ़ें मोड में चला जाता है। | Shiro पहले {n} खंडों की एक प्रति रखता है, फिर लेखन पढ़ें मोड में चला जाता है।',
  'revise.list.summary.copy.revise':
    'Shiro पहले {n} खंड की एक प्रति रखता है, फिर लेखन संशोधन मोड में चला जाता है। | Shiro पहले {n} खंडों की एक प्रति रखता है, फिर लेखन संशोधन मोड में चला जाता है।',
  'revise.start.bookChecksHint':
    'वह जिस पर कोई अकेला खंड निशान नहीं लगा सकता, जैसे “मध्य बिंदु कहानी को मोड़ देता है”।',
  'settings.actions.builtin.pass-checks.hint': 'किसी खंड में दौर की जाँचों के जवाब देता है',
  'revise.ask.asking': 'Shiro खंड पढ़ रहा है…',
  'report.plan.lead':
    'वे दौर जिनकी यह रिपोर्ट माँग करती है, उसी क्रम में जिसमें संपादक काम करते हैं: पहले संरचना, आख़िर में वाक्य। हर दौर सिर्फ़ उन खंडों को लेता है जिनके बारे में उसके निष्कर्ष हैं, और उसके निष्कर्ष उसकी कार्यसूची में जाते हैं।',
  'report.plan.scenes': '{n} खंड | {n} खंड',
  'write.step.new': 'नया खंड, अध्याय या भाग',
  'write.step.newScene': 'नया खंड',
  'write.step.fromTemplate': 'टेम्पलेट से नया खंड',
  'write.step.breakMade': 'विराम से नया खंड।',
  'settings.shortcuts.splitHere': 'कर्सर पर खंड बाँटें',
  'slash.commands.start-chapter.description':
    'यह खंड और इसके अध्याय में इसके बाद वाले खंड एक नया अध्याय शुरू करते हैं।',
  'start.beatsPage.line':
    'आपकी रूपरेखा किताब में है। Shiro हर खंड के मुख्य बिंदु उससे तय करता है जो उसमें आता है। किसी मुख्य बिंदु को बदलने के लिए उस पर क्लिक करें, ले जाने के लिए Alt के साथ तीर कुंजियाँ दबाएँ, या किसी खंड की योजना फिर से बनाने के लिए उसके शीर्षक के पास वाला ensō इस्तेमाल करें।',
  'start.beatsPage.failed': 'Shiro एक खंड पर रुक गया',
  'start.beatsPage.left': '1 खंड बिना मुख्य बिंदुओं के | {n} खंड बिना मुख्य बिंदुओं के',
  'start.beatsPage.someFailed': '1 खंड की योजना नहीं बन सकी | {n} खंडों की योजना नहीं बन सकी',
  'start.beatsPage.noSynopsis':
    'मुख्य बिंदु भर दिए गए · 1 खंड में योजना बनाने के लिए कोई सारांश नहीं है | मुख्य बिंदु भर दिए गए · {n} खंडों में योजना बनाने के लिए कोई सारांश नहीं है',
  'start.beatsPage.why': 'Shiro इन खंडों की योजना नहीं बना पाया।',
  'start.beatsPage.ask':
    '1 खंड में अभी कोई मुख्य बिंदु नहीं है। फिर भी ड्राफ़्ट लिखें? | {n} खंडों में अभी कोई मुख्य बिंदु नहीं है। फिर भी ड्राफ़्ट लिखें?',
  'start.beatsPage.againFailed': 'Shiro इस खंड की योजना फिर से नहीं बना पाया।',
  'start.beatsPage.contents': 'खंड',
  // A book of sections plans key points, not beats (docs/start-with-ai, "Beats").
  'start.steps.beats': 'मुख्य बिंदु',
  'start.flow.stage.beats': 'मुख्य बिंदु',
  'start.strip.filling': 'मुख्य बिंदु भरे जा रहे हैं: {total} में से {done}',
  'start.beatsPage.again': '{title} के मुख्य बिंदु फिर से तय करें',
  'start.beatsPage.fill': 'मुख्य बिंदु भरें',
  'start.beatsPage.sceneFailed': 'Shiro इस खंड की योजना नहीं बना पाया।',
  'start.beatsPage.done': 'मुख्य बिंदु भर दिए गए',
  'start.beatsPage.planning': 'मुख्य बिंदुओं की योजना बन रही है…',
  'start.beatsPage.kicker': 'AI के साथ · मुख्य बिंदु',
  'beatsCard.add': 'मुख्य बिंदु जोड़ें',
  'beatsCard.replan': 'मुख्य बिंदुओं की योजना फिर से बनाएँ',
  'beatsCard.plan': 'मुख्य बिंदुओं की योजना बनाएँ',
  'beatsCard.options': 'मुख्य बिंदु के विकल्प',
  'beatsCard.goTo': 'टेक्स्ट में मुख्य बिंदु {n} पर जाएँ',
  'beatsCard.first': 'पहले क्या आता है?',
  'beatsCard.slot': 'मुख्य बिंदु {n}: {name}',
  'beatsCard.beat': 'मुख्य बिंदु {n}',
  'beatsCard.title': 'मुख्य बिंदु',
  'start.draftPage.line':
    'Shiro हर खंड का ड्राफ़्ट उसकी बीट से लिखता है, एक के बाद एक, अब तक की किताब का हिसाब रखते हुए (कौन कहाँ है, किसे क्या पता है, क्या अभी खुला है) और हर अध्याय का ड्राफ़्ट बनने पर उसे जाँचते हुए। Shiro जैसे-जैसे लिखता है, हर खंड किताब में जाता है, लेखन में, जहाँ आप पढ़ और टिप्पणी कर सकते हैं: Shiro का एक बदलाव, जिसे इतिहास वापस ले सकता है।',
  'start.flow.stageLine.outline': 'अध्याय और खंड, टिप्पणियों में Shiro के साथ आकार देने के लिए।',
  'start.flow.stageLine.beats': 'हर खंड में क्या होता है, क़दम-दर-क़दम।',
  'start.flow.stageLine.draft': 'हर खंड अपनी बीट से लिखा हुआ, लेखन में तैयार।',
  'start.flow.scene': '{total} में से खंड {n}',
  'start.guide.beats':
    'आपकी रूपरेखा किताब में है। अब मैं हर खंड की बीट की योजना बना रहा हूँ: उसमें क्या होता है, क़दम-दर-क़दम। पन्ने पर कोई भी बीट बदलें।',
  'start.guide.draft':
    'बीट तय हो गई हैं। मैं उनसे पहला ड्राफ़्ट लिख रहा हूँ, खंड-दर-खंड। पहले अध्याय के बाद मैं रुकूँगा, ताकि आप बता सकें कि यह पढ़ने में कैसा लगता है।',
  'start.guide.taste':
    'पहला अध्याय लिख लिया गया है। पढ़ने में कैसा लगता है? किसी भी शब्द पर टिप्पणी करें, या नीचे के बटन से पूरे अध्याय पर, और मैं उससे आगे के हर खंड के लिए नियम बना लूँगा।',
  'start.draftPage.progress': 'ड्राफ़्ट लिखा जा रहा है: {total} में से {done} खंड',
  'start.draftPage.failed': 'Shiro एक खंड पर रुक गया',
  'start.draftPage.left': '1 खंड बिना ड्राफ़्ट के | {n} खंड बिना ड्राफ़्ट के',
  'start.why.notApplied': 'शब्द खंड में नहीं जा सके।',
  'start.draftPage.someFailed': '1 खंड नहीं लिखा जा सका | {n} खंड नहीं लिखे जा सके',
  'start.draftPage.why': 'Shiro ये खंड नहीं लिख पाया।',
  'start.draftPage.reading': 'अब तक की किताब पढ़ी जा रही है',
  'start.draftPage.notesOff':
    'Shiro अब तक की किताब पर अपने नोट नहीं ले पाया, इसलिए इस ड्राफ़्ट के लिए उसने कोशिश करना बंद कर दिया। खंड अपनी योजनाओं से आगे बढ़ते हैं।',
  'start.stop.taste.sub':
    'किसी भी शब्द पर, या पूरे अध्याय पर टिप्पणी करें: मैं उससे आगे के हर खंड के लिए नियम बनाता हूँ।',
  'start.stop.left': '1 खंड इंतज़ार कर रहा है | {n} खंड इंतज़ार कर रहे हैं',
  'start.ledger.intro':
    'हर लिखे गए खंड के बाद Shiro ने क्या नोट किया, और हर अगला खंड किस आधार पर लिखा जाता है। कोई पंक्ति बदलें, और अगले खंड उसका पालन करते हैं।',
  'start.ledger.empty': 'Shiro हर खंड का ड्राफ़्ट लिखते समय किताब के बारे में यहाँ नोट करता है।',
  'start.ledger.voiceHint':
    'हर खंड इस अंश की लय और लहजा बनाए रखता है: अगर किताब में आपका अपना टेक्स्ट है तो वह, वरना Shiro का लिखा पहला खंड। इसे बदलने के लिए अपना कोई अंश पेस्ट करें।',
  'start.ledger.add.facts': 'एक ब्योरा जिसके उलट कोई खंड न जाए',
  'start.plan.size': '1 खंड में लगभग {words} शब्द | {n} खंडों में लगभग {words} शब्द',
  'start.ledger.payoffsHint':
    'ड्राफ़्ट जो बात पहले बोता है और बाद में पूरी करता है, हर एक किसी बीट से जुड़ी। कोई पंक्ति बदलें, और जिन खंडों का ड्राफ़्ट अभी नहीं बना, वे उसका पालन करते हैं।',
  'start.ledger.nothing':
    'अभी कोई सेटअप तय नहीं: Shiro उन्हें अपने लिखे पहले खंड से पहले तय करता है।',
  'japanese.site.scene': 'यह खंड',
  'offline.sync.scenes': '{n} खंड | {n} खंड',
  'shareScene.menu': 'यह खंड साझा करें…',
  'shareScene.hint':
    'जिसके पास लिंक है, वह यह खंड ब्राउज़र में पढ़ सकता है, बिना खाते के। उनकी टिप्पणियाँ Shiro पैनल में, उसी अंश पर आती हैं।',
  'shareScene.needsPlan': 'किसी खंड का लिंक Shiro Cloud पर, सशुल्क प्लान के साथ, होस्ट होता है।',
  'shareScene.tooLarge':
    'एक लिंक के लिए यह बहुत ज़्यादा पाठ है। खंड को बाँटें और एक हिस्सा साझा करें।',
} satisfies Record<string, string>
