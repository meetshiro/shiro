---
template: book
name: 'Thriller'
description: 'Eine tickende Uhr, ein Gegenspieler mit eigenem Plan und ein Einsatz, der mit jedem Akt steigt.'
genre: thriller
start: beats
subtemplates:
  chapters: [countdown-chapter]
  scenes: [the-attack, the-clock, the-chase, the-twist, the-showdown]
  notes: [the-stakes]
defaults:
  scene: null
steps:
  - id: threat
    title: 'Die Bedrohung'
    description: 'Das Buch in einem Satz, und wer hinter dem steckt, was kommt.'
    tip: 'Beginne mit dem, was der Schurke will, und was passiert, wenn er es bekommt. Der Held kommt danach: der eine Mensch, der nicht wegsehen kann.'
  - id: clock
    title: 'Die tickende Uhr'
    description: 'Wie lange es noch dauert, bis es geschieht, und was verloren ist, wenn es geschieht.'
    tip: 'Die Leser sollten immer wissen, wie viel Zeit noch bleibt. Sag es auf der Seite, und nimm dann etwas davon weg.'
  - id: hero
    title: 'Der Held'
    description: 'Wer sich in den Weg stellt, und wer an seiner Seite steht.'
    tip: 'Gib dem Helden die eine Fähigkeit, die diese Bedrohung verlangt, und die eine Angst, die sie finden wird.'
  - id: twist
    title: 'Die Wendung'
    description: 'Was die Leser falsch verstehen, und wo das Buch es fair zeigt.'
    tip: 'Eine Wendung ist nur so gut wie ihr Hinweis. Leg ihn offen hin, in einer Szene, die mit etwas anderem beschäftigt ist.'
  - id: shape
    title: 'Erzählperspektiven und Länge'
    tip: 'Kurze Kapitel halten die Uhr laut. Beende jedes mit weniger Zeit oder weniger Hoffnung, als es begann.'
ask:
  - id: premise
    step: threat
    type: text
    question: 'Die Geschichte in einem Satz'
    why: 'Er kommt in die Prämissen-Notiz des Buchs: der Satz, zu dem du zurückkehrst, wenn ein Kapitel sein Tempo verliert.'
    placeholder: 'Eine Geiselunterhändlerin hat bis zum Morgengrauen Zeit, die Bombe zu finden, die ihr eigener Bruder gebaut hat.'
    into: note.premise
  - id: villain
    step: threat
    type: name
    question: 'Der Schurke'
    called: 'der Gegenspieler'
    placeholder: 'Der Schreiber'
    into: cast.antagonist
  - id: villain-wants
    step: threat
    type: text
    question: 'Was der Schurke will'
    why: 'Ein Schurke, der mit etwas recht hat, ist doppelt so beängstigend. Das kommt auf seine Seite im Notizbuch.'
    placeholder: 'Die Stadt für das Feuer bezahlen lassen, das sie vertuscht hat.'
    into: cast.antagonist.wants
  - id: clock
    step: clock
    question: 'Wie lange läuft die Uhr?'
    why: 'Das fügt die vier Karten der Uhr in eine eigene Spur ein, und jede sagt, wie viel Zeit noch bleibt. Verschieb sie unten entlang des Buchs.'
    default: days
    choices:
      - id: hours
        label: 'Stunden'
        description: 'Eine Nacht, ein Tag: das ganze Buch in einem Atemzug.'
        example: 'Bei Tagesanbruch beginnen die Geiseln auf der Fähre zu sterben.'
        beats:
          - {
              id: clock-start,
              name: 'Die Uhr läuft',
              at: 14,
              lane: clock,
              template: the-clock,
              text: 'Die Frist wird gesetzt, laut ausgesprochen: was passiert, und wann, wenn niemand es aufhält.',
              expect: 'Eine Zeit, die die Leser mitzählen können.',
              trap: 'Eine vage Frist. „Bald“ ist keine Uhr.',
              pivot: 'Lass den Schurken sie setzen, dem Helden ins Gesicht.',
            }
          - {
              id: clock-half,
              name: 'Noch sechs Stunden',
              at: 40,
              lane: clock,
              template: the-clock,
              text: 'Die Hälfte der Zeit ist um, und der Held ist weiter entfernt als am Anfang.',
              expect: 'Der Countdown, noch einmal ausgesprochen, und was die verlorenen Stunden gekostet haben.',
              trap: 'Die Uhr kapitelweise vergessen. Die Leser sollten jede Stunde spüren.',
              pivot: 'Lass eine Uhr im Raum es sagen, nicht eine Figur.',
            }
          - {
              id: clock-late,
              name: 'Noch eine Stunde',
              at: 64,
              lane: clock,
              template: the-clock,
              text: 'Die Frist rückt vor: Die Zeit, mit der sie gerechnet haben, ist weg.',
              expect: 'Die Uhr springt, und jeder Plan muss sich ändern.',
              trap: 'Ein Sprung aus dem Nichts. Lass den Schurken oder einen eigenen Fehler des Helden ihn auslösen.',
              pivot: 'Mach den letzten Sieg des Helden zu dem, was sie vorgerückt hat.',
            }
          - {
              id: clock-last,
              name: 'Noch Minuten',
              at: 88,
              lane: clock,
              template: the-clock,
              promise: true,
              text: 'Die letzten Minuten, fast in Echtzeit.',
              expect: 'Der Countdown auf die Sekunde, und der Held kommt an, ohne einen Augenblick übrig.',
              trap: 'Die Uhr schlagen und noch Zeit übrig haben.',
              pivot: 'Schneide zwischen der Uhr und dem Helden hin und her, bis beide sich treffen.',
            }
      - id: days
        label: 'Tage'
        description: 'Ein paar Tage und Nächte, jede kürzer als die davor.'
        example: 'Zweiundsiebzig Stunden, bis das Virus beim Gipfeltreffen freigesetzt wird.'
        beats:
          - {
              id: clock-start,
              name: 'Die Uhr läuft',
              at: 14,
              lane: clock,
              template: the-clock,
              text: 'Die Frist wird gesetzt, laut ausgesprochen: was passiert, und wann, wenn niemand es aufhält.',
              expect: 'Eine Zeit, die die Leser mitzählen können.',
              trap: 'Eine vage Frist. „Bald“ ist keine Uhr.',
              pivot: 'Lass den Schurken sie setzen, dem Helden ins Gesicht.',
            }
          - {
              id: clock-half,
              name: 'Noch zwei Tage',
              at: 40,
              lane: clock,
              template: the-clock,
              text: 'Die Hälfte der Zeit ist um, und der Held ist weiter entfernt als am Anfang.',
              expect: 'Der Countdown, noch einmal ausgesprochen, und was der verlorene Tag gekostet hat.',
              trap: 'Die Uhr kapitelweise vergessen. Beginne ein Kapitel mit der Uhrzeit.',
              pivot: 'Lass auf der Seite eine Nacht vergehen, in der der Held nicht schläft.',
            }
          - {
              id: clock-late,
              name: 'Der letzte Tag',
              at: 64,
              lane: clock,
              template: the-clock,
              text: 'Die Frist rückt vor: Die Zeit, mit der sie gerechnet haben, ist weg.',
              expect: 'Die Uhr springt, und jeder Plan muss sich ändern.',
              trap: 'Ein Sprung aus dem Nichts. Lass den Schurken oder einen eigenen Fehler des Helden ihn auslösen.',
              pivot: 'Mach den letzten Sieg des Helden zu dem, was sie vorgerückt hat.',
            }
          - {
              id: clock-last,
              name: 'Die letzte Stunde',
              at: 88,
              lane: clock,
              template: the-clock,
              promise: true,
              text: 'Die letzte Stunde, fast in Echtzeit.',
              expect: 'Der Countdown auf die Minute, und der Held kommt an, ohne einen Augenblick übrig.',
              trap: 'Die Uhr schlagen und noch Zeit übrig haben.',
              pivot: 'Schneide zwischen der Uhr und dem Helden hin und her, bis beide sich treffen.',
            }
      - id: weeks
        label: 'Wochen'
        description: 'Eine langsamere Lunte: der Prozess, die Wahl, der Starttermin.'
        example: 'In drei Wochen beginnt der Prozess, und die einzige Zeugin ist verschwunden.'
        beats:
          - {
              id: clock-start,
              name: 'Die Uhr läuft',
              at: 14,
              lane: clock,
              template: the-clock,
              text: 'Die Frist wird gesetzt, laut ausgesprochen: was passiert, und wann, wenn niemand es aufhält.',
              expect: 'Ein Datum, auf das die Leser hinzählen können.',
              trap: 'Ein Datum, so weit weg, dass es niemand spürt. Lass die erste Woche etwas kosten.',
              pivot: 'Lass den Schurken es setzen, dem Helden ins Gesicht.',
            }
          - {
              id: clock-half,
              name: 'Noch zwei Wochen',
              at: 40,
              lane: clock,
              template: the-clock,
              text: 'Die Zeit verrinnt, und der Held ist weiter entfernt als am Anfang.',
              expect: 'Das Datum, noch einmal ausgesprochen, und was die verlorene Woche gekostet hat.',
              trap: 'Tage, die abseits der Seite vergehen, ohne dass etwas verloren geht.',
              pivot: 'Häng das Datum dorthin, wo der Held es jeden Morgen sieht.',
            }
          - {
              id: clock-late,
              name: 'Die letzten Tage',
              at: 64,
              lane: clock,
              template: the-clock,
              text: 'Die Frist rückt vor: Die Zeit, mit der sie gerechnet haben, ist weg.',
              expect: 'Die Uhr springt, und aus Wochen werden Tage.',
              trap: 'Ein Sprung aus dem Nichts. Lass den Schurken oder einen eigenen Fehler des Helden ihn auslösen.',
              pivot: 'Mach den letzten Sieg des Helden zu dem, was sie vorgerückt hat.',
            }
          - {
              id: clock-last,
              name: 'Der letzte Tag',
              at: 88,
              lane: clock,
              template: the-clock,
              promise: true,
              text: 'Der letzte Tag, Stunde um Stunde.',
              expect: 'Die langsame Lunte brennt bis auf die Stunde herunter, und der Held kommt an, ohne einen Augenblick übrig.',
              trap: 'Die Uhr schlagen und noch Zeit übrig haben.',
              pivot: 'Zähl den letzten Tag in Stunden, dann in Minuten.',
            }
  - id: deadline
    step: clock
    type: text
    after: clock
    question: 'Die Frist in einem Satz'
    placeholder: 'Zweiundsiebzig Stunden, bis das Virus beim Gipfeltreffen freigesetzt wird.'
    into: note.ticking-clock
  - id: stakes
    step: clock
    question: 'Was steht auf dem Spiel?'
    why: 'Das legt fest, wie hoch die Einsatz-Linie auf der Kurve unten steigt, eine Stufe bei jeder Karte der Uhr.'
    default: many
    choices:
      - id: someone
        label: 'Jemand, den er liebt'
        description: 'Ein Leben, und der Held ist es, der es verlieren kann.'
        example: 'Ihr Sohn, wenn das Lösegeld nicht bis Sonntag bezahlt ist.'
      - id: many
        label: 'Viele Leben'
        description: 'Ein Gebäude, eine Stadt, ein Flugzeug voller Fremder.'
        example: 'Alle in der U-Bahn während des morgendlichen Berufsverkehrs.'
        beats:
          - {
              id: make-it-personal,
              name: 'Mach es persönlich',
              at: 45,
              lane: hero,
              text: 'Die Bedrohung erreicht jemanden, den der Held liebt: Fremde sind zu viele, um etwas zu fühlen.',
              trap: 'Ein Held, der eine Stadt rettet, die er kein einziges Mal ansieht.',
            }
      - id: everyone
        label: 'Alle'
        description: 'Ein Land, die Welt, die Ordnung der Dinge.'
        example: 'Die Wahl, und mit ihr das Land.'
        beats:
          - {
              id: make-it-personal,
              name: 'Mach es persönlich',
              at: 45,
              lane: hero,
              text: 'Die Bedrohung erreicht jemanden, den der Held liebt: Die Welt ist zu groß, um etwas zu fühlen.',
              trap: 'Ein Einsatz, so groß, dass er abstrakt wird. Zeig ein Gesicht.',
            }
  - id: stakes-line
    step: clock
    type: text
    after: stakes
    question: 'In einem Satz'
    placeholder: 'Alle in der U-Bahn während des morgendlichen Berufsverkehrs.'
    into: note.the-stakes
  - id: hero
    step: hero
    type: name
    question: 'Der Held'
    called: 'die Hauptfigur'
    placeholder: 'Ruth'
    into: cast.lead
  - id: hero-fears
    step: hero
    type: text
    question: 'Wovor der Held sich am meisten fürchtet'
    why: 'Der Schurke wird es finden. Das kommt auf die Seite des Helden im Notizbuch.'
    placeholder: 'Zu spät zu kommen, schon wieder.'
    into: cast.lead.fears
  - id: ally
    step: hero
    type: name
    question: 'Wer ihm hilft'
    called: 'der Verbündete'
    placeholder: 'Sam'
    into: cast.ally
  - id: twist
    step: twist
    question: 'Was ist die Wendung?'
    why: 'Jede fügt zwei Karten ein: den Hinweis, früh und offen gelegt, und die Wendung, die ihn auflöst.'
    choices:
      - id: open
        label: 'Lass sie mich finden'
        description: 'Ein Hinweis und eine Wendung, die du füllst, sobald das Buch dir sagt, was sie sind.'
        beats:
          - {
              id: plant,
              name: 'Der Hinweis vor aller Augen',
              at: 30,
              lane: hero,
              text: 'Etwas, das die Leser sehen und nicht gewichten, in einer Szene, die mit etwas anderem beschäftigt ist.',
              expect: 'Fair Play: Beim zweiten Lesen war es immer da.',
              trap: 'Ein Hinweis, so laut, dass die Wendung erraten wird, oder so versteckt, dass es sich wie Betrug anfühlt.',
            }
          - {
              id: twist,
              name: 'Die Wendung',
              at: 70,
              lane: villain,
              template: the-twist,
              promise: true,
              text: 'Was der Held, und die Leser, die ganze Zeit falsch verstanden haben.',
              expect: 'Eine Wende, die die Vergangenheit verändert, nicht nur die Zukunft.',
              trap: 'Eine Wendung, die sich das Buch nie verdient hat.',
              pivot: 'Enthülle sie über den Hinweis, nicht über ein Geständnis.',
            }
      - id: ally
        label: 'Der Verbündete ist der Feind'
        description: 'Wer hilft, arbeitet für die andere Seite.'
        beats:
          - {
              id: plant,
              name: 'Ein falscher Ton bei {{cast.ally}}',
              at: 30,
              lane: hero,
              text: 'Etwas, das {{cast.ally}} sagt oder weiß und das nicht passt, gezeigt und übergangen.',
              expect: 'Fair Play: Beim zweiten Lesen war es immer da.',
              trap: 'Ein Verbündeter, der zu hilfsbereit ist, zu früh. Das kennen die Leser schon.',
            }
          - {
              id: twist,
              name: '{{cast.ally}} war auf ihrer Seite',
              at: 70,
              lane: villain,
              template: the-twist,
              promise: true,
              text: 'Der Mensch, dem der Held vertraut hat, hat die Gegenseite versorgt.',
              expect: 'Jede Szene mit {{cast.ally}} liest sich jetzt anders.',
              trap: 'Ein Verräter ohne Grund. Gib ihm einen, dem die Leser halb zustimmen.',
              pivot: 'Lass den Helden es herausfinden, indem er ihm ein letztes Mal vertraut.',
            }
      - id: trap
        label: 'Der Sieg war der Plan'
        description: 'Der Sieg des Helden war von Anfang an, was der Schurke wollte.'
        beats:
          - {
              id: plant,
              name: 'Zu einfach',
              at: 45,
              lane: hero,
              text: 'Ein Schritt, der besser läuft, als er sollte, und ein Held, zu erleichtert, um nach dem Warum zu fragen.',
              expect: 'Fair Play: Beim zweiten Lesen war es immer da.',
              trap: 'Darauf zeigen. Lass die Erleichterung es verbergen.',
            }
          - {
              id: twist,
              name: 'Es war eine Falle',
              at: 70,
              lane: villain,
              template: the-twist,
              promise: true,
              text: 'Der Sieg war der Plan des Schurken: Der Held hat ihm die Arbeit abgenommen.',
              expect: 'Der Mittelpunkt, von innen nach außen gekehrt.',
              trap: 'Ein Schurke, der alles vorhergesehen hat. Lass ihm eine Sache, die er nicht gesehen hat.',
              pivot: 'Lass den Schurken sich beim Helden bedanken.',
            }
      - id: wrong
        label: 'Die falsche Bedrohung'
        description: 'Der Held hat die ganze Zeit das Falsche aufzuhalten versucht.'
        beats:
          - {
              id: plant,
              name: 'Das Detail, das nicht passt',
              at: 30,
              lane: hero,
              text: 'Eine Tatsache, die zu keiner Theorie passt, beiseitegelegt für später.',
              expect: 'Fair Play: Beim zweiten Lesen war es immer da.',
              trap: 'Ein Detail, das niemand hätte deuten können. Es muss irgendwohin zeigen.',
            }
          - {
              id: twist,
              name: 'Das wahre Ziel',
              at: 70,
              lane: villain,
              template: the-twist,
              promise: true,
              text: 'Die Bedrohung war nie dort, wo sie gesucht haben, und die Uhr lief für etwas anderes.',
              expect: 'Alles, was der Held getan hat, war ein Schritt in die falsche Richtung, und es zählte trotzdem.',
              trap: 'Das ganze Buch wegwerfen. Lass die falsche Jagd ihn etwas gelehrt haben.',
              pivot: 'Lass das beiseitegelegte Detail der Schlüssel sein.',
            }
      - id: inside
        label: 'Der Held ist Teil davon'
        description: 'Die Bedrohung geht auf etwas zurück, das der Held getan hat oder war.'
        beats:
          - {
              id: plant,
              name: 'Ein alter Name',
              at: 30,
              lane: hero,
              text: 'Etwas aus der Vergangenheit des Helden taucht auf und wird abgetan.',
              expect: 'Fair Play: Beim zweiten Lesen war es immer da.',
              trap: 'Eine Vergangenheit, von der die Leser nie gehört haben. Zeig sie, bevor sie wichtig wird.',
            }
          - {
              id: twist,
              name: 'Es ging immer um {{cast.lead}}',
              at: 70,
              lane: villain,
              template: the-twist,
              promise: true,
              text: 'Die Bedrohung geht auf den Helden zurück: ein alter Fall, ein alter Fehler, ein früheres Ich.',
              expect: 'Der Plan des Schurken zielte von der ersten Seite an auf den Helden.',
              trap: 'Es zur Sache des Helden machen und den Einsatz vergessen.',
              pivot: 'Lass den Schurken dem Helden sagen, was er getan hat, und recht haben.',
            }
  - id: pov
    step: shape
    question: 'Erzählperspektiven'
    why: 'Mit der Perspektive des Schurken wissen die Leser, was der Held nicht weiß, und fürchten es.'
    choices:
      - id: one
        label: 'Eine'
      - id: two
        label: 'Held und Gegenspieler'
        pov: [cast.lead, cast.antagonist]
        beats:
          - {
              id: villain-inside,
              name: 'Mit den Augen von {{cast.antagonist}}',
              at: 30,
              lane: villain,
              pov: cast.antagonist,
              text: 'Der Plan von innen: was er will, und warum es für ihn Sinn ergibt.',
              trap: 'Ein Schurke, der den Plan erklärt. Zeig eine genaue Tat, und was sie ihn kostet.',
            }
          - {
              id: villain-learns,
              name: '{{cast.antagonist}} erfährt von {{cast.lead}}',
              at: 42,
              lane: villain,
              pov: cast.antagonist,
              text: 'Die Gegenseite findet heraus, wer im Weg steht, und ändert den Plan.',
              trap: 'Ein Schurke, der nur reagiert. Lass ihn den besseren Zug machen.',
            }
          - {
              id: villain-ahead,
              name: '{{cast.antagonist}} auf der Siegerstraße',
              at: 76,
              lane: villain,
              pov: cast.antagonist,
              text: 'Der Schurke ganz oben, sicher, wie es endet, und die eine Sache, die er nicht gesehen hat.',
              trap: 'Triumphgehabe. Lass ihn ruhig sein, und freundlich zu jemandem.',
            }
      - id: several
        label: 'Mehrere'
---
