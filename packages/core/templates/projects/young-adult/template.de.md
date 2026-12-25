---
template: book
name: 'Young Adult'
description: 'Eine jugendliche Hauptfigur, die etwas will, das die Erwachsenen ihr nicht geben, die Welt, gegen die sie anrennt, und die erste Entscheidung, die nur ihr gehört.'
fiction: true
audience: young-adult
structure: save-the-cat
scene_structure: goal-conflict-outcome
target: 70000
start: chapters
# Kein Genre: Ein Young-Adult-Buch kann eine Romanze, Fantasy oder ein Krimi sein. Es bringt mit,
# was jedes davon braucht: eine Hauptfigur im Alter der Leser, die Erwachsenen um sie herum, und den
# Moment, in dem die Hauptfigur zum ersten Mal allein entscheidet (docs/templates/README.md,
# „Built-ins“).
subtemplates:
  entries: [young-lead, adult-in-charge, best-friend]
  notes: [premise, adult-world, first-choice]
defaults:
  role:
    lead: young-lead
steps:
  - id: story
    title: 'Die Geschichte'
    description: 'Das Buch in einer Zeile.'
    tip: 'Junge Leser merken sofort, wenn ein Buch von oben herab mit ihnen spricht. Schreib die Zeile so, wie die Hauptfigur sie sagen würde.'
  - id: lead
    title: 'Die Hauptfigur'
    description: 'Wie alt sie ist, und was sie will.'
    tip: 'Die Hauptfigur ist so alt wie die Leser oder ein wenig älter. Ihr Wunsch ist jetzt dringend: Nächster Monat ist eine Ewigkeit entfernt.'
  - id: adults
    title: 'Die Welt der Erwachsenen'
    description: 'Wer Macht über sie hat, und die Regel, die sie brechen wird.'
    tip: 'Die besten Erwachsenen in diesen Büchern haben in etwas recht. Lass die Hauptfigur sich auf eine Weise irren, die der Leser verzeiht.'
  - id: choice
    title: 'Die erste Entscheidung'
    description: 'Der Moment, in dem sie selbst entscheidet, ohne zu fragen.'
    tip: 'Die Erwachsenen können helfen, aber die Entscheidung, die das Buch beendet, muss die Hauptfigur treffen. Niemand rettet sie beim Höhepunkt.'
  - id: shape
    title: 'Erzählperspektiven und Länge'
    tip: 'Ich-Form und nahe dritte Person sind die Stimmen, die diese Leser erwarten. Halte die Erzählstimme im Moment, statt aus dem Erwachsenenalter zurückzublicken.'
ask:
  - id: premise
    step: story
    type: text
    question: 'Die Geschichte in einer Zeile'
    why: 'Sie kommt in die Prämissen-Notiz des Buchs: die Zeile, zu der du zurückkehrst, wenn ein Kapitel die Richtung verliert.'
    placeholder: 'Eine Sechzehnjährige findet die Briefe, für deren Vergessen ihre Stadt bezahlt wurde, und hat einen Sommer Zeit, um jemanden dazu zu bringen, sie zu lesen.'
    into: note.premise
  - id: lead
    step: lead
    type: name
    question: 'Die Hauptfigur'
    called: 'die Hauptfigur'
    into: cast.lead
  - id: age
    step: lead
    question: 'Wie alt ist die Hauptfigur?'
    why: 'Leser lesen nach oben: Eine fünfzehnjährige Hauptfigur liest man ab zwölf. Das bestimmt die Länge, die das Buch anstrebt.'
    default: middle
    choices:
      - id: younger
        label: 'Dreizehn oder vierzehn'
        description: 'Jüngeres Young Adult: erste Freiheiten, die Familie noch nah.'
        target: 55000
      - id: middle
        label: 'Fünfzehn oder sechzehn'
        description: 'Das Herz von Young Adult: Freunde, erste Male und Regeln, die nicht mehr passen.'
        target: 70000
      - id: older
        label: 'Siebzehn oder achtzehn'
        description: 'Älteres Young Adult: Der Auszug ist in Sicht, und die Welt der Erwachsenen auch.'
        target: 80000
  - id: wants
    step: lead
    type: text
    question: 'Was sie will'
    placeholder: 'Auf die Schule in der Stadt wechseln, mit oder ohne Unterschrift.'
    into: cast.lead.wants
  - id: power
    step: adults
    question: 'Wer hat Macht über sie?'
    why: 'Fügt die erwachsene Instanz zu den Figuren hinzu, mit Fragen dazu, was sie für die Hauptfigur will.'
    default: family
    choices:
      - id: family
        label: 'Familie'
        description: 'Ein Elternteil, ein Vormund, ein Haushalt mit seinen Regeln.'
        cast:
          - { name: 'Ein Elternteil', template: adult-in-charge, slot: cast.adult }
      - id: school
        label: 'Schule'
        description: 'Lehrer, eine Trainerin, ein Ort, der sie benotet.'
        cast:
          - { name: 'Eine Lehrerin', template: adult-in-charge, slot: cast.adult }
      - id: community
        label: 'Eine Gemeinschaft'
        description: 'Eine Stadt, ein Glaube, ein Team: Alle kennen sie.'
        cast:
          - { name: 'Ein Ältester', template: adult-in-charge, slot: cast.adult }
      - id: society
        label: 'Die ganze Gesellschaft'
        description: 'Ein Staat, ein System, eine Welt, gebaut, um sie auf Linie zu halten.'
        cast:
          - { name: 'Die Mächtigen', template: adult-in-charge, slot: cast.adult }
  - id: rule
    step: adults
    type: text
    question: 'Die Regel, die sie zuerst bricht'
    placeholder: 'Nach Einbruch der Dunkelheit niemals hinter den alten Steinbruch gehen.'
    into: note.adult-world
  - id: choice
    step: choice
    type: text
    question: 'Die erste Entscheidung, die nur ihr gehört'
    why: 'Sie kommt in die Notiz zur ersten Entscheidung, um sie im Buch zu platzieren, sobald die Gliederung steht.'
    placeholder: 'Die Briefe der Zeitung geben, nicht der Familie.'
    into: note.first-choice
  - id: pov
    step: shape
    question: 'Erzählperspektiven'
    default: one
    choices:
      - id: one
        label: 'Eine Erzählstimme'
      - id: two
        label: 'Zwei Erzählstimmen, abwechselnd'
        cast:
          - { name: 'Zweite Erzählstimme', template: young-lead, role: lead, slot: cast.lead-2 }
        pov: [cast.lead, cast.lead-2]
      - id: several
        label: 'Mehrere'
---
