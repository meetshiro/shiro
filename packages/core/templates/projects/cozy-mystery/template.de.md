---
template: book
name: 'Cozy-Krimi'
description: 'Eine Hobbydetektivin, ein Städtchen mit Stammgästen, die in jedem Buch wiederkehren sollen, und ein Verbrechen, das ohne Blutvergießen gelöst wird.'
genre: cozy-mystery
start: beats
subtemplates:
  chapters: [reveal-chapter]
  scenes: [the-body, questioning, the-clue, the-red-herring, the-accusation, the-reveal]
  entries: [detective, suspect, victim, witness, clue]
  notes: [the-town, the-crime, crime-timeline, loose-ends]
defaults:
  scene: null
  entry:
    secret: clue
  role:
    lead: detective
steps:
  - id: town
    title: 'Das Städtchen'
    description: 'Der Ort, zu dem die Leser Buch für Buch zurückkehren.'
    tip: 'Das Städtchen ist die Reihe. Gib ihm ein paar Stammgäste mit Gewohnheiten, auf die sich der Leser verlassen kann, und einen Streit, den nie jemand beigelegt hat.'
  - id: sleuth
    title: 'Die Spürnase'
    description: 'Eine Amateurin mit Brotberuf, und ein Grund, sich einzumischen.'
    tip: 'Der Brotberuf ist die Methode der Spürnase: Eine Bäckerin hört an der Theke alles, ein Bibliothekar weiß, wer was ausgeliehen hat.'
  - id: crime
    title: 'Das Verbrechen'
    description: 'Was wirklich geschah, aufgeschrieben vor den Hinweisen. Es geschieht abseits der Seite.'
    tip: 'Bring jemanden um, über den das Städtchen eine Meinung hat. Das Verbrechen schockiert; die Leiche wird nicht beschrieben.'
  - id: life
    title: 'Das Leben jenseits des Falls'
    description: 'Was unter dem Rätsel weiterläuft und im nächsten Buch wiederkommt.'
    tip: 'Lass das Leben im Städtchen die Hinweise tragen: das Dorffest, den Backwettbewerb, den Klatsch im Laden.'
ask:
  - id: town
    step: town
    type: text
    question: 'Das Städtchen in einer Zeile'
    why: 'Sie kommt in die Notiz Das Städtchen, den Ort, zu dem jedes Buch der Reihe heimkehrt.'
    placeholder: 'Ein Dorf an der Nordsee, in dem die Bäckerei nach sechs Uhr als Einzige noch offen hat.'
    into: note.the-town
  - id: detective
    step: sleuth
    type: name
    question: 'Die Spürnase'
    called: 'die Spürnase'
    placeholder: 'Maren Petersen'
    into: cast.detective
  - id: day-job
    step: sleuth
    type: text
    question: 'Ihr Brotberuf'
    placeholder: 'Führt die Bäckerei am Hafen und weiß, was jeder bestellt.'
    into: cast.detective.role
  - id: best-friend
    step: sleuth
    type: name
    question: 'Ihre beste Freundin'
    called: 'die beste Freundin'
    why: 'Die, die hilft, sich Sorgen macht und die Fragen stellt, die die Spürnase nicht stellen kann.'
    placeholder: 'Dörte'
    into: cast.best-friend
  - id: crime
    step: crime
    type: text
    question: 'Was geschah, in einer Zeile'
    why: 'Sie kommt in die Notiz Das Verbrechen, wie es geschah: die Wahrheit, an der jeder Hinweis gemessen wird.'
    placeholder: 'Der neue Gemeinderat wurde beim Erntedankessen von der Frau vergiftet, die er sitzen gelassen hatte.'
    into: note.the-crime
  - id: victim
    step: crime
    type: name
    question: 'Das Opfer'
    called: 'das Opfer'
    placeholder: 'Gemeinderat Jansen'
    into: cast.victim
  - id: culprit
    step: crime
    type: name
    question: 'Der Täter'
    called: 'der Täter'
    placeholder: 'Hilke Ahlers'
    into: cast.culprit
  - id: suspect-1
    step: crime
    type: name
    question: 'Die Person, die die Polizei verdächtigt'
    called: 'der Verdächtige'
    why: 'Jemand, von dessen Unschuld die Spürnase überzeugt ist: der Grund, warum sich eine Amateurin einmischt.'
    placeholder: 'Ben Harms'
    into: cast.suspect-1
  - id: romance
    step: life
    question: 'Eine Romanze nebenher?'
    why: 'Viele Cozy-Reihen erzählen über mehrere Bücher eine langsame Romanze. Ihre Karten kommen auf die Spur des Städtchens.'
    choices:
      - {
          id: none,
          label: 'Keine Romanze',
          description: 'Die Spürnase, die Freunde und das Städtchen.',
        }
      - id: slow
        label: 'Eine langsame Romanze'
        description: 'Ein Funke in diesem Buch, am Ende noch nicht entschieden.'
        cast:
          - { name: 'Love Interest', template: love-interest, slot: cast.love-interest }
        beats:
          - {
              id: the-spark,
              name: 'Ein Funke',
              at: 28,
              lane: town,
              pov: cast.detective,
              text: '{{cast.detective}} und {{cast.love-interest}}, uneins über den Fall, und sie bemerken einander.',
              trap: 'Eine Romanze, die das Rätsel anhält. Lass sie sich über einem Hinweis begegnen.',
            }
          - {
              id: closer,
              name: 'Näher',
              at: 70,
              lane: town,
              pov: cast.detective,
              text: 'Ein Moment der Nähe, vom Fall unterbrochen.',
              trap: 'Jetzt schon alles klären. Die Reihe braucht die offene Frage.',
            }
  - id: love-interest
    step: life
    type: name
    question: 'Der Love Interest'
    called: 'der Love Interest'
    placeholder: 'Sönke Brodersen'
    into: cast.love-interest
---
