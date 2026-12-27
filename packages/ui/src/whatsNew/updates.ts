// What's new: one entry per change a writer would notice, newest first. The app shows the newest
// as a pile of cards in the corner (WhatsNewPile.vue), and meetshiro.com makes one post per entry
// and language from the same words (meetshiro.com/whats-new/ and /fr/nouveautes/). A post's file holds
// only its body; its title, lede, date and picture come from here.
//
// To add one: a new entry at the TOP of the list, the picture in src/assets/whats-new/<id>.webp
// (16:9, 1600 by 900), and a post body per language on the website. No imports here,
// so the site and the tests read the list as plain data.

export interface UpdateWords {
  /** The card's title and the post's headline. At most 60 characters. */
  title: string
  /**
   * The card's line, the post's lede and its search description: one sentence that stands on its
   * own (never "this menu"). 50 to 160 characters.
   */
  line: string
  /** What the picture shows, for readers who cannot see it. */
  alt: string
}

export interface ProductUpdate {
  /**
   * Kebab-case, permanent: the English post's address and what each writer's "seen" holds. Never
   * renamed, never reused.
   */
  id: string
  /** The day it merged, YYYY-MM-DD. */
  date: string
  /** The file in src/assets/whats-new/. */
  picture: string
  words: {
    en: UpdateWords
    /**
     * The other languages get their own addresses, as every page of the site does. Hindi and
     * Japanese keep Latin addresses (the site's lib/paths.ts), so their slug is the entry's id.
     */
    fr: UpdateWords & { slug: string }
    de: UpdateWords & { slug: string }
    es: UpdateWords & { slug: string }
    hi: UpdateWords & { slug: string }
    ja: UpdateWords & { slug: string }
  }
}

export const PRODUCT_UPDATES: ProductUpdate[] = [
  {
    id: 'lighter-local-models',
    date: '2026-12-26',
    picture: 'lighter-local-models.webp',
    words: {
      en: {
        title: 'Local Models That Take Up Less Room',
        line: 'Shiro shows how much memory your computer has left, gives a model’s memory back when you ask, and uses less of it while you write.',
        alt: 'Settings, This computer: 7.2 GB of memory available, Gemma 4 E4B in memory with a Free memory button, and a local speed test.',
      },
      fr: {
        slug: 'modeles-locaux-plus-legers',
        title: 'Des modèles locaux qui prennent moins de place',
        line: 'Shiro affiche la mémoire encore disponible, libère celle d’un modèle quand vous le demandez, et en utilise moins pendant que vous écrivez.',
        alt: 'Les réglages, Cet ordinateur : 7,2 Go de mémoire disponible, Gemma 4 E4B en mémoire avec un bouton pour la libérer, et un test de vitesse local.',
      },
      de: {
        slug: 'leichtere-lokale-modelle',
        title: 'Lokale Modelle, die weniger Platz brauchen',
        line: 'Shiro zeigt, wie viel Arbeitsspeicher noch frei ist, gibt den eines Modells auf Wunsch wieder frei und braucht beim Schreiben weniger davon.',
        alt: 'Einstellungen, Dieser Computer: 7,2 GB Speicher verfügbar, Gemma 4 E4B im Speicher mit einer Schaltfläche zum Freigeben und ein lokaler Geschwindigkeitstest.',
      },
      es: {
        slug: 'modelos-locales-mas-ligeros',
        title: 'Modelos locales que ocupan menos',
        line: 'Shiro muestra cuánta memoria queda disponible, libera la de un modelo cuando se lo pides y usa menos mientras escribes.',
        alt: 'Ajustes, Este ordenador: 7,2 GB de memoria disponible, Gemma 4 E4B en memoria con un botón para liberarla y una prueba de velocidad local.',
      },
      hi: {
        slug: 'lighter-local-models',
        title: 'लोकल मॉडल, जो कम जगह लेते हैं',
        line: 'Shiro दिखाता है कि कंप्यूटर में कितनी मेमोरी बची है, आपके कहने पर मॉडल की मेमोरी खाली करता है, और लिखते समय कम मेमोरी लेता है।',
        alt: 'सेटिंग में यह कंप्यूटर: 7.2 GB मेमोरी उपलब्ध, मेमोरी में Gemma 4 E4B और उसे खाली करने का बटन, और लोकल गति जाँच।',
      },
      ja: {
        slug: 'lighter-local-models',
        title: 'メモリを取りすぎないローカルモデル',
        line: '空きメモリの量が見えるようになり、使い終わったモデルのメモリはいつでも解放できます。執筆中に使うメモリも少なくなりました。',
        alt: '設定の「このコンピューター」。空きメモリは7.2 GB、メモリ上のGemma 4 E4Bと「メモリを解放」ボタン、ローカルの速度テストが並んでいます。',
      },
    },
  },
  {
    id: 'write-in-japanese',
    date: '2026-12-26',
    picture: 'write-in-japanese.webp',
    words: {
      en: {
        title: 'Write in Japanese, Down the Page',
        line: 'Shiro now sets Japanese the way novels are printed: vertical lines from right to left, readings beside the kanji, and a print PDF bound on the right.',
        alt: 'A Japanese scene in Write, set in vertical lines from right to left, with a reading beside a kanji and a count of 297 characters.',
      },
      fr: {
        slug: 'ecrire-en-japonais',
        title: 'Écrire en japonais, de haut en bas',
        line: 'Shiro compose le japonais comme les romans imprimés : en lignes verticales, de droite à gauche, avec la lecture des kanji et un PDF relié à droite.',
        alt: 'Une scène en japonais dans Écrire, en lignes verticales de droite à gauche, avec la lecture d’un kanji et un compte de 297 caractères.',
      },
      de: {
        slug: 'auf-japanisch-schreiben',
        title: 'Auf Japanisch schreiben, von oben nach unten',
        line: 'Shiro setzt Japanisch wie in gedruckten Romanen: senkrechte Zeilen von rechts nach links, Lesungen neben den Kanji und ein rechts gebundenes Druck-PDF.',
        alt: 'Eine japanische Szene in Schreiben, in senkrechten Zeilen von rechts nach links, mit einer Lesung neben einem Kanji und 297 gezählten Zeichen.',
      },
      es: {
        slug: 'escribir-en-japones',
        title: 'Escribe en japonés, de arriba abajo',
        line: 'Shiro compone el japonés como en las novelas impresas: líneas verticales de derecha a izquierda, lecturas junto a los kanji y un PDF encuadernado a la derecha.',
        alt: 'Una escena en japonés en Escribir, en líneas verticales de derecha a izquierda, con la lectura de un kanji y un recuento de 297 caracteres.',
      },
      hi: {
        slug: 'write-in-japanese',
        title: 'जापानी में लिखें, ऊपर से नीचे',
        line: 'Shiro अब जापानी वैसे ही दिखाता है जैसे उपन्यास छपते हैं: दाएँ से बाएँ खड़ी पंक्तियाँ, कांजी के पास उच्चारण, और दाईं ओर से बँधी किताब का PDF।',
        alt: 'लेखन में एक जापानी दृश्य: दाएँ से बाएँ खड़ी पंक्तियाँ, एक कांजी के पास उसका उच्चारण, और नीचे 297 अक्षरों की गिनती।',
      },
      ja: {
        slug: 'write-in-japanese',
        title: '縦書きで、日本語の小説を書く',
        line: '画面の上でも縦書きのまま書けます。漢字にルビを振り、文字数や原稿用紙の枚数を数え、右綴じの縦書きPDFとして書き出せます。',
        alt: '「執筆」で開いた日本語のシーン。右から左へ進む縦書きの本文に、漢字のルビが付き、下に297文字と表示されています。',
      },
    },
  },
  {
    id: 'write-in-hindi',
    date: '2026-12-26',
    picture: 'write-in-hindi.webp',
    words: {
      en: {
        title: 'Write in Hindi, With the Keyboard You Have',
        line: 'Type Hindi in Latin letters or on a Remington or InScript layout, bring in your Kruti Dev manuscripts, and weigh a verse matra by matra.',
        alt: 'A Hindi scene in Write: the word ghar typed in Latin letters, with five Hindi words to choose from under it.',
      },
      fr: {
        slug: 'ecrire-en-hindi',
        title: 'Écrire en hindi avec le clavier que vous avez',
        line: 'Tapez le hindi en lettres latines, en Remington ou en InScript, reprenez vos manuscrits en Kruti Dev, et comptez un vers matra par matra.',
        alt: 'Une scène en hindi dans Écrire : le mot ghar tapé en lettres latines, et cinq mots en hindi à choisir dessous.',
      },
      de: {
        slug: 'auf-hindi-schreiben',
        title: 'Auf Hindi schreiben, mit deiner Tastatur',
        line: 'Tippe Hindi in lateinischen Buchstaben, mit Remington oder InScript, übernimm Manuskripte in Kruti Dev und zähle einen Vers Matra für Matra.',
        alt: 'Eine Szene auf Hindi in Schreiben: das Wort ghar in lateinischen Buchstaben, darunter fünf Hindi-Wörter zur Auswahl.',
      },
      es: {
        slug: 'escribir-en-hindi',
        title: 'Escribe en hindi con el teclado que tienes',
        line: 'Escribe hindi con letras latinas, con Remington o con InScript, recupera tus manuscritos en Kruti Dev y mide un verso matra a matra.',
        alt: 'Una escena en hindi en Escribir: la palabra ghar escrita con letras latinas y, debajo, cinco palabras en hindi para elegir.',
      },
      hi: {
        slug: 'write-in-hindi',
        title: 'हिंदी में लिखें, उसी कीबोर्ड से जो आपके पास है',
        line: 'रोमन अक्षरों, रेमिंगटन या इनस्क्रिप्ट से हिंदी टाइप करें, कृतिदेव की पांडुलिपियाँ ले आएँ, और छंद की मात्राएँ एक-एक करके गिनें।',
        alt: 'लेखन में एक हिंदी दृश्य: रोमन अक्षरों में टाइप किया गया शब्द ghar, और उसके नीचे चुनने के लिए पाँच हिंदी शब्द।',
      },
      ja: {
        slug: 'write-in-hindi',
        title: '手元のキーボードで、ヒンディー語を書く',
        line: 'ローマ字、レミントン配列、InScript配列でヒンディー語を入力できます。Kruti Devの原稿を取り込み、詩の拍（マートラー）も数えられます。',
        alt: '「執筆」で開いたヒンディー語のシーン。ローマ字で打ったgharの下に、ヒンディー語の候補が5つ並んでいます。',
      },
    },
  },
  {
    id: 'covers-in-your-world',
    date: '2026-12-22',
    picture: 'covers-in-your-world.webp',
    words: {
      en: {
        title: 'Covers for the People and Places in Your World',
        line: 'Give a character, a place or any entry that takes a picture a cover across the top of its page, and drag it until the right part shows.',
        alt: 'Mara Vey’s page in World: a painting across the top, her round portrait over its lower edge, her name beside it.',
      },
      fr: {
        slug: 'couvertures-dans-le-monde',
        title: 'Des couvertures pour les gens et les lieux du Monde',
        line: 'Donnez une couverture à un personnage, à un lieu ou à toute fiche qui accepte une image, et faites-la glisser jusqu’au bon cadrage.',
        alt: 'La page de Mara Vey dans Monde : une peinture sur toute la largeur, son portrait rond posé sur le bord, son nom à côté.',
      },
      de: {
        slug: 'titelbilder-in-der-welt',
        title: 'Titelbilder für die Figuren und Orte deiner Welt',
        line: 'Gib einer Figur, einem Ort oder jedem Eintrag mit Bild ein Titelbild über die ganze Seitenbreite und zieh es, bis der richtige Teil zu sehen ist.',
        alt: 'Die Seite von Mara Vey in Welt: oben ein Gemälde über die ganze Breite, ihr rundes Porträt auf der Unterkante, daneben ihr Name.',
      },
      es: {
        slug: 'portadas-en-el-mundo',
        title: 'Portadas para los personajes y lugares de tu Mundo',
        line: 'Dale una portada a un personaje, a un lugar o a cualquier ficha que admita imagen, y arrástrala hasta que se vea la parte que quieres.',
        alt: 'La página de Mara Vey en Mundo: una pintura a todo lo ancho, su retrato redondo sobre el borde inferior y su nombre al lado.',
      },
      hi: {
        slug: 'covers-in-your-world',
        title: 'कथा-संसार के लोगों और जगहों के लिए कवर',
        line: 'किसी पात्र, जगह या चित्र लेने वाली किसी भी एंट्री के पेज पर ऊपर एक कवर लगाएँ, और उसे खींचकर तय करें कि कौन-सा हिस्सा दिखे।',
        alt: 'कथा-संसार में Mara Vey का पेज: ऊपर पूरी चौड़ाई में एक पेंटिंग, उसके निचले किनारे पर गोल पोर्ट्रेट, और बगल में नाम।',
      },
      ja: {
        slug: 'covers-in-your-world',
        title: '世界観の人物や場所に、表紙を',
        line: '登場人物や場所など、画像を付けられる項目のページ上部に表紙を付けられます。ドラッグすれば、見せたい部分に合わせられます。',
        alt: '「世界観」のMara Veyのページ。上部いっぱいに絵画の表紙、その下端に丸い肖像、横に名前が並んでいます。',
      },
    },
  },
  {
    id: 'far-waters',
    date: '2026-11-11',
    picture: 'far-waters.webp',
    words: {
      en: {
        title: 'Far Waters, a Nook Your Writing Sails Through',
        line: 'A nook in 3D, in every Shiro Cloud plan: a small boat with the heron on its bow, carried by your typing through six mythical places.',
        alt: 'Far waters in focus mode: a small boat with a lantern on still water, between giant lotus leaves, the scene’s text above it.',
      },
      fr: {
        slug: 'eaux-lointaines',
        title: 'Eaux lointaines, un nook que votre écriture fait naviguer',
        line: 'Un nook en 3D, dans toutes les formules Shiro Cloud : une barque, le héron à la proue, que votre frappe porte à travers six lieux mythiques.',
        alt: 'Eaux lointaines en mode concentration : une barque et sa lanterne sur une eau immobile, entre des feuilles de lotus géantes, le texte de la scène au-dessus.',
      },
      de: {
        slug: 'ferne-gewaesser',
        title: 'Ferne Gewässer, ein Nook, durch den dein Schreiben segelt',
        line: 'Ein Nook in 3D, in jedem Shiro-Cloud-Tarif: ein kleines Boot mit dem Reiher am Bug, von deinem Tippen durch sechs mythische Orte getragen.',
        alt: 'Ferne Gewässer im Fokusmodus: ein kleines Boot mit Laterne auf stillem Wasser zwischen riesigen Lotusblättern, darüber der Text der Szene.',
      },
      es: {
        slug: 'aguas-lejanas',
        title: 'Aguas lejanas, un nook por el que navega tu escritura',
        line: 'Un nook en 3D, en todos los planes de Shiro Cloud: una barca con la garza en la proa, llevada por tu tecleo a través de seis lugares míticos.',
        alt: 'Aguas lejanas en modo concentración: una barca con su farol sobre agua quieta, entre hojas de loto gigantes, con el texto de la escena encima.',
      },
      hi: {
        slug: 'far-waters',
        title: 'सुदूर जल, एक कोना जिसमें आपका लेखन नाव खेता है',
        line: 'हर Shiro Cloud प्लान में 3D वाला एक कोना: एक छोटी नाव, जिसके आगे बगुला बैठा है, और आपकी टाइपिंग उसे छह पौराणिक जगहों से होकर ले जाती है।',
        alt: 'फ़ोकस मोड में सुदूर जल: विशाल कमल-पत्तों के बीच ठहरे पानी पर लालटेन वाली एक छोटी नाव, ऊपर दृश्य का टेक्स्ट।',
      },
      ja: {
        slug: 'far-waters',
        title: 'はるかな水辺、書くほどに舟が進むヌック',
        line: 'すべてのShiro Cloudプランで使える3Dのヌック。舳先にサギを乗せた小さな舟が、タイピングに運ばれて6つの神話の地をめぐります。',
        alt: '集中モードの「はるかな水辺」。巨大な蓮の葉のあいだ、静かな水面にランタンを灯した小さな舟が浮かび、その上にシーンの本文があります。',
      },
    },
  },
  {
    id: 'import-a-series',
    date: '2026-11-11',
    picture: 'import-a-series.webp',
    words: {
      en: {
        title: 'Import a Whole Series in One Go',
        line: 'Import a series exported from Shiro and every book comes back in its place, with the series’ World, Research, reading order and release plan.',
        alt: 'Shiro’s Import offering The Tide Keepers as a whole series: three books and their chapters, with notes, entries and the Board coming as they are.',
      },
      fr: {
        slug: 'importer-une-serie',
        title: 'Importer une série entière d’un coup',
        line: 'Importez une série exportée de Shiro : chaque tome reprend sa place, avec le Monde et la Recherche de la série, l’ordre de lecture et le plan de parution.',
        alt: 'L’import de Shiro propose The Tide Keepers comme série entière : trois tomes et leurs chapitres, avec les notes, les fiches et le Tableau tels quels.',
      },
      de: {
        slug: 'reihe-importieren',
        title: 'Eine ganze Reihe auf einmal importieren',
        line: 'Importiere eine aus Shiro exportierte Reihe, und jedes Buch kommt an seinen Platz zurück, mit Welt, Recherche, Lesereihenfolge und Erscheinungsplan der Reihe.',
        alt: 'Der Import von Shiro bietet The Tide Keepers als ganze Reihe an: drei Bücher und ihre Kapitel, Notizen, Einträge und das Board kommen mit, wie sie sind.',
      },
      es: {
        slug: 'importar-una-serie',
        title: 'Importa una serie entera de una vez',
        line: 'Importa una serie exportada de Shiro y cada libro vuelve a su sitio, con el Mundo y la Investigación de la serie, el orden de lectura y el plan de publicación.',
        alt: 'La importación de Shiro ofrece The Tide Keepers como serie entera: tres libros y sus capítulos, con las notas, las fichas y el Tablero tal como están.',
      },
      hi: {
        slug: 'import-a-series',
        title: 'पूरी सीरीज़ एक बार में इम्पोर्ट करें',
        line: 'Shiro से एक्सपोर्ट की गई सीरीज़ इम्पोर्ट करें, और हर किताब अपनी जगह लौट आती है, सीरीज़ के कथा-संसार, शोध, पढ़ने के क्रम और रिलीज़ योजना के साथ।',
        alt: 'Shiro का इम्पोर्ट The Tide Keepers को पूरी सीरीज़ के रूप में दिखाता है: तीन किताबें और उनके अध्याय, और नोट, एंट्रियाँ और बोर्ड जैसे के तैसे।',
      },
      ja: {
        slug: 'import-a-series',
        title: 'シリーズ全体を一度にインポート',
        line: 'Shiroから書き出したシリーズをインポートすると、各作品が元の場所に戻ります。シリーズの世界観、リサーチ、読む順番、刊行計画もそのままです。',
        alt: 'ShiroのインポートでThe Tide Keepersをシリーズ全体として取り込む画面。3冊の作品とその章に加え、メモ、項目、ボードもそのまま入ります。',
      },
    },
  },
  {
    id: 'talk-to-shiro',
    date: '2026-11-11',
    picture: 'talk-to-shiro.webp',
    words: {
      en: {
        title: 'Talk to Shiro, and Hear It Answer',
        line: 'Hold the microphone in the chat to send a voice message, and Shiro reads its reply aloud. Hands-free, a pause sends what you said.',
        alt: 'The Ask Shiro chat with a voice message sent, its words under it, and Shiro’s reply being read aloud one sentence at a time.',
      },
      fr: {
        slug: 'parler-a-shiro',
        title: 'Parlez à Shiro, et écoutez sa réponse',
        line: 'Gardez le micro du chat enfoncé pour envoyer un message vocal, et Shiro lit sa réponse à voix haute. En mains libres, une pause envoie ce que vous avez dit.',
        alt: 'Le chat Demander à Shiro avec un message vocal envoyé, ses mots dessous, et la réponse de Shiro lue à voix haute phrase par phrase.',
      },
      de: {
        slug: 'mit-shiro-sprechen',
        title: 'Sprich mit Shiro und hör die Antwort',
        line: 'Halte im Chat das Mikrofon gedrückt, um eine Sprachnachricht zu senden, und Shiro liest seine Antwort vor. Freihändig schickt eine Pause ab, was du gesagt hast.',
        alt: 'Der Chat Shiro fragen mit einer gesendeten Sprachnachricht, ihren Worten darunter und Shiros Antwort, die Satz für Satz vorgelesen wird.',
      },
      es: {
        slug: 'hablar-con-shiro',
        title: 'Habla con Shiro y escucha su respuesta',
        line: 'Mantén pulsado el micrófono del chat para enviar un mensaje de voz y Shiro lee su respuesta en voz alta. Con manos libres, una pausa envía lo que dijiste.',
        alt: 'El chat Preguntar a Shiro con un mensaje de voz enviado, sus palabras debajo y la respuesta de Shiro leída en voz alta frase a frase.',
      },
      hi: {
        slug: 'talk-to-shiro',
        title: 'Shiro से बात करें, और उसका जवाब सुनें',
        line: 'वॉइस संदेश भेजने के लिए चैट में माइक्रोफ़ोन दबाए रखें, और Shiro अपना जवाब पढ़कर सुनाता है। हैंड्स-फ़्री में, एक ठहराव आपकी कही बात भेज देता है।',
        alt: 'Shiro से पूछें चैट में भेजा गया एक वॉइस संदेश, उसके नीचे उसके शब्द, और Shiro का जवाब, जो एक-एक वाक्य करके पढ़कर सुनाया जा रहा है।',
      },
      ja: {
        slug: 'talk-to-shiro',
        title: 'Shiroに話しかけて、答えを聞く',
        line: 'チャットのマイクを長押しするとボイスメッセージを送れて、Shiroは返事を読み上げます。ハンズフリーなら、話し終えて少し間をおくと送信されます。',
        alt: 'ボイスメッセージを送った「Shiroに聞く」チャット。メッセージの下にその言葉が表示され、Shiroの返事が1文ずつ読み上げられています。',
      },
    },
  },
  {
    id: 'board-cards',
    date: '2026-11-11',
    picture: 'board-cards.webp',
    words: {
      en: {
        title: 'A Board You Can Read at a Glance',
        line: 'Board cards now show what sets each scene apart, chapter headings stay in sight as you scroll, and a Compact zoom fits a whole act on screen.',
        alt: 'The Board in Shiro: four chapter columns under their headings, each scene card with its number, title, one line, place and who is there.',
      },
      fr: {
        slug: 'tableau-lisible',
        title: 'Un Tableau qui se lit d’un coup d’œil',
        line: 'Les fiches du Tableau montrent ce qui distingue chaque scène, les titres des chapitres restent visibles au défilement, et le zoom Compact tient un acte entier.',
        alt: 'Le Tableau de Shiro : quatre colonnes de chapitres sous leurs titres, chaque fiche avec son numéro, son titre, une ligne, le lieu et les personnages présents.',
      },
      de: {
        slug: 'lesbares-board',
        title: 'Ein Board, das du auf einen Blick liest',
        line: 'Board-Karten zeigen, was jede Szene ausmacht, Kapiteltitel bleiben beim Scrollen sichtbar, und der Zoom Kompakt zeigt einen ganzen Akt.',
        alt: 'Das Board in Shiro: vier Kapitelspalten unter ihren Überschriften, jede Szenenkarte mit Nummer, Titel, einer Zeile, Ort und wer dabei ist.',
      },
      es: {
        slug: 'tablero-legible',
        title: 'Un Tablero que se lee de un vistazo',
        line: 'Las tarjetas del Tablero muestran qué distingue a cada escena, los capítulos siguen a la vista al desplazarte y el zoom Compacto muestra un acto entero.',
        alt: 'El Tablero de Shiro: cuatro columnas de capítulos bajo sus títulos, cada tarjeta con su número, título, una línea, el lugar y quién está.',
      },
      hi: {
        slug: 'board-cards',
        title: 'एक नज़र में पढ़ा जा सकने वाला बोर्ड',
        line: 'बोर्ड के कार्ड अब दिखाते हैं कि हर दृश्य को क्या अलग बनाता है, स्क्रॉल करते समय अध्यायों के शीर्षक दिखते रहते हैं, और कॉम्पैक्ट ज़ूम में पूरा अंक समा जाता है।',
        alt: 'Shiro में बोर्ड: शीर्षकों के नीचे अध्यायों के चार कॉलम, हर दृश्य कार्ड पर उसकी संख्या, शीर्षक, एक पंक्ति, जगह और कौन मौजूद है।',
      },
      ja: {
        slug: 'board-cards',
        title: 'ひと目で読めるボード',
        line: 'ボードのカードに各シーンの特徴が表示されるようになりました。スクロールしても章の見出しは見えたままで、ズーム「コンパクト」なら一幕全体が画面に収まります。',
        alt: 'Shiroのボード。見出しの下に章の列が4つ並び、各シーンのカードに番号、タイトル、1行の要約、場所、登場人物が表示されています。',
      },
    },
  },
  {
    id: 'guided-first-run',
    date: '2026-11-10',
    picture: 'guided-first-run.webp',
    words: {
      en: {
        title: 'A First Run That Asks Before It Shows',
        line: 'New to Shiro? It now asks a few questions, opens two sample books, and shows each lens once, so the app starts at the size of your project.',
        alt: 'Shiro’s first run asking how much the writer has written, with three answers to choose from.',
      },
      fr: {
        slug: 'premier-lancement',
        title: 'Un premier lancement qui demande avant de montrer',
        line: 'Vous découvrez Shiro ? Il pose quelques questions, ouvre deux livres d’exemple et présente chaque vue une fois, pour démarrer à la taille de votre projet.',
        alt: 'Le premier lancement de Shiro demande combien vous avez déjà écrit, avec trois réponses au choix.',
      },
      de: {
        slug: 'erster-start',
        title: 'Ein erster Start, der fragt, bevor er zeigt',
        line: 'Neu bei Shiro? Es stellt jetzt ein paar Fragen, öffnet zwei Beispielbücher und zeigt jede Ansicht einmal, damit die App so groß beginnt wie dein Projekt.',
        alt: 'Der erste Start von Shiro fragt, wie viel du schon geschrieben hast, mit drei Antworten zur Auswahl.',
      },
      es: {
        slug: 'primer-inicio',
        title: 'Un primer inicio que pregunta antes de enseñar',
        line: '¿Eres nuevo en Shiro? Ahora hace unas preguntas, abre dos libros de ejemplo y muestra cada vista una vez, para empezar al tamaño de tu proyecto.',
        alt: 'El primer inicio de Shiro pregunta cuánto has escrito ya, con tres respuestas para elegir.',
      },
      hi: {
        slug: 'guided-first-run',
        title: 'पहली शुरुआत, जो दिखाने से पहले पूछती है',
        line: 'Shiro में नए हैं? अब वह कुछ सवाल पूछता है, दो नमूना किताबें खोलता है और हर लेंस एक बार दिखाता है, ताकि ऐप आपके प्रोजेक्ट के आकार से शुरू हो।',
        alt: 'Shiro की पहली शुरुआत, जो पूछती है कि लेखक ने कितना लिख लिया है, चुनने के लिए तीन जवाबों के साथ।',
      },
      ja: {
        slug: 'guided-first-run',
        title: '見せる前にたずねる、はじめての起動',
        line: 'はじめてShiroを使う方へ。いくつか質問をして、サンプルの本を2冊開き、各レンズを一度ずつ紹介するので、プロジェクトの規模に合わせて始められます。',
        alt: 'Shiroの初回起動画面。これまでにどれくらい書いたかをたずね、3つの答えから選べるようになっています。',
      },
    },
  },
]
