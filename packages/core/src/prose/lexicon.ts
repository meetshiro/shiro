// Word lists for the prose report, in English, French, German, Spanish, Hindi and Japanese. Words
// are lower case with straight apostrophes; a `*` in a phrase stands for any one word ("down *
// spine"). Projects add to these lists and remove from them in `project.json` (see settings.ts).
// Hindi is matched as foldIndic writes it (no nukta, chandrabindu as anusvara), so "ज़रा" and
// "जरा" are one word. Japanese has no spaces between words: its phrases are matched character by
// character (see analyze.ts), and the lists that need words (glue words, dialogue tags, strong
// language, numbers in words) are empty for it.

export type ProseLang = 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'

/**
 * Folds the spellings of Devanagari that writers use interchangeably: the nukta (ज़/ज, फ़/फ, ड़/ड)
 * and the chandrabindu (हँसी/हंसी). Other scripts are left as they are.
 */
export const foldIndic = (s: string) =>
  s
    .replace(/[\u0929\u0931\u0934\u0958-\u095F]/g, (c) => c.normalize('NFD'))
    .replace(/\u093C/g, '')
    .replace(/\u0901/g, '\u0902')

const words = (s: string) => foldIndic(s).trim().split(/\s+/)
const lines = (s: string) =>
  foldIndic(s)
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)

/**
 * Glue words: the words that hold a sentence together without carrying its meaning. They are
 * left out of echoes and word frequencies, and a sentence made mostly of them is sticky.
 */
export const GLUE: Record<ProseLang, string[]> = {
  en: words(`
    a an the and or but nor so yet for of to in on at by from with without into onto upon out up
    down off over under about above below after before between through during against among
    around across along behind beyond near since until till than as like via per
    i me my mine myself you your yours yourself yourselves he him his himself she her hers herself
    it its itself we us our ours ourselves they them their theirs themselves one ones
    this that these those there here who whom whose which what where when why how whether
    is am are was were be been being do does did done doing have has had having
    will would shall should can could may might must ought
    not no nor if then else also too very just only even still ever never now
    all any both each either neither every few many much more most other some such own same
    s t d ll m re ve don didn doesn isn wasn weren won wouldn couldn shouldn can't
  `),
  fr: words(`
    le la les l un une des du de d au aux à a en et ou mais donc or ni car que qu qui quoi dont où
    ce cet cette ces c ça cela ceci celui celle ceux celles
    je j me m moi tu te t toi il elle ils elles on lui leur leurs eux nous vous se s soi y
    mon ma mes ton ta tes son sa ses notre nos votre vos
    ne n pas plus point jamais rien personne
    suis es est sommes êtes sont étais était étions étiez étaient été être serai sera serons seront
    serait seraient soit soient fut furent
    ai as avons avez ont avais avait avions aviez avaient avoir eu aura auront aurait auraient
    par pour dans sur sous avec sans chez vers entre contre depuis pendant avant après comme si
    tout tous toute toutes même mêmes autre autres aussi bien alors puis encore déjà
    quand lorsque lorsqu puisque puisqu parce quelque quelques jusque jusqu
  `),
  de: words(`
    der die das den dem des ein eine einen einem einer eines und oder aber doch sondern denn
    weder als wie wenn ob dass daß weil da damit also zu um
    ich mich mir mein meine meinen meinem meiner meines du dich dir dein deine deinen deinem
    deiner deines er ihn ihm sein seine seinen seinem seiner seines sie ihr ihre ihren ihrem
    ihrer ihres es wir uns unser unsere unseren unserem unserer euch euer eure man sich
    in im ins an am ans auf aus bei beim mit nach von vom zum zur über unter vor hinter neben
    zwischen durch für gegen ohne bis seit während wegen trotz
    ist bin bist sind seid war warst waren wart gewesen wird werde wirst werden wurde wurden
    worden habe hast hat haben hatte hatten gehabt kann kannst können konnte konnten muss musst
    müssen musste mussten will willst wollen wollte wollten soll sollst sollen sollte sollten
    darf dürfen durfte mag möchte würde würden wäre wären hätte hätten
    nicht kein keine keinen keinem keiner auch nur noch schon so dann dort hier jetzt nun
    dies diese dieser diesen diesem dieses jene jener jenes alle alles allem jeder jede jedes
    jeden viel viele mehr einige etwas nichts
    wer wen wem wessen was wo wann warum welche welcher welches
  `),
  es: words(`
    el la los las lo un una unos unas al del de a en y e o u ni pero sino que qué quien quién
    quienes cuyo cuya donde cuando como
    yo me mí mi mis tú te ti tu tus él le les se sí su sus ella ellos ellas nos nosotros
    nosotras os usted ustedes nuestro nuestra nuestros nuestras conmigo contigo consigo
    este esta estos estas ese esa esos esas aquel aquella aquellos aquellas esto eso aquello
    por para con sin sobre entre hacia hasta desde contra según durante ante bajo tras
    es soy eres somos son era eras éramos eran fue fui fueron ser sido siendo será sería serían
    está estoy estás estamos están estaba estaban estuvo estar
    ha he has hemos han había habían habría hay haber hubo
    no ya más menos tan tanto también todo toda todos todas otro otra otros otras mismo misma
    algo nada si porque aunque pues entonces luego así aquí allí ahí
  `),
  hi: words(`
    का के की को में से पर ने तक लिए साथ बाद पहले ऊपर नीचे अंदर बाहर पास द्वारा बिना तरफ़ ओर बारे
    और या व एवं लेकिन मगर किंतु परंतु बल्कि तो भी ही कि अगर यदि जब तब जो सो क्योंकि इसलिए ताकि
    चाहे फिर
    मैं मैंने मुझे मुझसे मेरा मेरी मेरे हम हमने हमें हमसे हमारा हमारी हमारे तू तुझे तेरा तेरी तेरे तुम तुमने तुम्हें
    तुम्हारा तुम्हारी तुम्हारे आप आपने आपको आपसे आपका आपकी आपके वह वो उसे उस उससे उसका उसकी उसके उसने
    वे उन्हें उन उनसे उनका उनकी उनके उन्होंने यह ये इसे इस इससे इसका इसकी इसके इसने इन इन्हें इनका
    इनकी इनके इन्होंने अपना अपनी अपने ख़ुद कोई कुछ सब सभी हर किसी किसे किस कौन क्या कहाँ कब क्यों
    कैसे जिस जिसे जिसका जिसकी जिसके जिन जिन्हें जिसने
    है हैं हूँ हो था थी थे थीं होगा होगी होंगे होगे हुआ हुई हुए होता होती होते रहा रही रहे
    गया गई गए गयी गये
    न नहीं ना मत सिर्फ़ बस अब यहाँ वहाँ जहाँ ऐसा ऐसी ऐसे वैसा वैसी वैसे जैसा जैसी जैसे
  `),
  // Japanese glue is particles inside a run of characters: it is not counted word by word.
  ja: [],
}

/** Weakeners and fillers: qualifiers and hedges that soften a sentence without adding to it. */
export const FILLERS: Record<ProseLang, string[]> = {
  en: lines(`
    very
    really
    just
    quite
    rather
    somewhat
    actually
    basically
    simply
    totally
    completely
    absolutely
    literally
    definitely
    certainly
    truly
    extremely
    incredibly
    suddenly
    slightly
    a bit
    a little
    kind of
    sort of
    began to
    started to
    seemed to
    seems to
    in fact
    at all
    a lot
  `),
  fr: lines(`
    très
    vraiment
    juste
    assez
    plutôt
    un peu
    quelque peu
    tout à fait
    complètement
    totalement
    absolument
    littéralement
    carrément
    franchement
    simplement
    réellement
    véritablement
    extrêmement
    soudain
    soudainement
    tout à coup
    légèrement
    en fait
    au fond
    en quelque sorte
    une sorte de
    se mit à
    commença à
    sembla
    semblait
    semble
    semblaient
  `),
  de: lines(`
    sehr
    wirklich
    eigentlich
    irgendwie
    ziemlich
    ein bisschen
    ein wenig
    einfach
    total
    völlig
    absolut
    komplett
    regelrecht
    buchstäblich
    durchaus
    gewissermaßen
    sozusagen
    quasi
    echt
    tatsächlich
    überaus
    äußerst
    unglaublich
    plötzlich
    auf einmal
    im grunde
    im prinzip
    fing an zu
    begann zu
    schien zu
    scheint zu
    schienen zu
  `),
  es: lines(`
    muy
    realmente
    verdaderamente
    bastante
    un poco
    totalmente
    completamente
    absolutamente
    literalmente
    simplemente
    básicamente
    francamente
    ciertamente
    sumamente
    extremadamente
    increíblemente
    de repente
    de pronto
    repentinamente
    súbitamente
    ligeramente
    en realidad
    de hecho
    en cierto modo
    una especie de
    más bien
    empezó a
    comenzó a
    se puso a
    pareció
    parecía
    parecían
  `),
  hi: lines(`
    बहुत
    बहुत ही
    काफ़ी
    थोड़ा
    थोड़ी
    थोड़े
    थोड़ा सा
    थोड़ी सी
    ज़रा
    ज़रा सा
    वाकई
    वास्तव में
    दरअसल
    असल में
    सचमुच
    सच में
    बिल्कुल
    बिलकुल
    एकदम
    पूरी तरह
    पूरी तरह से
    अचानक
    एकाएक
    सहसा
    कुछ हद तक
    एक तरह से
    एक तरह का
    एक तरह की
    करने लगा
    करने लगी
    करने लगे
    ऐसा लगा
    ऐसा लग रहा था
  `),
  // Matched character by character, so none of these may sit inside a common longer word
  // ("実は" is in "果実は", "単に" in "簡単に": left out).
  ja: lines(`
    とても
    すごく
    ものすごく
    非常に
    かなり
    本当に
    ほんとうに
    実際に
    まったく
    全く
    完全に
    絶対に
    少し
    ちょっと
    いささか
    なんとなく
    なんだか
    ある意味
    いわば
    一種の
    基本的に
    突然
    いきなり
    し始めた
    ように見えた
    ような気がした
  `),
}

/**
 * Wordy or formal words with a plainer alternative: `word = alternative`. `(verb)` after a word
 * means it counts only as a verb: "permit" is wordy for "let", not as in "a fishing permit".
 */
export const SIMPLER: Record<ProseLang, string[]> = {
  en: lines(`
    utilize = use
    utilized = used
    utilizes = uses
    utilizing = using
    utilise = use
    utilised = used
    in order to = to
    commence = begin
    commenced = began
    facilitate = help
    approximately = about
    sufficient = enough
    assistance = help
    demonstrate = show
    demonstrated = showed
    endeavor = try
    endeavour = try
    terminate = end
    terminated = ended
    purchase (verb) = buy
    purchased = bought
    additional = more
    numerous = many
    prior to = before
    subsequently = later
    in the event that = if
    at this point in time = now
    due to the fact that = because
    in spite of the fact that = although
    regarding = about
    inquire = ask
    inquired = asked
    obtain = get
    obtained = got
    individuals = people
    accomplish = do
    accomplished = did
    acquire = get
    acquired = got
    ascertain = find out
    attempt (verb) = try
    attempted = tried
    consequently = so
    nevertheless = but
    possess = have
    possessed = had
    proceed = go
    proceeded = went
    reside = live
    resided = lived
    retain = keep
    transmit = send
    indicate = show
    indicated = showed
    initiate = start
    initiated = started
    modify = change
    optimal = best
    perceive = see
    perceived = saw
    permit (verb) = let
    remainder = rest
    therefore = so
    whilst = while
    with regard to = about
    the majority of = most
    has the ability to = can
    is able to = can
    in close proximity = near
    for the purpose of = for
    a great deal of = much
    at the present time = now
  `),
  fr: lines(`
    afin de = pour
    afin que = pour que
    effectuer = faire
    effectua = fit
    effectué = fait
    effectuée = faite
    néanmoins = mais
    toutefois = mais
    par conséquent = donc
    en raison de = à cause de
    à l'heure actuelle = aujourd'hui
    procéder à = faire
    procéda à = fit
    demeurer = rester
    demeura = resta
    demeurait = restait
    être en mesure de = pouvoir
    dans le but de = pour
    suite à = après
    au niveau de = pour
    en ce qui concerne = pour
    de manière à = pour
    au sein de = dans
    auparavant = avant
    davantage = plus
    posséder = avoir
    possédait = avait
    nécessiter = demander
    nécessitait = demandait
    débuter = commencer
    débuta = commença
    solutionner = résoudre
    en dépit de = malgré
    étant donné que = comme
    à l'instar de = comme
    de surcroît = en plus
    par ailleurs = aussi
    acquérir = obtenir
    dorénavant = désormais
  `),
  de: lines(`
    aufgrund = wegen
    aufgrund dessen = deshalb
    bezüglich = über
    hinsichtlich = bei
    diesbezüglich = dazu
    seitens = von
    mittels = mit
    zwecks = für
    infolgedessen = deshalb
    nichtsdestotrotz = trotzdem
    nichtsdestoweniger = trotzdem
    demzufolge = also
    dementsprechend = also
    im rahmen von = bei
    in bezug auf = über
    im hinblick auf = für
    aus diesem grund = deshalb
    zum gegenwärtigen zeitpunkt = jetzt
    zum jetzigen zeitpunkt = jetzt
    zu diesem zeitpunkt = da
    ist in der lage = kann
    war in der lage = konnte
    sind in der lage = können
    waren in der lage = konnten
    eine entscheidung treffen = entscheiden
    traf eine entscheidung = entschied
    zur verfügung stellen = geben
    stellte zur verfügung = gab
    in erwägung ziehen = erwägen
    unter beweis stellen = zeigen
    beinhalten = enthalten
    beinhaltet = enthält
    beinhaltete = enthielt
    beabsichtigen = wollen
    beabsichtigte = wollte
    tätigen = machen
    tätigte = machte
    getätigt = gemacht
    durchgeführt = gemacht
    erfolgen = geschehen
    erfolgte = geschah
    benötigen = brauchen
    benötigte = brauchte
    benötigt = braucht
    verfügen über = haben
    verfügte über = hatte
    befand sich = war
    befindet sich = ist
    befanden sich = waren
    gegenwärtig = jetzt
    unverzüglich = sofort
    ausreichend = genug
    zahlreiche = viele
    eine vielzahl von = viele
    im vorfeld = vorher
    im anschluss an = nach
    anschließend = dann
  `),
  es: lines(`
    a fin de = para
    con el fin de = para
    con el objeto de = para
    con el propósito de = para
    debido a = por
    debido a que = porque
    dado que = como
    en relación con = sobre
    con respecto a = sobre
    en lo que respecta a = sobre
    en lo referente a = sobre
    en el marco de = en
    a nivel de = en
    en el día de hoy = hoy
    en la actualidad = hoy
    en este momento = ahora
    no obstante = pero
    por consiguiente = por eso
    asimismo = también
    utilizar = usar
    utilizó = usó
    utilizaba = usaba
    utilizado = usado
    efectuar = hacer
    efectuó = hizo
    realizar = hacer
    realizó = hizo
    llevar a cabo = hacer
    llevó a cabo = hizo
    procedió a = empezó a
    iniciar = empezar
    inició = empezó
    finalizar = terminar
    finalizó = terminó
    poseer = tener
    poseía = tenía
    adquirir = conseguir
    adquirió = consiguió
    obtener = conseguir
    obtuvo = consiguió
    solicitar = pedir
    solicitó = pidió
    manifestó = dijo
    proporcionar = dar
    proporcionó = dio
    en caso de que = si
    en el caso de que = si
    a pesar de que = aunque
    con anterioridad = antes
    con posterioridad = después
    posteriormente = después
    previamente = antes
    un gran número de = muchos
    una gran cantidad de = mucho
    tener la capacidad de = poder
    estar en condiciones de = poder
    tomar una decisión = decidir
    tomó la decisión de = decidió
    hacer referencia a = mencionar
    hizo referencia a = mencionó
  `),
  hi: lines(`
    का प्रयोग = का इस्तेमाल
    प्रयोग किया = इस्तेमाल किया
    प्रयोग करें = इस्तेमाल करें
    प्रयोग करना = इस्तेमाल करना
    प्रयोग करके = इस्तेमाल करके
    सहायता = मदद
    प्रतीक्षा = इंतज़ार
    आवश्यकता = ज़रूरत
    आवश्यक = ज़रूरी
    के उपरांत = के बाद
    उपरांत = बाद
    के पश्चात = के बाद
    पश्चात = बाद
    तत्पश्चात = फिर
    किंतु = लेकिन
    परंतु = लेकिन
    अतः = इसलिए
    अतएव = इसलिए
    यद्यपि = हालाँकि
    तथापि = फिर भी
    प्रारंभ = शुरू
    आरंभ = शुरू
    समाप्त = ख़त्म
    प्राप्त किया = पाया
    प्राप्त करना = पाना
    प्रदान किया = दिया
    प्रदान करना = देना
    प्रदान करता = देता
    प्रदान करती = देती
    उपलब्ध कराना = देना
    उपलब्ध कराया = दिया
    अवलोकन किया = देखा
    वार्तालाप = बातचीत
    अत्यंत = बहुत
    अत्यधिक = बहुत ज़्यादा
    शीघ्र = जल्दी
    शीघ्रता से = जल्दी
    तत्काल = तुरंत
    वर्तमान में = अभी
    के माध्यम से = से
    के संबंध में = के बारे में
    के विषय में = के बारे में
    के उद्देश्य से = के लिए
    इस बात के बावजूद कि = हालाँकि
    इस तथ्य के बावजूद कि = हालाँकि
    निर्णय लिया = तय किया
    निर्णय लेना = तय करना
    क्रय किया = ख़रीदा
    भोजन = खाना
    नेत्र = आँखें
    पुनः = फिर से
    सम्मुख = सामने
    समक्ष = सामने
    प्रत्येक = हर
    संपूर्ण = पूरा
    सम्पूर्ण = पूरा
    स्मरण = याद
    प्रश्न = सवाल
    उत्तर दिया = जवाब दिया
    कदापि नहीं = कभी नहीं
  `),
  // Matched character by character, like the fillers.
  ja: lines(`
    することができる = できる
    することができた = できた
    することができない = できない
    することができなかった = できなかった
    することが可能 = できる
    を行う = をする
    を行った = をした
    を実施する = をする
    を実施した = をした
    において = で
    における = の
    に関して = について
    ということ = こと
    というもの = もの
    であるため = ため
    にもかかわらず = のに
    その結果として = その結果
    を使用する = を使う
    を使用した = を使った
    を開始する = を始める
    を開始した = を始めた
    を終了する = を終える
    を終了した = を終えた
    を購入する = を買う
    を購入した = を買った
    を所有する = を持つ
    を所有している = を持っている
    現時点で = 今
    させていただきます = します
    させていただく = する
  `),
}

/** Set phrases worn smooth by use. */
export const CLICHES: Record<ProseLang, string[]> = {
  en: lines(`
    at the end of the day
    in the nick of time
    all of a sudden
    dead as a doornail
    cold as ice
    quiet as a mouse
    white as a sheet
    pale as a ghost
    light as a feather
    fit as a fiddle
    busy as a bee
    crystal clear
    time stood still
    heart skipped a beat
    blood ran cold
    down * spine
    butterflies in * stomach
    dark and stormy night
    at the crack of dawn
    avoid it like the plague
    better late than never
    last but not least
    only time will tell
    few and far between
    in the blink of an eye
    the calm before the storm
    a race against time
    against all odds
    silver lining
    tip of the iceberg
    think outside the box
    it goes without saying
    needle in a haystack
    scared to death
    bored to death
    frozen in fear
    rooted to the spot
    stopped dead in * tracks
    eyes like saucers
    didn't reach * eyes
    jaw dropped
    the silence was deafening
    deafening silence
    pitch black
    bated breath
    the moment of truth
    in the heat of the moment
    out of the blue
    head over heels
    heart of gold
    nerves of steel
    cold sweat
    with a heavy heart
    lump in * throat
    a chill ran down
    let out a breath * didn't know
    hit the ground running
    a matter of time
    as old as time
  `),
  fr: lines(`
    au bout du compte
    en fin de compte
    à la fin de la journée
    en un clin d'oeil
    blanc comme un linge
    pâle comme la mort
    froid comme la glace
    un silence de mort
    un silence de plomb
    le temps s'arrêta
    le temps s'était arrêté
    * coeur manqua un battement
    * sang se glaça
    un frisson * parcourut
    le calme avant la tempête
    une course contre la montre
    contre toute attente
    la goutte d'eau qui fait déborder le vase
    la partie émergée de l'iceberg
    il va sans dire
    une aiguille dans une botte de foin
    mort de peur
    figé sur place
    cloué sur place
    n'atteignait pas * yeux
    le coeur battant
    le coeur lourd
    une boule dans la gorge
    des papillons dans le ventre
    à la vitesse de l'éclair
    rapide comme l'éclair
    noir comme la nuit
    doux comme un agneau
    fort comme un boeuf
    têtu comme une mule
    malin comme un singe
    dans le feu de l'action
    le moment de vérité
    une sueur froide
    les nerfs à vif
    un froid glacial
    à couper le souffle
    un silence assourdissant
    comme si sa vie en dépendait
    retenir son souffle
    le souffle coupé
  `),
  de: lines(`
    am ende des tages
    in letzter sekunde
    in letzter minute
    aus heiterem himmel
    totenstille
    mucksmäuschenstill
    kreidebleich
    leichenblass
    kalt wie eis
    weiß wie die wand
    federleicht
    pechschwarz
    stockdunkel
    glasklar
    kristallklar
    die zeit stand still
    die zeit schien stillzustehen
    * herz setzte einen schlag aus
    * blut gefror
    ein schauer lief * über den rücken
    schmetterlinge im bauch
    eine dunkle und stürmische nacht
    in aller herrgottsfrühe
    besser spät als nie
    last but not least
    zu guter letzt
    die zeit wird es zeigen
    im handumdrehen
    im bruchteil einer sekunde
    die ruhe vor dem sturm
    ein wettlauf gegen die zeit
    allen widrigkeiten zum trotz
    ein silberstreif am horizont
    die spitze des eisbergs
    über den tellerrand
    es versteht sich von selbst
    eine nadel im heuhaufen
    zu tode erschrocken
    zu tode gelangweilt
    starr vor angst
    starr vor schreck
    wie angewurzelt
    wie vom donner gerührt
    wie vom blitz getroffen
    mit offenem mund
    die stille war ohrenbetäubend
    ohrenbetäubende stille
    mit angehaltenem atem
    der moment der wahrheit
    in der hitze des gefechts
    hals über kopf
    ein herz aus gold
    nerven aus stahl
    kalter schweiß
    schweren herzens
    einen kloß im hals
    ein kloß im hals
    eine frage der zeit
    so alt wie die welt
    hielt den atem an
    * herz schlug * bis zum hals
    * herz klopfte * bis zum hals
    blitzschnell
    schnell wie der blitz
    stur wie ein esel
    stark wie ein bär
    schlau wie ein fuchs
  `),
  es: lines(`
    al fin y al cabo
    a fin de cuentas
    al final del día
    en el último momento
    en un abrir y cerrar de ojos
    blanco como la nieve
    blanco como el papel
    pálido como un muerto
    pálido como la cera
    frío como el hielo
    ligero como una pluma
    negro como el carbón
    negro como la noche
    claro como el agua
    más claro que el agua
    un silencio sepulcral
    un silencio de muerte
    el silencio era ensordecedor
    un silencio ensordecedor
    el tiempo se detuvo
    * corazón dio un vuelco
    * corazón se saltó un latido
    se le heló la sangre
    * sangre se heló
    un escalofrío * recorrió
    mariposas en el estómago
    una noche oscura y tormentosa
    al despuntar el alba
    más vale tarde que nunca
    por último pero no menos importante
    solo el tiempo lo dirá
    la calma antes de la tormenta
    la calma que precede a la tormenta
    una carrera contrarreloj
    una carrera contra el tiempo
    contra viento y marea
    contra todo pronóstico
    la punta del iceberg
    pensar fuera de la caja
    ni que decir tiene
    huelga decir
    una aguja en un pajar
    muerto de miedo
    muerto de aburrimiento
    paralizado por el miedo
    clavado en el sitio
    se quedó de piedra
    contuvo la respiración
    conteniendo la respiración
    el momento de la verdad
    en el calor del momento
    caído del cielo
    de la noche a la mañana
    perdidamente enamorado
    un corazón de oro
    nervios de acero
    un sudor frío
    con el corazón en un puño
    un nudo en la garganta
    cuestión de tiempo
    tan viejo como el mundo
    rápido como un rayo
    como alma que lleva el diablo
    terco como una mula
    fuerte como un toro
    astuto como un zorro
    como si le fuera la vida en ello
  `),
  hi: lines(`
    दिल की धड़कन तेज़
    दिल की धड़कनें तेज़
    दिल बैठ गया
    दिल टूट गया
    पैरों तले ज़मीन खिसक
    पैरों तले से ज़मीन खिसक
    सिर पर आसमान टूट
    आसमान टूट पड़ा
    होश उड़ गए
    होश फ़ाख़्ता हो गए
    रोंगटे खड़े हो गए
    ख़ून खौल उठा
    चेहरे का रंग उड़ गया
    चेहरा पीला पड़ गया
    सन्नाटा छा गया
    मौत का सा सन्नाटा
    मौत जैसा सन्नाटा
    राहत की साँस ली
    चैन की साँस ली
    आँखें फटी की फटी
    आँखों में आँसू आ गए
    आँखें भर आईं
    पलक झपकते ही
    बिजली की तरह
    बिजली की सी तेज़ी
    आग बबूला
    हक्का-बक्का रह
    समय पंख लगाकर उड़
    वक़्त पंख लगाकर उड़
    दिन दूनी रात चौगुनी
    चाँद सा चेहरा
    चाँद जैसा चेहरा
    बर्फ़ सा ठंडा
    पत्थर की तरह जम
    अँधेरी तूफ़ानी रात
    तूफ़ान से पहले की शांति
    जान में जान आई
    ज़मीन आसमान का फ़र्क़
    कानों पर विश्वास नहीं
    आँखों पर विश्वास नहीं
  `),
  // Matched character by character: a phrase cut before its verb ending matches every form.
  ja: lines(`
    早鐘を打
    目から鱗
    雷に打たれたよう
    時が止まったよう
    時間が止まったよう
    水を打ったよう
    蜘蛛の子を散らす
    鳩が豆鉄砲
    血の気が引
    背筋が凍
    背筋に冷たいもの
    頭が真っ白に
    胸が締め付けられ
    胸がいっぱいに
    息をのむほど
    息を呑むほど
    抜けるような青空
    透き通るような白い肌
    雪のように白い
    鬼のような形相
    天使のような笑顔
    花のような笑顔
    太陽のような笑顔
    まるで夢のよう
    夢のような時間
    あっという間に
    光陰矢のごとし
    嵐の前の静けさ
    石のように固ま
    死んだように眠
    泥のように眠
    穴があったら入りたい
    目を丸くし
    耳を疑
    手に汗握
    手に汗を握
    運命の歯車
    暗い嵐の夜
    静寂が支配
    沈黙が支配
  `),
}

/**
 * Speech verbs used as dialogue tags. `plain` ones (said, asked) go unnoticed by readers; the
 * others draw attention to themselves, which is sometimes the point and often not.
 */
export const TAGS: Record<ProseLang, { plain: string[]; other: string[] }> = {
  en: {
    plain: words('said says say asked asks'),
    other: words(`
      whispered whispers shouted shouts yelled yells exclaimed exclaims muttered mutters
      murmured murmurs cried cries screamed screams hissed hisses growled growls snapped snaps
      sighed sighs laughed laughs chuckled chuckles replied replies answered answers retorted
      retorts added adds continued continues barked barks snarled snarls breathed breathes
      called calls admitted admits agreed agrees announced announces begged begs bellowed
      bellows blurted blurts croaked croaks declared declares demanded demands drawled drawls
      gasped gasps grumbled grumbles grunted grunts insisted insists interrupted interrupts
      joked jokes mumbled mumbles mused muses pleaded pleads purred purrs quipped quips
      remarked remarks repeated repeats roared roars scoffed scoffs shrieked shrieks snorted
      snorts sobbed sobs spat spits stammered stammers stuttered stutters suggested suggests
      teased teases told tells urged urges wailed wails warned warns wondered wonders yelped
      ventured offered observed noted explained explains protested protests objected
      conceded countered confessed promised threatened whimpered whined
    `),
  },
  fr: {
    plain: words('dit dis disait dirent demanda demande demandait'),
    other: words(`
      murmura murmure chuchota chuchote cria crie hurla hurle souffla souffle exclama écria
      répondit répond répliqua réplique ajouta ajoute lança lance grogna grogne gémit soupira
      soupire rit ricana ricane marmonna marmonne bredouilla balbutia protesta proteste insista
      insiste avoua admit expliqua explique poursuivit poursuit reprit reprend continua
      continue annonça déclara ordonna supplia implora menaça promit coupa interrompit
      rétorqua objecta observa remarqua nota conclut suggéra proposa plaisanta grommela
      maugréa siffla cracha aboya rugit tonna glapit sanglota pleurnicha étonna lâcha glissa
      fit fait railla gronda
    `),
  },
  de: {
    plain: words('sagte sagt sagten fragte fragt fragten'),
    other: words(`
      flüsterte flüstert rief ruft schrie schreit brüllte brüllt murmelte murmelt raunte raunt
      zischte zischt knurrte knurrt fauchte faucht seufzte seufzt lachte lacht kicherte kichert
      antwortete antwortet entgegnete entgegnet erwiderte erwidert konterte kontert fügte
      bellte bellt stöhnte stöhnt keuchte keucht hauchte haucht stammelte stammelt stotterte
      stottert gestand gesteht verkündete verkündet erklärte erklärt verlangte verlangt
      forderte fordert bettelte bettelt bat flehte fleht beharrte beharrt unterbrach unterbricht
      scherzte scherzt grummelte grummelt brummte brummt maulte mault nuschelte nuschelt
      sinnierte schnurrte witzelte bemerkte bemerkt wiederholte wiederholt donnerte grölte
      spottete spottet höhnte schnaubte schnaubt schluchzte schluchzt piepste quiekte jammerte
      jammert warnte warnt drängte drängt versprach verspricht drohte droht wimmerte wimmert
      winselte jaulte meinte meint korrigierte ergänzte ergänzt beteuerte versicherte
      protestierte widersprach widerspricht schimpfte schimpft kreischte kreischt
    `),
  },
  es: {
    plain: words('dijo dice decía dijeron preguntó pregunta preguntaba'),
    other: words(`
      susurró susurra murmuró murmura gritó grita chilló chilla exclamó exclama vociferó bramó
      rugió gruñó gruñe masculló musitó suspiró suspira rio rió ríe respondió responde contestó
      contesta replicó replica añadió añade agregó agrega continuó continúa prosiguió insistió
      insiste admitió confesó explicó explica anunció declaró ordenó suplicó imploró rogó
      amenazó prometió interrumpió espetó objetó observó señaló comentó concluyó sugirió
      propuso bromeó refunfuñó siseó escupió ladró tronó sollozó gimió gimoteó balbuceó
      tartamudeó farfulló jadeó resopló bufó protestó advirtió repitió soltó inquirió aulló
      canturreó ironizó
    `),
  },
  hi: {
    plain: words('कहा बोला बोली बोले पूछा'),
    other: words(`
      चिल्लाया चिल्लाई चिल्लाए चीखा चीखी चीखे फुसफुसाया फुसफुसाई फुसफुसाए बुदबुदाया बुदबुदाई
      बुदबुदाए बड़बड़ाया बड़बड़ाई बड़बड़ाए गरजा गरजी गरजे दहाड़ा दहाड़ी दहाड़े हँसा हँसे मुस्कुराया
      मुस्कुराई मुस्कुराए मुस्कराया मुस्कराई मुस्कराए सिसका सिसके हकलाया हकलाई हकलाए गुर्राया
      गुर्राई गुर्राए झल्लाया झल्लाई झल्लाए टोका बताया समझाया जोड़ा दोहराया पुकारा कराहा कराही
      कराहे चहका चहकी चहके फटकारा
    `),
  },
  // Speech verbs follow 「」 inside a run of characters: Japanese tags are not counted.
  ja: { plain: [], other: [] },
}

/** Pronouns after an inverted tag: "dit-elle", "demanda-t-il", "said he". */
export const TAG_SUBJECTS = new Set(
  words(`il elle ils elles on je tu nous vous he she they i we you`),
)

// ---------------------------------------------------------------- grammar helpers

/** English words in -ly that are not adverbs, or not the kind worth flagging. */
export const NOT_ADVERBS_EN = new Set(
  words(`
    only early family reply supply apply comply rely ally rally belly bully holy ugly silly jelly
    italy july fly sly lily lonely friendly lovely lively likely costly deadly elderly curly
    burly chilly hilly holly jolly wily oily smelly woolly ghostly homely kindly lowly manly
    orderly scholarly sickly stately timely ugly unlikely wobbly wrinkly prickly bubbly cuddly
    daily weekly monthly yearly hourly nightly assembly butterfly anomaly monopoly melancholy
    folly gully sully dolly molly polly emily sally billy kelly lilly reilly ely
  `),
)

/** Adverbs that link one sentence to the last rather than colour a verb: not flagged. */
export const LINKING_EN = new Set(
  words(`
    consequently accordingly additionally conversely similarly firstly secondly thirdly lastly
  `),
)

/** Degree words: before a participle they make it an adjective ("slightly frayed", "very tired"). */
export const DEGREE_EN = new Set(
  words(`
    very so too quite rather slightly somewhat extremely incredibly really fairly pretty
    completely totally utterly deeply terribly awfully most more less least
  `),
)

/**
 * Participles of feeling that read as adjectives after "be" ("she was frustrated with it"),
 * unless an agent follows: "she was frightened by the noise" is a passive.
 */
export const FEELINGS_EN = new Set(
  words(`
    amazed amused annoyed astonished bewildered bored concerned confused delighted depressed
    devastated disappointed disgusted distressed embarrassed excited exhausted fascinated
    frightened frustrated horrified impressed interested irritated overwhelmed pleased puzzled
    relieved satisfied scared shocked stunned surprised terrified thrilled tired troubled
    worried stressed ashamed alarmed relaxed determined convinced
  `),
)

/** Participles of verbs that take no object, so cannot be passive: "he was gone". */
export const INTRANSITIVE_EN = new Set(
  words(`
    gone come fallen risen arisen vanished disappeared departed arrived happened died
    existed occurred become
  `),
)

/** French nouns and verbs ending in -ment that are not adverbs. */
export const NOT_ADVERBS_FR = new Set(
  words(`
    ment moment comment gouvernement mouvement sentiment jugement vêtement bâtiment appartement
    élément événement évènement comportement changement commencement logement département
    document argument instrument monument ciment aliment fragment segment serment tourment
    parlement règlement testament traitement médicament paiement remerciement enseignement
    établissement développement équipement environnement engagement froment piment régiment
    compliment agrément supplément complément tempérament firmament armement amendement
    aboutissement accompagnement acharnement affrontement agacement ajustement allongement
    amusement aménagement arrangement attachement avertissement bâillement balbutiement
    battement bombardement bouleversement chuchotement claquement craquement déplacement
    déroulement divertissement écoulement effondrement égarement embarquement emplacement
    encouragement enlèvement entraînement épuisement étonnement évanouissement frémissement
    frottement gémissement glissement grincement grondement hurlement isolement jaillissement
    rassemblement ralentissement renseignement ressentiment rugissement saignement sifflement
    soulagement soulèvement tremblement vieillissement étouffement aboiement dénouement
    dévouement éternuement ralliement ronronnement bourdonnement raisonnement rayonnement
    fonctionnement pressentiment consentement ornement châtiment aiment sèment dément clément
    véhément lament ferment
  `),
)

/** Words that come before a noun: "un moment", "le mouvement". An adverb never follows one. */
export const DETERMINERS_FR = new Set(
  words(`
    le la les l un une des du de d au aux ce cet cette ces mon ma mes ton ta tes son sa ses notre
    nos votre vos leur leurs quel quelle chaque tout tel telle aucun aucune nul nulle
  `),
)

/** Forms of "be" that make a passive in English. */
export const BE_EN = new Set(words('am is are was were be been being'))

/** Irregular English past participles. */
export const PARTICIPLES_EN = new Set(
  words(`
    arisen awoken beaten become begun bent bet bitten bled blown broken bred brought built burnt
    bought caught chosen come cost crept cut dealt dug done drawn dreamt driven drunk eaten
    fallen fed felt fought found fled flung flown forbidden forgotten forgiven frozen got gotten
    given gone ground grown hung heard hidden hit held hurt kept knelt known laid led leant left
    lent let lain lit lost made meant met paid put quit read ridden rung risen run said seen
    sought sold sent set shaken shed shot shown shrunk shut sung sunk sat slain slept slid slung
    slit spoken sped spent spilt spun spat split spread sprung stood stolen stuck stung struck
    strung sworn swept swollen swum swung taken taught torn told thought thrown thrust trodden
    understood woken worn woven wept won wound withdrawn wrung written
  `),
)

/** English -ed words that read as adjectives after "be", or are not verbs at all. */
export const NOT_PASSIVE_EN = new Set(
  words(`
    tired excited interested bored scared worried pleased surprised amazed ashamed annoyed
    confused convinced delighted determined disappointed embarrassed exhausted frightened
    satisfied shocked terrified thrilled used supposed aged beloved naked wicked rugged ragged
    sacred crooked jagged wretched red bed need seed speed feed bleed breed greed deed shed sled
    wed hundred kindred concerned prepared allowed relieved engaged married dressed
    blessed cursed alarmed puzzled unrelated uninterested unmoved unafraid
  `),
)

/** Forms of "être" that make a passive in French. */
export const BE_FR = new Set(
  words(`
    suis es est sommes êtes sont étais était étions étiez étaient fus fut fûmes fûtes furent
    serai seras sera serons serez seront serais serait serions seriez seraient sois soit soyons
    soyez soient fusse fût être été
  `),
)

/** French irregular past participles, masculine singular; the others are formed from these. */
export const PARTICIPLES_FR = new Set(
  words(`
    pris mis fait dit écrit vu connu ouvert couvert offert battu vaincu détruit construit produit
    conduit peint atteint craint éteint joint rejoint surpris compris permis promis soumis
    admis élu reçu aperçu perçu entendu rendu vendu perdu attendu défendu tendu mordu tordu
    suspendu interrompu rompu cousu résolu tenu retenu soutenu obtenu maintenu détenu nourri
    puni réuni choisi saisi envahi trahi fini accueilli cueilli servi suivi poursuivi abattu
    battu bu lu vécu cru dû su voulu pu exclu inclus conquis acquis requis séduit traduit
    réduit instruit enduit inscrit décrit prescrit proscrit transcrit souscrit
  `),
)

/** Participles of verbs that take "être" in the past tense: "elle est partie" is not passive. */
export const NOT_PASSIVE_FR = new Set(
  words(`
    allé venu parti arrivé né mort resté tombé entré sorti monté descendu retourné devenu revenu
    rentré parvenu intervenu survenu décédé apparu passé redevenu reparti ressorti
    fatigué désolé occupé pressé épuisé ravi
  `),
)

/** Reflexive pronouns: "elle s'est levée" is a reflexive verb, not a passive. */
export const REFLEXIVE_FR = new Set(words('se s me m te t nous vous'))

/** Spanish words in -mente that are not adverbs: nouns, adjectives and verbs in -mentar. */
export const NOT_ADVERBS_ES = new Set(
  words(`
    mente demente clemente simiente vehemente inclemente lamente comente aumente fomente
    alimente atormente experimente implemente complemente documente cimente sedimente
    fragmente segmente argumente incremente reglamente ornamente suplemente tormente
    cumplimente parlamente fermente desmiente miente siente consiente arrepiente
  `),
)

/** Words that come before a Spanish noun: "la mente", "su simiente". */
export const DETERMINERS_ES = new Set(
  words(`
    el la los las lo un una unos unas al del este esta estos estas ese esa esos esas aquel
    aquella mi mis tu tus su sus nuestro nuestra nuestros nuestras cada toda todo
  `),
)

/** Forms of "ser" that make a passive in Spanish ("fue construido"). */
export const BE_ES = new Set(
  words(`
    soy eres es somos sois son era eras éramos erais eran fui fuiste fue fuimos fuisteis fueron
    seré serás será seremos seréis serán sería serías seríamos seríais serían sea seas seamos
    seáis sean fuera fueras fuéramos fuerais fueran fuese fueses fuésemos fueseis fuesen ser
    sido siendo
  `),
)

/** Spanish irregular past participles, masculine singular. */
export const PARTICIPLES_ES = new Set(
  words(`
    hecho dicho escrito visto puesto roto abierto cubierto muerto vuelto resuelto descubierto
    devuelto impreso satisfecho deshecho frito provisto preso electo suelto absuelto envuelto
    compuesto propuesto supuesto dispuesto expuesto impuesto depuesto repuesto opuesto
    descrito inscrito prescrito suscrito revuelto disuelto contradicho rehecho
  `),
)

/** Words in -ado or -ido that read as adjectives or nouns after "ser", not as a passive. */
export const NOT_PASSIVE_ES = new Set(
  words(`
    sido nada cada todo nido ruido sentido partido vestido marido apellido olvido sonido pecado
    estado lado grado pasado mercado soldado abogado cuidado prado dado helado delegado ganado
    aburrido divertido atrevido parecido distraído despistado callado dorado colorado
    delicado privado sagrado pesado educado honrado reservado desgraciado complicado
    exagerado querido conocido sabido preferido favorito agradecido decidido equivocado
    preocupado cansado enfadado enojado ocupado casado separado divorciado jubilado avanzado
    adecuado apropiado moderado desesperado necesario agotado encantado emocionado asustado
    enamorado interesado aficionado acostumbrado obligado capacitado dotado arriesgado
    malvado descarado osado testarudo
  `),
)

/** Forms of "werden" that make a passive in German ("wurde gebaut", "wird gesucht"). */
export const WERDEN_DE = new Set(
  words('werde wirst wird werden werdet wurde wurdest wurden wurdet worden würde würdest würden'),
)

/** German strong past participles: the ones in -t are found by their spelling. */
export const PARTICIPLES_DE = new Set(
  words(`
    gegeben genommen gesehen geschrieben gefunden getragen gebrochen gestohlen gerufen gefangen
    gehalten geworfen getroffen geschlagen gezogen gelesen gefressen getrunken gegessen
    gesungen gebunden geboren gelassen geschlossen gestoßen gerissen geschnitten gezwungen
    gehoben geschoben geschossen gesprochen gestochen gewaschen gewonnen geladen gemieden
    getrieben geworben gegraben gebeten geheißen geholfen gestorben verloren verlassen vergessen
    verboten verraten verbunden vertrieben verstanden verschlungen verschwiegen verschlossen
    verschoben vergeben verliehen verschont zerrissen zerbrochen zerschlagen erschossen
    erschlagen ergriffen erhoben empfangen begraben betrogen beschrieben bestohlen beworfen
    befohlen begriffen entrissen entlassen entführt unterbrochen überfahren übersehen
    überwunden vollzogen
  `),
)

/** Words that look like participles after "werden" but say what someone becomes. */
export const NOT_PASSIVE_DE = new Set(
  words(`
    verrückt berühmt bekannt verliebt beliebt bereit gesund erwachsen begeistert berechtigt
    gerecht verwandt besorgt betrunken ernst erst beleidigt verlegen bewusst
    geduldig gemütlich gefährlich behutsam vertraut gewohnt bestimmt erneut gesamt
  `),
)

/** Words that come before a German noun; a capitalised word after one is a noun, not a name. */
export const DETERMINERS_DE = new Set(
  words(`
    der die das den dem des ein eine einen einem einer eines kein keine keinen keinem keiner
    keines mein meine meinen meinem meiner dein deine deinen deinem deiner sein seine seinen
    seinem seiner ihr ihre ihren ihrem ihrer unser unsere unseren unserem unserer euer eure
    dieser diese dieses diesen diesem jeder jede jedes jeden jedem jener jene jenes welcher
    welche welches im am zum zur vom beim ins ans
  `),
)

/** Abbreviations that end in a full stop without ending the sentence. */
export const ABBREVIATIONS: Record<ProseLang, string[]> = {
  en: words('mr mrs ms dr st jr sr prof gen col capt lt sgt rev vs etc e.g i.e no'),
  fr: words('m mme mlle mm dr pr st ste me mgr cf etc p ex'),
  de: words(
    'dr prof hr fr frl str nr bzw usw ca evtl ggf vgl bspw etc vs jh mio mrd tel inkl zzgl',
  ),
  es: words('sr sra srta dr dra dña lic ing prof ud uds etc pág núm vs avda ej aprox'),
  hi: words('डॉ प्रो कि मी पृ सं उदा रु'),
  ja: [],
}

/**
 * Strong language: swear words and slurs, marked for young readers only. Whole words; a `*`
 * at the end matches any ending ("fuck*" is also "fucking"), and a plural in -s (or -x) always
 * matches. Words with an innocent meaning too common in children's books ("chink of light",
 * "salopette") are left out or listed form by form.
 */
export const STRONG_LANGUAGE: Record<ProseLang, string[]> = {
  en: words(`
    fuck* motherfuck* shit* bullshit* horseshit dipshit crap crappy crapping
    damn damned damnit dammit damning goddam* hell
    ass asses asshole* arse arses arsehole* jackass* dumbass* badass* smartass*
    bitch* bastard* piss pissed pisses pissing dick dickhead* cunt* twat* wank* bollocks bugger*
    slut* whore* douchebag*
    nigger* nigga* faggot* fag retard retarded spaz tranny trannies kike* spic wetback* dyke
    gook* paki raghead* towelhead*
  `),
  fr: words(`
    putain* merde merdeux merdeuse merdique* emmerd* chier chie chient chiait chiaient chiant
    chiante chiotte* con conne connard* connasse* connerie* salaud salope salopard* saloperie*
    enculé* enculer encule foutre fout foutu* foutais foutait foutez bordel nique niquer niqué*
    pute bite couille* couillon* bâtard* enfoiré* pétasse* poufiasse* cul
    pédé pd tarlouze* gouine* négro* nègre* bougnoul* youpin* bicot* chinetoque* niakoué*
  `),
  de: words(`
    scheiß* scheiss* beschissen* verdammt* verflucht* arsch* fick* wichs* fotze* hure huren
    hurensohn hurensöhne schlampe* miststück* kacke kacken kackt kack* pisse pissen pisst
    titte titten bastard* drecksau* dreckskerl* drecksack*
    neger* nigger* kanake* kanacke* schwuchtel* zigeuner* polacke polacken spast spasti
    spasten mongo mongos tunte tunten kümmeltürke*
  `),
  es: words(`
    mierda* joder jode jodido* jodida* jodiendo puta putas puto putos putada putadas
    hijoputa* coño* cabrón cabrona cabrones cabronas carajo* gilipollas* pendejo* pendeja*
    chingar chinga chingada* chingado* chingón* verga vergas culo culos culero* culera*
    cojones cojón huevón* huevona* boludo* boluda* pelotudo* pelotuda* hostia hostias
    follar follando follado* cagar cagado cagada cagadas cagó cago cagué mamón mamona
    maricón* marica maricas bollera* tortillera* sudaca* negrata* mongólico* mongólica*
  `),
  hi: words(`
    चूतिय* चुतिय* गांडू गांड* मादरचोद* बहनचोद* भेनचोद* भैनचोद* चोद* भोसड़ी* भोसड़ा लौड़ा लौड़े
    लंड* रंडी* हरामी हरामज़ादा हरामज़ादे हरामज़ादी हरामखोर कमीना कमीने कमीनी कमीनों भड़वा भड़वे
    भड़वी छिनाल कटुआ कटुए
  `),
  // Strong words sit inside a run of characters; Japanese has no list.
  ja: [],
}

/**
 * Acronyms everyone knows, never asked to be spelled out. Others are spelled out at first use
 * in non-fiction: "gross domestic product (GDP)".
 */
export const KNOWN_ACRONYMS: Record<ProseLang, Set<string>> = {
  en: new Set(
    words(`
      AD AI AIDS AM ASAP ATM BBC BBQ BC CCTV CD CEO CIA CNN CV DC DIY DJ DNA DVD EU FAQ FBI GPS
      HIV HQ ID IQ IT LA LGBT LGBTQ MP NASA NATO NBA NFL NHS NYC OK PC PDF PE PIN PM PS RIP RSVP
      SMS SOS SUV TNT TV UFO UK UN UNESCO UNICEF URL US USA USB VIP WC WHO WWI WWII
    `),
  ),
  fr: new Set(
    words(`
      ADN BCBG BD CD CDI CDD CP CV DVD GPS HLM IA JO OK ONG ONU OTAN OVNI PDF PDG PME PS QI RATP
      RER RIB SAMU SDF SIDA SMIC SMS SNCF SOS TGV TV TVA UE URSS USA VIH VIP VTT WC
    `),
  ),
  de: new Set(
    words(`
      ADAC AG ARD BMW BRD BVG CD CDU CEO CSU DB DDR DFB DNA DVD EDV EKG EU EZB FAQ FBI FDP FKK GPS
      HIV ICE IQ IT KI KFZ LKW NATO NRW OK PC PDF PIN PKW PLZ PS SMS SOS SPD SUV TÜV TV UFO UKW
      UN UNESCO UNO USA USB VIP WC WG WLAN WM ZDF
    `),
  ),
  es: new Set(
    words(`
      ADN AVE CD CEO CIA DNI DVD EEUU FBI FMI GPS IA IVA OK OMS ONG ONU OTAN OVNI PC PDF PIB PIN
      PYME RAE SIDA SMS SOS SUV TV UCI UE UNAM UNESCO UNICEF URSS USA USB VIH VIP WC
    `),
  ),
  hi: new Set(
    words(`
      AI ATM CBI CCTV CD CEO DNA DVD FIR GPS GST HIV ID IIT IPL IQ ISRO NASA OK OTP PAN PC PDF
      PIN PM SIM SMS SOS TV UN UPI USA USB VIP WHO
    `),
  ),
  ja: new Set(
    words(`
      AI ANA ATM CD CEO DNA DVD EU GPS IT JAL JR NG NHK OK OL PC PDF PTA SF SNS SOS TV UFO USA
      USB VIP WHO
    `),
  ),
}

/** German numbers are written as one word ("einundzwanzig", "dreihundert"): the common ones. */
function germanNumbers(): string[] {
  const units = words('ein zwei drei vier fünf sechs sieben acht neun')
  const tens = words('zwanzig dreißig vierzig fünfzig sechzig siebzig achtzig neunzig')
  const out = words(`
    zwei drei vier fünf sechs sieben acht neun zehn elf zwölf dreizehn vierzehn fünfzehn
    sechzehn siebzehn achtzehn neunzehn hundert hunderte tausend tausende million millionen
    milliarde milliarden
  `)
  for (const t of tens) {
    out.push(t)
    for (const u of units) out.push(`${u}und${t}`)
  }
  for (const u of units) out.push(`${u}hundert`, `${u}tausend`)
  return out
}

/** Numbers spelled out in words: Easy Read writes them in digits. */
export const NUMBER_WORDS: Record<ProseLang, Set<string>> = {
  en: new Set(
    words(`
      two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen
      sixteen seventeen eighteen nineteen twenty thirty forty fifty sixty seventy eighty ninety
      hundred hundreds thousand thousands million millions billion billions
    `),
  ),
  fr: new Set(
    words(`
      deux trois quatre cinq six sept huit dix onze douze treize quatorze quinze seize vingt
      vingts trente quarante cinquante soixante cent cents mille million millions milliard
      milliards
    `),
  ),
  de: new Set(germanNumbers()),
  es: new Set(
    words(`
      dos tres cuatro cinco seis siete ocho nueve diez once doce trece catorce quince dieciséis
      diecisiete dieciocho diecinueve veinte veintiuno veintiuna veintiún veintidós veintitrés
      veinticuatro veinticinco veintiséis veintisiete veintiocho veintinueve treinta cuarenta
      cincuenta sesenta setenta ochenta noventa cien ciento cientos doscientos doscientas
      trescientos trescientas cuatrocientos cuatrocientas quinientos quinientas seiscientos
      seiscientas setecientos setecientas ochocientos ochocientas novecientos novecientas mil
      miles millón millones billón billones
    `),
  ),
  // "दो" is also "give": counted only as a part, like "one".
  hi: new Set(
    words(`
      तीन चार पाँच छह छः सात आठ नौ दस ग्यारह बारह तेरह चौदह पंद्रह सोलह सत्रह अठारह उन्नीस बीस
      इक्कीस बाईस तेईस चौबीस पच्चीस छब्बीस सत्ताईस अट्ठाईस उनतीस तीस इकतीस बत्तीस तैंतीस चौंतीस
      पैंतीस छत्तीस सैंतीस अड़तीस उनतालीस चालीस इकतालीस बयालीस तैंतालीस चौवालीस पैंतालीस
      छियालीस सैंतालीस अड़तालीस उनचास पचास इक्यावन बावन तिरपन चौवन पचपन छप्पन सत्तावन अट्ठावन
      उनसठ साठ इकसठ बासठ तिरसठ चौंसठ पैंसठ छियासठ सड़सठ अड़सठ उनहत्तर सत्तर इकहत्तर बहत्तर
      तिहत्तर चौहत्तर पचहत्तर छिहत्तर सतहत्तर अठहत्तर उन्यासी अस्सी इक्यासी बयासी तिरासी चौरासी
      पचासी छियासी सत्तासी अट्ठासी नवासी नब्बे इक्यानवे बानवे तिरानवे चौरानवे पचानवे छियानवे
      सत्तानवे अट्ठानवे निन्यानवे सौ हज़ार लाख करोड़ अरब
    `),
  ),
  // Kanji numerals live in everyday words ("一緒", "三日月"): not flagged.
  ja: new Set(),
}
/** Words that count only inside a number written in words ("twenty-one", "dix-neuf"). */
export const NUMBER_PARTS: Record<ProseLang, Set<string>> = {
  en: new Set(words('one and')),
  fr: new Set(words('un une et neuf')),
  de: new Set(words('und')),
  es: new Set(words('uno una un y')),
  hi: new Set(words('एक दो')),
  ja: new Set(),
}

/** Abbreviations Easy Read spells out, as patterns. */
export const EASY_READ_ABBREVIATIONS: Record<ProseLang, RegExp> = {
  en: /(?<![\p{L}.])(?:e\.\s?g\.|i\.\s?e\.|etc\.?|vs\.|approx\.|incl\.|esp\.|cf\.|misc\.)(?!\p{L})/giu,
  fr: /(?<![\p{L}.])(?:p\.\s?ex\.|par ex\.|c\.-à-d\.|c-à-d|c\.\s?à\s?d\.|etc\.?|env\.|cf\.|qqn|qqch|n°)(?!\p{L})/giu,
  de: /(?<![\p{L}.])(?:z\.\s?b\.|d\.\s?h\.|u\.\s?a\.|o\.\s?ä\.|u\.\s?ä\.|usw\.?|etc\.?|bzw\.|ca\.|evtl\.|ggf\.|vgl\.|bspw\.|inkl\.|zzgl\.|sog\.|nr\.)(?!\p{L})/giu,
  es: /(?<![\p{L}.])(?:p\.\s?ej\.|por ej\.|ej\.|etc\.?|aprox\.|pág\.|págs\.|núm\.|n\.º|vs\.|cf\.|vid\.|i\.\s?e\.)(?!\p{L})/giu,
  hi: /(?<![\p{L}\p{M}.])(?:डॉ\.|प्रो\.|कि\.\s?मी\.|ई\.\s?पू\.|पृ\.|सं\.|उदा\.|रु\.)(?![\p{L}\p{M}])/gu,
  // Japanese does not abbreviate with full stops: nothing to find.
  ja: /(?!)/gu,
}

/** Percentages, which Easy Read leaves out. */
export const PERCENTAGES: Record<ProseLang, RegExp> = {
  en: /\d+(?:[.,]\d+)?\s?%|(?<!\p{L})(?:per\s?cent|percent)(?!\p{L})/giu,
  fr: /\d+(?:[.,]\d+)?\s?%|(?<!\p{L})pour\s?cent(?!\p{L})/giu,
  de: /\d+(?:[.,]\d+)?\s?%|(?<!\p{L})(?:prozent|v\.\s?h\.)(?!\p{L})/giu,
  es: /\d+(?:[.,]\d+)?\s?%|(?<!\p{L})por\s?ciento(?!\p{L})/giu,
  // "प्रतिशत", "फ़ीसदी", "फ़ीसद", with or without the nukta, its letter written whole or not.
  hi: /\d+(?:[.,]\d+)?\s?%|(?<![\p{L}\p{M}])(?:प्रतिशत|(?:\u095E|\u092B\u093C?)ीसदी?)(?![\p{L}\p{M}])/gu,
  ja: /[\d０-９]+(?:[.,．][\d０-９]+)?\s?[%％]|パーセント/gu,
}
