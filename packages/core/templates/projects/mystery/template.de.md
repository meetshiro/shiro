---
template: book
name: 'Krimi'
description: 'Das Verbrechen zuerst geschrieben, ein Ermittler, Verdächtige mit Motiv und Alibi, und Hinweise, die die Leser vor der Auflösung sehen.'
genre: mystery
start: beats
subtemplates:
  chapters: [reveal-chapter]
  scenes: [the-body, questioning, the-clue, the-red-herring, the-accusation, the-reveal]
  entries: [detective, suspect, victim, witness, clue]
  notes: [the-crime, crime-timeline, loose-ends]
defaults:
  scene: null
  entry:
    secret: clue
  role:
    lead: detective
steps:
  - id: crime
    title: 'Das Verbrechen, wie es geschah'
    description: 'Schreib die Lösung zuerst. Der Rest des Buchs versteckt sie und gibt sie dann zurück.'
    tip: 'Wisse vor dem ersten Hinweis, wer, wie und warum. Ein Krimi wird rückwärts geschrieben: Die Auflösung entscheidet, was in Kapitel eins steht.'
  - id: detective
    title: 'Der Ermittler'
    description: 'Wer es herausfindet, und warum dieser Fall seiner ist.'
    tip: 'Gib dem Ermittler einen blinden Fleck, den der Täter nutzen kann. Die besten Ermittler irren sich einmal, aus einem ganz eigenen Grund.'
  - id: suspects
    title: 'Die Verdächtigen'
    description: 'Alle, die es gewesen sein könnten, der Täter unter ihnen.'
    tip: 'Jeder Verdächtige braucht ein Motiv, eine Gelegenheit und ein Geheimnis, das nicht das Verbrechen ist. Das Geheimnis ist es, das sie lügen lässt.'
  - id: clues
    title: 'Hinweise und falsche Fährten'
    description: 'Was den Lesern gezeigt wird, und was sie in die Irre führt.'
    tip: 'Fair Play: Jeder Hinweis, den die Auflösung nutzt, steht vorher auf der Seite. Versteck einen Hinweis neben etwas Lauterem, nie, indem du ihn weglässt.'
  - id: shape
    title: 'Erzählperspektiven und Länge'
    tip: 'Halte die Leser so nah an der Lösung wie den Ermittler, nie näher. In den Kapiteln des Täters wissen die Leser, wer es war: Halte das Wie oder das Warum zurück.'
ask:
  - id: crime
    step: crime
    type: text
    question: 'Was geschah, in einem Satz'
    why: 'Er kommt in die Notiz „Das Verbrechen, wie es geschah“, die Wahrheit, an der jeder Hinweis und jede Lüge gemessen wird.'
    placeholder: 'Die Apothekerin hat den Tee ihres Bruders vergiftet, um ihn daran zu hindern, den Hof zu verkaufen.'
    into: note.the-crime
  - id: victim
    step: crime
    type: name
    question: 'Das Opfer'
    called: 'das Opfer'
    placeholder: 'Arthur Hellwig'
    into: cast.victim
  - id: culprit
    step: crime
    type: name
    question: 'Der Täter'
    called: 'der Täter'
    placeholder: 'Ruth Hellwig'
    into: cast.culprit
  - id: motive
    step: crime
    type: text
    question: 'Warum es geschah'
    placeholder: 'Der Hof war alles, was ihr von ihrer Mutter geblieben war.'
    into: cast.culprit.motive
  - id: detective
    step: detective
    type: name
    question: 'Der Ermittler'
    called: 'der Ermittler'
    placeholder: 'Kommissarin Haller'
    into: cast.detective
  - id: stake
    step: detective
    type: text
    question: 'Warum dieser Fall ihm wichtig ist'
    placeholder: 'Sie ist zwei Felder weiter aufgewachsen und kannte das Opfer als Jungen.'
    into: cast.detective.stake
  - id: method
    step: detective
    type: text
    question: 'Wie er die Wahrheit findet'
    placeholder: 'Sie hört auf Klatsch, mit dem sich sonst niemand auf der Wache abgeben würde.'
    into: cast.detective.method
  - id: suspects
    step: suspects
    question: 'Verdächtige'
    why: 'Der Täter ist einer von ihnen. Jeder Verdächtige wird in der Spur der Ermittlung befragt.'
    choices:
      - id: three
        label: 'Drei'
        description: 'Ein enger Kreis: der Täter und zwei andere.'
      - id: five
        label: 'Fünf'
        description: 'Eine Hausgesellschaft, ein Dorf, ein Zug: mehr, unter denen man sich verstecken kann.'
        cast:
          - { name: 'Verdächtiger 3', template: suspect, slot: cast.suspect-3 }
          - { name: 'Verdächtiger 4', template: suspect, slot: cast.suspect-4 }
        beats:
          - {
              id: questioning-suspect-3,
              name: 'Befragung: {{cast.suspect-3}}',
              at: 46,
              lane: investigation,
              template: questioning,
              answers: { who: suspect-3 },
              text: 'Was {{cast.suspect-3}} verbirgt, und warum es nach Schuld aussieht.',
            }
          - {
              id: questioning-suspect-4,
              name: 'Befragung: {{cast.suspect-4}}',
              at: 52,
              lane: investigation,
              template: questioning,
              answers: { who: suspect-4 },
              text: 'Was {{cast.suspect-4}} verbirgt, und warum es nach Schuld aussieht.',
            }
  - id: suspect-1
    step: suspects
    type: name
    question: 'Verdächtiger 1'
    called: 'der erste Verdächtige'
    placeholder: 'Dr. Lenz'
    into: cast.suspect-1
  - id: suspect-2
    step: suspects
    type: name
    question: 'Verdächtiger 2'
    called: 'der zweite Verdächtige'
    placeholder: 'Jens Thull'
    into: cast.suspect-2
  - id: clue
    step: clues
    type: text
    question: 'Der erste Hinweis'
    why: 'Er kommt in den Eintrag des Hinweises, ein Geheimnis, damit das Buch verfolgt, wer ihn sieht und wann.'
    placeholder: 'Zwei Tassen auf dem Abtropfgitter, eine davon ausgespült.'
    into: cast.clue-1.statement
  - id: second-crime
    step: clues
    question: 'Ein zweites Verbrechen?'
    why: 'Ein zweiter Tod in der Mitte zerschlägt die erste Theorie des Ermittlers und erhöht den Einsatz.'
    choices:
      - {
          id: none,
          label: 'Ein Verbrechen',
          description: 'Das ganze Buch über einen einzigen Tod.',
        }
      - id: second
        label: 'Eine zweite Leiche'
        description: 'Jemand, der zu viel wusste, auf halber Strecke.'
        beats:
          - {
              id: second-body,
              name: 'Die zweite Leiche',
              at: 50,
              lane: culprit,
              template: the-body,
              promise: true,
              text: 'Der Täter tötet erneut, um unentdeckt zu bleiben, und die erste Theorie stirbt mit dem Opfer.',
              expect: 'Ein Tod, der verändert, was der erste bedeutet hat.',
              trap: 'Eine zweite Leiche nur für den Schock. Sie muss in eine neue Richtung zeigen.',
            }
  - id: pov
    step: shape
    question: 'Erzählperspektiven'
    why: 'Mit der Perspektive des Täters wissen die Leser, wer es war, und lesen, um zu sehen, wie er gefasst wird.'
    choices:
      - id: one
        label: 'Eine'
        description: 'Die des Ermittlers oder die einer Begleitfigur an seiner Seite.'
      - id: two
        label: 'Ermittler und Täter'
        pov: [cast.detective, cast.culprit]
        beats:
          - {
              id: culprit-after,
              name: '{{cast.culprit}}, danach',
              at: 6,
              lane: culprit,
              pov: cast.culprit,
              text: 'Allein mit dem, was er getan hat, zählt der Täter auf, was ihn verraten könnte.',
              trap: 'Den Lesern alles erzählen. Halte das Wie oder das Warum für die Auflösung zurück.',
            }
          - {
              id: culprit-watching,
              name: '{{cast.culprit}} beobachtet den Ermittler',
              at: 62,
              lane: culprit,
              pov: cast.culprit,
              text: 'Der Täter sieht, wie der Ermittler näher kommt, und entscheidet, was er dagegen tut.',
            }
      - id: several
        label: 'Mehrere'
---
