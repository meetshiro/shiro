---
template: book
name: 'Fantasy'
description: 'Die Heldenreise, Magie mit Regeln und Preis, Fraktionen und Orte, die eine Karte verdienen.'
genre: fantasy
start: beats
subtemplates:
  chapters: [part-opener]
  scenes: [the-call, the-threshold, the-price-of-magic, the-battle, the-return]
  entries: [magic, faction]
  notes: [quest]
defaults:
  scene: null
  entry:
    faction: faction
    magic: magic
steps:
  - id: world
    title: 'Die Welt und ihre Magie'
    description: 'Was Magie hier kann, und was sie kostet. Der Rest des Buchs stützt sich darauf.'
    tip: 'Grenzen machen Magie interessant, nicht Kräfte. Leg fest, was sie niemals kann und was jeder Einsatz kostet, bevor der Held sie zum ersten Mal benutzt: Leser verzeihen viel, aber keine Regel, die gebrochen wird, um die Handlung zu retten.'
  - id: hero
    title: 'Der Held'
    description: 'Wer das Zuhause verlässt, und was ihm fehlt, das die Reise ihn finden lässt.'
    tip: 'Gib dem Helden einen Wunsch, den er laut aussprechen kann, und ein Bedürfnis, das er nicht sieht. Die Quest beantwortet das Erste, der innere Bogen das Zweite, meist auf Kosten des Ersten.'
  - id: quest
    title: 'Die Quest'
    description: 'Was gefunden, erreicht oder aufgehalten werden muss, und wer im Weg steht.'
    tip: 'Mach das Ziel so konkret, dass es auf eine Karte passt, und den Einsatz so nah, dass er wehtut. Die Welt in Gefahr ist die Kulisse, das Zuhause des Helden in Gefahr ist die Geschichte.'
  - id: mentor
    title: 'Der Mentor'
    description: 'Wer dem Helden gibt, was er für den Aufbruch braucht, und was aus ihm wird.'
    tip: 'Ein Mentor, der bis zum Ende bleibt, erledigt die Arbeit des Helden. Die meisten Reisen nehmen den Mentor vor der entscheidenden Prüfung fort, damit der Held ihr nur mit dem begegnet, was er gelernt hat.'
  - id: shape
    title: 'Erzählperspektiven und Länge'
    tip: 'Das Buch hat Teile, einen für jeden Akt der Reise: das Zuhause, die Welt der Quest, der Rückweg. Ein Kapitel im Lager des Feindes zeigt den Lesern eine Gefahr, die der Held noch nicht sehen kann.'
ask:
  - id: rule
    step: world
    type: text
    question: 'Was Magie kann, und wer sie nutzen kann'
    why: 'Das kommt in den Eintrag „Magie“, neben ihre Grenzen und ihren Preis: die Regel, an die sich das ganze Buch hält.'
    placeholder: 'Sänger können Feuer aus allem rufen, was jemals gebrannt hat.'
    into: cast.magic.rule
  - id: price
    step: world
    type: text
    question: 'Was sie kostet'
    placeholder: 'Jedes Lied nimmt eine Erinnerung, und der Sänger weiß nie, welche.'
    into: cast.magic.costs
  - id: cost
    step: world
    question: 'Wie hoch ist der Preis?'
    why: 'Das legt fest, wie hoch die Preis-Linie auf der Kurve unten steigt: was die Magie bei jeder Wende des Buchs gekostet hat.'
    default: dear
    choices:
      - {
          id: small,
          label: 'Ein wenig, jedes Mal',
          description: 'Müdigkeit, ein Pfand, ein langsamer Tribut. Ihre Grenzen zählen mehr als ihr Preis.',
        }
      - id: dear
        label: 'Teuer'
        description: 'Jahre, Erinnerungen, Blut. Jeder Einsatz ist eine Entscheidung.'
        beats:
          - {
              id: someone-who-paid,
              name: 'Jemand, der bezahlt hat',
              at: 21,
              lane: quest,
              pov: cast.lead,
              text: 'Jemand, der Magie benutzt und dafür bezahlt hat, zeigt {{cast.lead}}, was der Preis aus einem Menschen macht.',
              expect: 'Der Preis der Magie, gesehen, bevor der Held ihn zum ersten Mal bezahlt.',
              trap: 'Eine Warnung, die der Held grundlos ignoriert.',
            }
      - id: everything
        label: 'Am Ende alles'
        description: 'Der Preis wird fällig, und der Held bezahlt ihn.'
        beats:
          - {
              id: someone-who-paid,
              name: 'Jemand, der bezahlt hat',
              at: 21,
              lane: quest,
              pov: cast.lead,
              text: 'Jemand, der Magie benutzt und dafür bezahlt hat, zeigt {{cast.lead}}, was der Preis aus einem Menschen macht.',
              expect: 'Der Preis der Magie, gesehen, bevor der Held ihn zum ersten Mal bezahlt.',
              trap: 'Eine Warnung, die der Held grundlos ignoriert.',
            }
          - {
              id: the-full-price,
              name: 'Der volle Preis',
              at: 92,
              lane: inner,
              pov: cast.lead,
              template: the-price-of-magic,
              answers: { payer: lead },
              promise: true,
              text: '{{cast.lead}} bezahlt, was die Magie schon immer als Preis genannt hat.',
              expect: 'Der Preis, den das Buch versprochen hat, bezahlt, wenn er am meisten kostet.',
              trap: 'Ein Preis, der am Ende erlassen wird. Die Regel war ein Versprechen.',
            }
  - id: languages
    step: world
    question: 'Erfundene Sprachen'
    choices:
      - id: none
        label: 'Vorerst nicht'
      - id: some
        label: 'Ein paar eigene'
        extensions: [languages]
  - id: hero
    step: hero
    type: name
    question: 'Der Held'
    called: 'die Hauptfigur'
    placeholder: 'Lerche'
    into: cast.lead
  - id: wants
    step: hero
    type: text
    question: 'Was sie am Anfang will'
    placeholder: 'In der Schmiede in Ruhe gelassen werden.'
    into: cast.lead.wants
  - id: needs
    step: hero
    type: text
    question: 'Was sie stattdessen braucht'
    why: 'Das ist die Spur des inneren Bogens: die Veränderung, die die Prüfung erzwingt und die Rückkehr beweist.'
    placeholder: 'Jemand anderem vertrauen als sich selbst.'
    into: cast.lead.needs
  - id: goal
    step: quest
    type: text
    question: 'Was gefunden, erreicht oder aufgehalten werden muss'
    why: 'Das kommt in die Notiz „Die Quest“: das Ziel, auf das sich jedes Kapitel zubewegt oder von dem es sich entfernt.'
    placeholder: 'Die letzte Glut zum Berg tragen, bevor der lange Winter jedes Feuer löscht.'
    into: note.quest
  - id: enemy
    step: quest
    type: name
    question: 'Der Feind'
    called: 'der Feind'
    placeholder: 'Der Bleiche König'
    into: cast.antagonist
  - id: enemy-wants
    step: quest
    type: text
    question: 'Was der Feind will'
    placeholder: 'Eine Welt ohne Feuer, in der sich nie wieder etwas ändert.'
    into: cast.antagonist.wants
  - id: mentor
    step: mentor
    type: name
    question: 'Der Mentor'
    called: 'der Mentor'
    placeholder: 'Die alte Maud'
    into: cast.mentor
  - id: gift
    step: mentor
    type: text
    question: 'Was er dem Helden gibt'
    placeholder: 'Das erste Lied, und die Warnung, die dazugehört.'
    into: cast.mentor.teaches
  - id: fate
    step: mentor
    question: 'Was aus dem Mentor wird'
    why: 'Den Mentor zu verlieren ist oft der erste echte Verlust des Helden. Das fügt die Karte dort ein, wo es geschieht.'
    default: falls
    choices:
      - id: falls
        label: 'Fällt'
        description: 'Stirbt oder wird verschleppt, vor der entscheidenden Prüfung.'
        beats:
          - {
              id: mentor-lost,
              name: 'Der Verlust von {{cast.mentor}}',
              at: 44,
              lane: inner,
              pov: cast.lead,
              text: '{{cast.mentor}} ist fort, und {{cast.lead}} muss nur mit dem Gelernten weitergehen.',
              expect: 'Ein Verlust, der den Helden für die Prüfung allein lässt.',
              trap: 'Ein Tod nur für die Trauer. Er muss die Hilfe wegnehmen, auf die sich der Held stützt.',
              pivot: 'Lass die letzte Lektion des Mentors die sein, die der Held abgelehnt hat.',
            }
      - id: leaves
        label: 'Geht'
        description: 'Geht an der Schwelle eigene Wege, der Held zieht ohne ihn weiter.'
        beats:
          - {
              id: mentor-leaves,
              name: 'Ohne {{cast.mentor}}',
              at: 28,
              lane: inner,
              pov: cast.lead,
              text: '{{cast.mentor}} geht nicht weiter, und {{cast.lead}} zieht allein weiter.',
              expect: 'Ein Abschied, der eine Probe ist: Der Held muss sich entscheiden weiterzugehen.',
              trap: 'Ein Mentor, der ohne eigenen Grund geht.',
            }
      - id: betrays
        label: 'Verrät'
        description: 'Hat die ganze Zeit einem anderen gedient.'
        beats:
          - {
              id: mentor-betrays,
              name: 'Der Verrat von {{cast.mentor}}',
              at: 46,
              lane: quest,
              pov: cast.lead,
              promise: true,
              text: '{{cast.mentor}} hat {{cast.antagonist}} gedient, oder einer eigenen Sache, und die Quest ist verkauft.',
              expect: 'Ein Verrat, der im Rückblick in jeder Lektion steckte.',
              trap: 'Ein Verrat ohne jedes Vorzeichen. Säe den Zweifel früh.',
              pivot: 'Lass den Mentor glauben, dass der Verrat den Helden rettet.',
            }
      - id: stays
        label: 'Bleibt bis zum Ende'
        description: 'Bis zuletzt an der Seite des Helden, und trotzdem nicht genug.'
  - id: pov
    step: shape
    question: 'Erzählperspektiven'
    why: 'Mit der Perspektive des Feindes sehen die Leser die Gefahr kommen und lesen, um zu sehen, wie der Held ihr begegnet.'
    choices:
      - id: one
        label: 'Eine'
        description: 'Die des Helden, durchgehend.'
      - id: two
        label: 'Held und dunkler Herrscher'
        pov: [cast.lead, cast.antagonist]
        beats:
          - {
              id: the-enemy-stirs,
              name: '{{cast.antagonist}} regt sich',
              at: 4,
              lane: quest,
              pov: cast.antagonist,
              text: 'Fern vom Zuhause des Helden macht der Feind den ersten Zug.',
              trap: 'Ein Schurke, der den Plan erklärt. Zeig, was er tut, und was er fürchtet.',
            }
          - {
              id: the-enemy-closes,
              name: '{{cast.antagonist}} rückt näher',
              at: 40,
              lane: quest,
              pov: cast.antagonist,
              text: 'Der Feind erfährt von der Quest und wendet sich ihr zu.',
            }
          - {
              id: the-enemy-wins,
              name: 'Der Sieg von {{cast.antagonist}}',
              at: 72,
              lane: quest,
              pov: cast.antagonist,
              text: 'Der Feind gewinnt etwas, das der Held nicht zurückholen kann, und glaubt, der Krieg sei vorbei.',
            }
      - id: several
        label: 'Mehrere'
        description: 'Eine Gemeinschaft, jede Figur mit einem Teil des Wegs.'
---
