---
template: book
name: 'Horror'
description: 'Grauen vor dem Monster: die Regeln der Bedrohung, Eskalation in jedem Akt und das Detail, das nicht stimmt.'
genre: horror
start: beats
subtemplates:
  scenes: [the-first-wrong-thing, the-warning, the-dread, the-monster-seen]
  entries: [place]
  notes: [threat-rules]
defaults:
  scene: null
  entry:
    place: place
steps:
  - id: rules
    title: 'Die Regeln'
    description: 'Was im Buch spukt, bei wem es spukt und was es kann und was nicht.'
    tip: 'Schreib die Regeln vor dem ersten Schreckmoment auf, und halte dich an sie. Angst entsteht aus den Regeln, die die Leser halb kennen, Grauen aus der einen, die sie noch nicht gelernt haben.'
  - id: wrong
    title: 'Das erste falsche Ding'
    description: 'Wo das Falsche beginnt, klein genug, um es wegzuerklären.'
    tip: 'Mach es so klein, dass ein vernünftiger Mensch es übersehen würde. Die Leser werden es nicht.'
  - id: dread
    title: 'Grauen'
    description: 'Wie die Angst wächst und wie lange das Monster unsichtbar bleibt.'
    tip: 'Jede Seite, auf der das Monster ungesehen bleibt, bauen die Leser es für dich, und zwar schlimmer. Zeig es spät, und zeig weniger, als sie erwarten.'
  - id: reveal
    title: 'Die Enthüllung'
    description: 'Was dahintersteckt, und der Hinweis, der als Erstes dorthin zeigt.'
    tip: 'Die Enthüllung sollte die Regeln erklären, nicht die Angst wegerklären. Lass eine Sache übrig, die niemand begründen kann.'
  - id: ending
    title: 'Ende und Länge'
    tip: 'Horrorleser verzeihen ein dunkles Ende, nie ein billiges. Was überlebt, sollte dafür bezahlt haben.'
ask:
  - id: premise
    step: rules
    type: text
    question: 'Die Geschichte in einem Satz'
    why: 'Er kommt in die Prämissen-Notiz des Buchs: der Satz, zu dem du zurückkehrst, wenn eine Szene vergisst, Angst zu machen.'
    placeholder: 'Eine Nachtschwester tritt eine Stelle in einem Haus an, in dem jede Uhr in derselben Minute stehen bleibt.'
    into: note.premise
  - id: lead
    step: rules
    type: name
    question: 'Wen es trifft'
    called: 'die Hauptfigur'
    placeholder: 'Ada'
    into: cast.lead
  - id: threat
    step: rules
    type: name
    question: 'Was bei ihnen spukt'
    called: 'die Bedrohung'
    placeholder: 'Der Untermieter'
    into: cast.threat
  - id: rules
    step: rules
    type: text
    question: 'Was es kann und was nicht'
    why: 'Das kommt in die Notiz „Die Regeln“. Leser verzeihen einem Monster alles, außer dass es seine eigenen Regeln bricht.'
    placeholder: 'Es kann nur dort hinein, wohin es eingeladen wurde, und es erinnert sich an jede Einladung.'
    into: note.threat-rules
  - id: wrong
    step: wrong
    question: 'Wo beginnt das Falsche?'
    why: 'Das legt die Karte für das erste falsche Ding fest und die Art von Horror, die das Buch erzählt.'
    choices:
      - id: place
        label: 'Am Ort'
        description: 'Ein Haus, eine Straße, ein Städtchen: Etwas darin hat sich bewegt.'
        beats:
          - {
              id: first-wrong-thing,
              name: 'Das erste falsche Ding',
              at: 5,
              lane: threat,
              template: the-first-wrong-thing,
              promise: true,
              text: 'Etwas am Ort stimmt nicht: verrückt, offen, da, wo es vorher nicht war.',
              expect: 'Unbehagen vor der Angst: etwas Kleines, gespürt und wegerklärt.',
              trap: 'Eine Tür, die zuknallt. Zu laut, zu früh.',
              pivot: 'Lass sie es richten und am nächsten Tag wieder falsch vorfinden.',
            }
      - id: someone
        label: 'In jemandem'
        description: 'Jemand, den sie lieben, sagt oder tut etwas, das er nie tun würde.'
        beats:
          - {
              id: first-wrong-thing,
              name: 'Das erste falsche Ding',
              at: 5,
              lane: threat,
              template: the-first-wrong-thing,
              promise: true,
              text: 'Jemand Nahestehendes tut etwas, das er nie tun würde, und erinnert sich nicht daran.',
              expect: 'Unbehagen vor der Angst: etwas Kleines, gespürt und wegerklärt.',
              trap: 'Jemand, der offensichtlich besessen ist. Halte es abstreitbar.',
              pivot: 'Mach es zu etwas Liebevollem, falsch ausgeführt.',
            }
      - id: world
        label: 'In der Welt'
        description: 'Die Tiere, das Wetter, die Nachrichten: alles auf einmal ein wenig daneben.'
        beats:
          - {
              id: first-wrong-thing,
              name: 'Das erste falsche Ding',
              at: 5,
              lane: threat,
              template: the-first-wrong-thing,
              promise: true,
              text: 'Alles ist auf einmal ein wenig daneben: die Vögel, die Flut, die Leute nebenan.',
              expect: 'Unbehagen vor der Angst: etwas Kleines, gespürt und wegerklärt.',
              trap: 'Sagen, dass die Welt sich verändert hat. Zeig das eine, das sonst niemand erwähnt.',
              pivot: 'Lass ein Kind oder ein Tier es als Erstes bemerken.',
            }
      - id: mind
        label: 'In ihnen selbst'
        description: 'Verlorene Zeit, eine Erinnerung, die nicht passt: Sie können sich selbst nicht trauen.'
        beats:
          - {
              id: first-wrong-thing,
              name: 'Das erste falsche Ding',
              at: 5,
              lane: threat,
              template: the-first-wrong-thing,
              promise: true,
              text: 'Eine Lücke im eigenen Tag: verlorene Zeit oder eine Erinnerung, die nicht passt.',
              expect: 'Unbehagen vor der Angst: etwas Kleines, gespürt und wegerklärt.',
              trap: 'Uns sagen, dass man ihnen nicht trauen kann. Zeig die Lücke und lass die Leser mit ihnen zweifeln.',
              pivot: 'Lass jemand anderen sich anders daran erinnern.',
            }
  - id: dread
    step: dread
    question: 'Wie wächst das Grauen?'
    why: 'Das legt fest, wie hoch die Grauen-Linie auf der Kurve unten steigt und wann das Monster zu sehen ist. Schieb es nach hinten: Je länger es unsichtbar bleibt, desto schlimmer ist es.'
    default: creeping
    choices:
      - id: quiet
        label: 'Leise'
        description: 'Unbehagen und Zweifel, die Bedrohung ist vielleicht nie ganz zu sehen.'
        moves: { monster-seen: 86 }
      - id: creeping
        label: 'Schleichend'
        description: 'Ein langsamer Aufbau, dann schlägt der Horror zu und hört nicht mehr auf.'
      - id: relentless
        label: 'Unerbittlich'
        description: 'Angst von den ersten Kapiteln an, und Leichen auf der Seite.'
        moves: { monster-seen: 60 }
        beats:
          - {
              id: first-death,
              name: 'Der erste Tod',
              at: 33,
              lane: threat,
              text: 'Jemand stirbt, und die Bedrohung ist echt.',
              expect: 'Der frühe Beweis, dass niemand sicher ist.',
              trap: 'Der Tod von jemandem, den die Leser nie kennengelernt haben. Nimm jemanden, den sie gerade zu mögen begannen.',
              pivot: 'Lass es bei Tageslicht geschehen.',
            }
  - id: reveal
    step: reveal
    question: 'Was steckt dahinter?'
    why: 'Das fügt zwei Karten in die Spur dessen ein, was vorher geschah: ein früh gelegtes Indiz und die Enthüllung, die es auflöst.'
    choices:
      - id: past
        label: 'Etwas, das vor langer Zeit geschah'
        description: 'Ein Verbrechen, ein Begräbnis, ein gebrochenes Versprechen, an diesem Ort.'
        beats:
          - {
              id: trace,
              name: 'Eine Spur des Geschehenen',
              at: 35,
              lane: past,
              text: 'Ein Foto, ein Grab, ein ausgekratzter Name: Die Vergangenheit scheint durch, und niemand fragt nach.',
              trap: 'Ein Hinweis, der sich selbst erklärt. Lass ihn noch nichts bedeuten.',
            }
          - {
              id: the-reveal,
              beat: 'Zweiter Wendepunkt',
              name: 'Was hier geschah',
              at: 75,
              lane: past,
              promise: true,
              text: 'Das alte Verbrechen kommt ans Licht, und die Regeln ergeben endlich Sinn.',
              expect: 'Die Wahrheit, die die Regeln erklärt und alles schlimmer macht.',
              trap: 'Die Angst wegerklären. Beantworte das Warum und lass das Was offen.',
              pivot: 'Lass sie es in ihrer eigenen Handschrift finden oder in ihrer eigenen Familie.',
            }
      - id: them
        label: 'Etwas, das sie getan haben'
        description: 'Die Hauptfigur hat es mitgebracht und verbirgt es seither.'
        beats:
          - {
              id: trace,
              name: 'Worüber sie nicht sprechen',
              at: 35,
              lane: past,
              text: 'Die Hauptfigur wechselt das Thema, und die Leser merken es.',
              trap: 'Es mit einem Trick vor den Lesern verbergen. Verbirg es so, wie die Hauptfigur es tut.',
            }
          - {
              id: the-reveal,
              beat: 'Zweiter Wendepunkt',
              name: 'Was sie getan haben',
              at: 75,
              lane: past,
              promise: true,
              text: 'Das Geheimnis der Hauptfigur kommt ans Licht: Sie hat es hierhergebracht.',
              expect: 'Die Wahrheit, die die Regeln erklärt und alles schlimmer macht.',
              trap: 'Ein Geheimnis, das die Hauptfigur zu jemand anderem macht. Es sollte der Mensch sein, den wir kannten, ganz gesehen.',
              pivot: 'Lass die Bedrohung diejenige sein, die es erzählt.',
            }
      - id: chosen
        label: 'Sie wurden auserwählt'
        description: 'Es wollte sie von Anfang an, aus einem Grund, den sie hassen werden.'
        beats:
          - {
              id: trace,
              name: 'Warum sie',
              at: 35,
              lane: past,
              text: 'Ein Zeichen, dass es gerade sie wollte, gedeutet als Zufall.',
              trap: 'Eine Prophezeiung. Halte es klein und menschlich: ein Name, ein Datum, eine Ähnlichkeit.',
            }
          - {
              id: the-reveal,
              beat: 'Zweiter Wendepunkt',
              name: 'Warum es sie wollte',
              at: 75,
              lane: past,
              promise: true,
              text: 'Sie erfahren, was es von Anfang an wollte, und hassen den Grund.',
              expect: 'Die Wahrheit, die die Regeln erklärt und alles schlimmer macht.',
              trap: 'Ein Grund, der sie besonders macht. Lass ihn sie schuldig machen oder einfach nur unglücklich.',
              pivot: 'Lass den Grund etwas sein, das sie lieben.',
            }
      - id: none
        label: 'Nichts erklärt es'
        description: 'Kein Grund und kein Heilmittel: der Horror dessen, was keinen Sinn ergibt.'
        beats:
          - {
              id: trace,
              name: 'Eine Theorie',
              at: 35,
              lane: past,
              text: 'Jemand bietet eine Erklärung an, und sie passt fast.',
              trap: 'Eine Theorie, die die Leser sofort verwerfen. Es sollte die sein, die sie sich gewünscht haben.',
            }
          - {
              id: the-reveal,
              beat: 'Zweiter Wendepunkt',
              name: 'Keine Antwort',
              at: 75,
              lane: past,
              text: 'Die Erklärung versagt: Man kann es nicht verstehen, nur überleben.',
              expect: 'Der Boden wird weggezogen: Das eine, woran sie sich halten konnten, war falsch.',
              trap: 'Ein Achselzucken. Das Fehlen einer Antwort muss sie etwas kosten.',
              pivot: 'Lass die Theorie einmal funktionieren und dann nie wieder.',
            }
  - id: ending
    step: ending
    question: 'Wie endet es?'
    why: 'Das legt die letzte Karte fest und ob das Buch auf seiner letzten Seite noch ein falsches Ding zurücklässt.'
    default: sting
    choices:
      - id: survive
        label: 'Sie kommen heraus'
        description: 'Es ist vorbei, und sie sind nicht mehr, wer sie waren.'
        beats:
          - {
              id: daylight,
              beat: 'Auflösung',
              name: 'Tageslicht',
              at: 97,
              lane: lead,
              text: 'Was von ihnen und von dem Ort übrig ist, wenn es vorbei ist.',
              expect: 'Erleichterung, und der Preis wird gezählt.',
              trap: 'Ein Zurücksetzen. Sie können nicht mehr sein, wer sie auf der ersten Seite waren.',
            }
      - id: sting
        label: 'Es ist nicht vorbei'
        description: 'Sie kommen heraus, und die letzte Seite sagt etwas anderes.'
        beats:
          - {
              id: daylight,
              beat: 'Auflösung',
              name: 'Tageslicht',
              at: 97,
              lane: lead,
              text: 'Was von ihnen und von dem Ort übrig ist, wenn es vorbei zu sein scheint.',
              expect: 'Erleichterung, und der Preis wird gezählt.',
              trap: 'Ein Zurücksetzen. Sie können nicht mehr sein, wer sie auf der ersten Seite waren.',
            }
          - {
              id: last-wrong-thing,
              name: 'Noch ein falsches Ding',
              at: 99,
              lane: threat,
              promise: true,
              text: 'Ein letztes kleines falsches Ding: Es ist nicht vorbei.',
              expect: 'Der Stachel, auf den Leser warten, ein Echo des ersten falschen Dings.',
              trap: 'Ein Stachel, der das Ende für einen billigen Schock aufhebt. Er sollte etwas bedeuten.',
            }
      - id: lost
        label: 'Es gewinnt'
        description: 'Niemand kommt heraus, oder niemand kommt heil heraus.'
        beats:
          - {
              id: daylight,
              beat: 'Auflösung',
              name: 'Was es zurücklässt',
              at: 97,
              lane: threat,
              text: 'Es hat, was es wollte, und die Leser sehen den Preis.',
              expect: 'Ein Ende, so dunkel, wie das Buch versprochen hat, und nicht dunkler.',
              trap: 'Verzweiflung ohne Sinn. Lass den Verlust zeigen, worum es die ganze Zeit ging.',
            }
---
