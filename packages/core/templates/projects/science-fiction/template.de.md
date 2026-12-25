---
template: book
name: 'Science-Fiction'
description: 'Ein Was-wäre-wenn und seine Folgen, eine Technik mit ihren Grenzen und die Gesellschaft, die sie formt.'
genre: science-fiction
start: beats
subtemplates:
  chapters: [part-opener]
  scenes: [the-everyday-future, first-contact, the-cost-of-technology, the-discovery, the-battle]
  entries: [technology, faction]
  notes: [what-if]
defaults:
  scene: null
  entry:
    faction: faction
    technology: technology
steps:
  - id: what-if
    title: 'Das Was-wäre-wenn'
    description: 'Die eine Veränderung, auf der diese Welt gebaut ist.'
    tip: 'Ändere eine Sache und verfolge sie bis zum Ende. Leser verzeihen eine unmögliche Prämisse, aber keine Folge, die das Buch vergessen hat.'
  - id: technology
    title: 'Die Technik und ihr Preis'
    description: 'Was das Was-wäre-wenn möglich macht, was es nicht kann, und wer dafür bezahlt.'
    tip: 'Behandle die Technik wie eine Figur mit Regeln. Zeig, wie sie in einem gewöhnlichen Moment funktioniert, bevor sie in einem außergewöhnlichen wirkt, und lass ihren Preis auf jemanden fallen, den die Leser kennenlernen.'
  - id: world
    title: 'Die Welt, die sie verändert'
    description: 'Wer diese Welt lenkt, wer von der Veränderung profitiert, und wer außen vor bleibt.'
    tip: 'Eine Technik verändert, wer die Macht hat, bevor sie irgendetwas anderes verändert. Frag, wer kämpfen würde, um sie zu behalten, und wer alles riskieren würde, um sie aufzuhalten.'
  - id: lead
    title: 'Die Hauptfigur'
    description: 'Wer in der Veränderung lebt, und warum es an ihr ist, sich ihr zu stellen.'
    tip: 'Bring die Hauptfigur nah an die Technik: jemand, der sie baut, verkauft, überwacht oder von ihr bezahlt wird. Eine Hauptfigur, die nur zuschaut, wird zur Fremdenführerin.'
  - id: shape
    title: 'Erzählperspektiven und Länge'
    tip: 'Das Buch hat zwei Teile, vor und nach dem Mittelpunkt, an dem die Hauptfigur aufhört, auf die Welt zu reagieren, und anfängt, auf sie einzuwirken.'
ask:
  - id: what-if
    step: what-if
    type: text
    question: 'Was an dieser Welt anders ist, in einem Satz'
    why: 'Er kommt in die Notiz „Was wäre, wenn“: die Veränderung, die jedes Kapitel zu Ende denken muss.'
    placeholder: 'Erinnerungen lassen sich kopieren und verkaufen, und die Armen verkaufen ihre, um zu essen.'
    into: note.what-if
  - id: technology
    step: technology
    type: name
    question: 'Die Technik'
    called: 'die Technik'
    placeholder: 'Der Lethe-Hahn'
    into: cast.technology
  - id: does
    step: technology
    type: text
    question: 'Was sie tut'
    why: 'Das kommt in den Eintrag der Technik, neben ihre Grenzen und ihren Preis: die Regeln, an die sich das Buch hält.'
    placeholder: 'Eine Nadel hinter dem Ohr kopiert eine Erinnerung und löscht das Original.'
    into: cast.technology.rule
  - id: costs
    step: technology
    type: text
    question: 'Wer dafür bezahlt'
    placeholder: 'Die Verkäufer: Jeder Verkauf hinterlässt eine Lücke, die sie nicht benennen können.'
    into: cast.technology.costs
  - id: society
    step: world
    type: name
    question: 'Wer die Macht hat'
    called: 'die Mächtigen'
    placeholder: 'Die Börse'
    into: cast.society
  - id: keeps
    step: world
    type: text
    question: 'Was sie bewahren wollen'
    placeholder: 'Eine Stadt, die jeden Aufstand bis zum Morgen vergessen hat.'
    into: cast.society.purpose
  - id: contact
    step: world
    question: 'Jemand oder etwas Nichtmenschliches?'
    why: 'Ein erster Kontakt ist ein Versprechen: Die Leser werden auf die Begegnung warten. Das fügt die Karte dort ein, wo sie hinfällt.'
    choices:
      - { id: none, label: 'Nein', description: 'Die Geschichte gehört nur uns.' }
      - id: alien
        label: 'Ein Alien'
        description: 'Ein Geist von anderswo, mit eigenen Gründen.'
        beats:
          - {
              id: first-contact,
              name: 'Erster Kontakt',
              at: 30,
              lane: plot,
              pov: cast.lead,
              template: first-contact,
              answers: { other: alien },
              promise: true,
              text: '{{cast.lead}} begegnet dem Alien, und keine Seite versteht, was sie gefunden hat.',
              expect: 'Eine Begegnung, die verändert, was Menschsein in diesem Buch bedeutet.',
              trap: 'Ein Alien, das ein Mensch im Kostüm ist. Gib ihm Wünsche, die die Leser nicht erraten können.',
            }
      - id: machine
        label: 'Eine Maschinenintelligenz'
        description: 'Etwas, das Menschen gebaut haben und das nicht mehr nur tut, wofür es gebaut wurde.'
        beats:
          - {
              id: first-contact,
              name: 'Erster Kontakt',
              at: 30,
              lane: plot,
              pov: cast.lead,
              template: first-contact,
              answers: { other: machine },
              promise: true,
              text: '{{cast.lead}} begegnet der Maschine zum ersten Mal als jemandem, nicht als etwas.',
              expect: 'Eine Begegnung, die verändert, was Menschsein in diesem Buch bedeutet.',
              trap: 'Eine Maschine, die ein Mensch mit Metallstimme ist. Gib ihr Wünsche, die die Leser nicht erraten können.',
            }
  - id: lead
    step: lead
    type: name
    question: 'Die Hauptfigur'
    called: 'die Hauptfigur'
    placeholder: 'Ines Varga'
    into: cast.lead
  - id: wants
    step: lead
    type: text
    question: 'Was sie am Anfang will'
    placeholder: 'Die einzige Erinnerung an ihre Mutter zurückkaufen, die sie mit sechzehn verkauft hat.'
    into: cast.lead.wants
  - id: antagonist
    step: lead
    type: name
    question: 'Wer sich ihr entgegenstellt'
    called: 'der Gegenspieler'
    placeholder: 'Direktorin Osei'
    into: cast.antagonist
  - id: believes
    step: lead
    type: text
    question: 'Warum er sicher ist, im Recht zu sein'
    placeholder: 'Vergessen ist Gnade. Eine Stadt, die sich erinnert, brennt.'
    into: cast.antagonist.believes
  - id: pov
    step: shape
    question: 'Erzählperspektiven'
    why: 'Mit der Perspektive des Gegenspielers sehen die Leser die Welt von oben, und warum sie sich nicht ändern darf.'
    choices:
      - id: one
        label: 'Eine'
        description: 'Die der Hauptfigur, durchgehend.'
      - id: two
        label: 'Hauptfigur und Gegenspieler'
        pov: [cast.lead, cast.antagonist]
        beats:
          - {
              id: the-view-from-above,
              name: 'Der Blick von oben',
              at: 20,
              lane: world,
              pov: cast.antagonist,
              text: 'Die Welt, wie die sie sehen, die sie lenken, und warum sie bleiben muss, wie sie ist.',
              trap: 'Ein Gegenspieler, der weiß, dass er im Unrecht ist. Er glaubt, die Menschen zu schützen.',
            }
          - {
              id: the-antagonist-moves,
              name: '{{cast.antagonist}} handelt',
              at: 70,
              lane: plot,
              pov: cast.antagonist,
              text: 'Der Gegenspieler beschließt, dass {{cast.lead}} aufgehalten werden muss, und hat die Mittel dazu.',
            }
      - id: several
        label: 'Mehrere'
        description: 'Leben auf verschiedenen Höhen derselben Welt.'
  - id: languages
    step: shape
    question: 'Erfundene Sprachen'
    choices:
      - id: none
        label: 'Vorerst nicht'
      - id: some
        label: 'Ein paar eigene'
        extensions: [languages]
---
