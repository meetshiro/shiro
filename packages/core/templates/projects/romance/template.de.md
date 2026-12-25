---
template: book
name: 'Romance'
description: 'Zwei Hauptfiguren mit eigenen Wunden, die Beats einer Liebesgeschichte in vier Spuren, die Tropes, mit denen du spielst, und die Szenen, auf die Leser warten.'
genre: romance
start: beats
# Was „Neues Kapitel“, „Neue Szene“, „Neuer Eintrag“ und „Neue Notiz“ in einer Romance anbieten
# (docs/templates/README.md, „Subtemplates“): die Szenen, auf die Leser warten, die Reaktion danach,
# die Romance-Hauptfigur und ihre acht Archetypen für jede Hauptfigur, die du hinzufügst. Ein
# Romance-Kapitel ist nur bei beiden Erzählperspektiven die Vorgabe (die Frage `pov`).
subtemplates:
  chapters: [romance-chapter]
  scenes:
    [meet-cute, first-kiss, the-fight, confession, grand-gesture, first-night, epilogue, reaction]
  entries:
    [
      romance-lead,
      lead-grumpy,
      lead-sunshine,
      lead-rogue,
      lead-wallflower,
      lead-golden-retriever,
      lead-ice-cold,
      lead-protector,
      lead-overachiever,
      couple,
      best-friend,
      the-ex,
      rival-suitor,
      meddling-family,
      place,
    ]
  notes: [premise, outside-plot, tropes]
defaults:
  scene: null
  entry:
    place: place
  role:
    lead: romance-lead
steps:
  - id: story
    title: 'Die Geschichte'
    description: 'Das Buch in einem Satz. Du kannst ihn so oft ändern, wie du willst.'
    tip: 'Schreib ihn wie einen Klappentext-Satz: wer, was sie wollen und was im Weg steht. Du wirst ihn zehnmal umschreiben, und genau darum geht es.'
  - id: leads
    title: 'Die Hauptfiguren'
    description: 'Wer sich verliebt, und was jede von ihnen davon abhält.'
    tip: 'Die Wunde ist die Vergangenheit, die Lüge die Regel, nach der sie deswegen leben. Mach den Love Interest zu dem einen Menschen, mit dem sich diese Regel nicht mehr halten lässt.'
  - id: together
    title: 'Was sie zusammenhält'
    description: 'Die äußere Handlung, die sie wieder und wieder in denselben Raum bringt.'
    tip: 'Die besten äußeren Handlungen zwingen sie, zwischen Gewinnen und Lieben zu wählen. Wenn beide bekommen könnten, was sie wollen, gibt es keine Geschichte.'
  - id: tropes
    title: 'Tropes'
    description: 'Jeder fügt die Szenen ein, auf die seine Leser warten, dort, wo sie hingehören.'
    tip: 'Leser kommen wegen des Tropes und bleiben wegen dem, was du daraus machst. Behalte, was sie erwarten, und nutze dann die Zeile „Mach es zu deinem“, um sie trotzdem zu überraschen.'
  - id: heat
    title: 'Spice und Ende'
    description: 'Wie viel auf der Seite steht, und wie es endet.'
    tip: 'Spice folgt dem Vertrauen. Lass den ersten Kuss etwas kosten und die erste Nacht etwas verändern.'
  - id: shape
    title: 'Erzählperspektiven und Länge'
    tip: 'Der Perspektivwechsel von Kapitel zu Kapitel ist der Rhythmus des Genres. Beende jedes Kapitel mit einem Grund, die andere Seite lesen zu wollen.'
ask:
  - id: premise
    step: story
    type: text
    question: 'Die Geschichte in einem Satz'
    why: 'Er kommt in die Prämissen-Notiz des Buchs: der Satz, zu dem du zurückkehrst, wenn eine Szene sich verirrt.'
    placeholder: 'Eine Hochzeitstortenbäckerin täuscht eine Romanze mit dem grummeligen Rivalen von nebenan vor, um ihren Laden zu retten.'
    into: note.premise
  - id: lead-1
    step: leads
    type: name
    question: 'Hauptfigur 1'
    called: 'Hauptfigur 1'
    placeholder: 'Nell'
    into: cast.lead-1
  - id: lead-1-type
    step: leads
    question: 'Hauptfigur 1 ist'
    choices:
      - { id: open, label: 'Lass dich überraschen' }
      - {
          id: grumpy,
          label: 'Grumpy',
          description: 'Verschlossen, schroff, weich nur für einen Menschen.',
          variant: { cast.lead-1: lead-grumpy },
        }
      - {
          id: sunshine,
          label: 'Sunshine',
          description: 'Warm, offen, versteckt einen Schmerz hinter dem Licht.',
          variant: { cast.lead-1: lead-sunshine },
        }
      - {
          id: rogue,
          label: 'Herzensbrecher',
          description: 'Charmant, sorglos, bleibt nie.',
          variant: { cast.lead-1: lead-rogue },
        }
      - {
          id: wallflower,
          label: 'Mauerblümchen',
          description: 'Übersehen, still scharfsinnig, selten gewählt.',
          variant: { cast.lead-1: lead-wallflower },
        }
      - {
          id: golden-retriever,
          label: 'Golden Retriever',
          description: 'Treu, eifrig, trägt das Herz auf der Zunge.',
          variant: { cast.lead-1: lead-golden-retriever },
        }
      - {
          id: ice-cold,
          label: 'Eiskalt',
          description: 'Beherrscht, distanziert, schon einmal verbrannt.',
          variant: { cast.lead-1: lead-ice-cold },
        }
      - {
          id: protector,
          label: 'Beschützer',
          description: 'Kümmert sich um alle außer um sich selbst.',
          variant: { cast.lead-1: lead-protector },
        }
      - {
          id: overachiever,
          label: 'Überflieger',
          description: 'Ehrgeizig, organisiert, Liebe steht nicht auf dem Plan.',
          variant: { cast.lead-1: lead-overachiever },
        }
  - id: lead-1-wound
    step: leads
    type: text
    question: 'Was hält sie von der Liebe ab?'
    placeholder: 'Vor dem Altar stehen gelassen, glaubt sie nicht mehr an große Gesten.'
    into: cast.lead-1.wound
  - id: lead-1-lie
    step: leads
    type: text
    question: 'Die Lüge, die sie daraus gelernt hat'
    placeholder: 'Große Gesten sind Lügen. Besser, nichts zu erwarten.'
    into: cast.lead-1.lie
  - id: lead-2
    step: leads
    type: name
    question: 'Hauptfigur 2'
    called: 'Hauptfigur 2'
    placeholder: 'Theo'
    into: cast.lead-2
  - id: lead-2-type
    step: leads
    question: 'Hauptfigur 2 ist'
    choices:
      - { id: open, label: 'Lass dich überraschen' }
      - {
          id: grumpy,
          label: 'Grumpy',
          description: 'Verschlossen, schroff, weich nur für einen Menschen.',
          variant: { cast.lead-2: lead-grumpy },
        }
      - {
          id: sunshine,
          label: 'Sunshine',
          description: 'Warm, offen, versteckt einen Schmerz hinter dem Licht.',
          variant: { cast.lead-2: lead-sunshine },
        }
      - {
          id: rogue,
          label: 'Herzensbrecher',
          description: 'Charmant, sorglos, bleibt nie.',
          variant: { cast.lead-2: lead-rogue },
        }
      - {
          id: wallflower,
          label: 'Mauerblümchen',
          description: 'Übersehen, still scharfsinnig, selten gewählt.',
          variant: { cast.lead-2: lead-wallflower },
        }
      - {
          id: golden-retriever,
          label: 'Golden Retriever',
          description: 'Treu, eifrig, trägt das Herz auf der Zunge.',
          variant: { cast.lead-2: lead-golden-retriever },
        }
      - {
          id: ice-cold,
          label: 'Eiskalt',
          description: 'Beherrscht, distanziert, schon einmal verbrannt.',
          variant: { cast.lead-2: lead-ice-cold },
        }
      - {
          id: protector,
          label: 'Beschützer',
          description: 'Kümmert sich um alle außer um sich selbst.',
          variant: { cast.lead-2: lead-protector },
        }
      - {
          id: overachiever,
          label: 'Überflieger',
          description: 'Ehrgeizig, organisiert, Liebe steht nicht auf dem Plan.',
          variant: { cast.lead-2: lead-overachiever },
        }
  - id: lead-2-wound
    step: leads
    type: text
    question: 'Was hält ihn von der Liebe ab?'
    placeholder: 'Der, der zu Hause blieb, als alle gingen.'
    into: cast.lead-2.wound
  - id: lead-2-lie
    step: leads
    type: text
    question: 'Die Lüge, die er daraus gelernt hat'
    placeholder: 'Menschen gehen. Verlass dich nur auf dich selbst.'
    into: cast.lead-2.lie
  - id: together
    step: together
    question: 'Was hält sie im selben Raum?'
    why: 'Leser verzeihen viel, aber nicht zwei Menschen, die einfach gehen könnten. Das fügt vier Karten in die Spur der äußeren Handlung ein, damit sie bricht, wenn die Romanze bricht.'
    choices:
      - id: competition
        label: 'Ein Wettbewerb'
        description: 'Ein Wettstreit, ein Rennen, ein Preis, den nur einer gewinnen kann.'
        example: 'Ein Backwettbewerb, den sich keiner von beiden leisten kann zu verlieren.'
        beats:
          - {
              id: outside-start,
              name: 'Der Wettbewerb wird ausgerufen',
              at: 8,
              lane: outside,
              text: 'Der Preis, die Regeln, und warum jeder von ihnen gewinnen muss.',
            }
          - {
              id: outside-rise,
              name: 'Kopf an Kopf',
              at: 45,
              lane: outside,
              text: 'Sie gewinnen, gemeinsam oder gegeneinander, und der Einsatz steigt.',
            }
          - {
              id: outside-fall,
              name: 'Sabotage',
              at: 72,
              lane: outside,
              text: 'Der Wettbewerb wendet sich gegen sie, und es sieht so aus, als hätte einer den anderen verraten.',
            }
          - {
              id: outside-end,
              name: 'Das Finale',
              at: 93,
              lane: outside,
              text: 'Der Wettbewerb endet, und was sie wählen, zählt mehr als, wer gewinnt.',
            }
      - id: project
        label: 'Ein Projekt'
        description: 'Eine Arbeit, die sie gemeinsam fertigstellen müssen: eine Renovierung, ein Fall, eine Hochzeit.'
        example: 'Den alten Leuchtturm restaurieren, bevor die Stadt ihn verkauft.'
        beats:
          - {
              id: outside-start,
              name: 'Der Auftrag kommt',
              at: 8,
              lane: outside,
              text: 'Das Projekt, seine Frist, und warum keiner von beiden aussteigen kann.',
            }
          - {
              id: outside-rise,
              name: 'Es fängt an zu funktionieren',
              at: 45,
              lane: outside,
              text: 'Das Projekt funktioniert, weil sie funktionieren, und das macht ihnen Angst.',
            }
          - {
              id: outside-fall,
              name: 'Es bricht zusammen',
              at: 72,
              lane: outside,
              text: 'Das Projekt zerbricht, und jeder gibt dem anderen die Schuld.',
            }
          - {
              id: outside-end,
              name: 'Abgeliefert',
              at: 93,
              lane: outside,
              text: 'Das Projekt ist fertig, und es zeigt, was sie zusammen gebaut haben.',
            }
      - id: journey
        label: 'Eine Reise'
        description: 'Ein Roadtrip, eine Wanderung, eine Reise ohne Versteck.'
        example: 'Die Asche ihrer verstorbenen Tante in einem geliehenen Transporter quer durchs Land fahren.'
        beats:
          - {
              id: outside-start,
              name: 'Der Weg vor ihnen',
              at: 8,
              lane: outside,
              text: 'Wohin sie müssen, und warum sie zusammen müssen.',
            }
          - {
              id: outside-rise,
              name: 'Auf halber Strecke',
              at: 45,
              lane: outside,
              text: 'Die Reise öffnet sie, weit weg von ihrem Leben.',
            }
          - {
              id: outside-fall,
              name: 'Gestrandet',
              at: 72,
              lane: outside,
              text: 'Die Reise stockt, und mit ihr alles zwischen ihnen.',
            }
          - {
              id: outside-end,
              name: 'Ankunft',
              at: 93,
              lane: outside,
              text: 'Sie kommen an, verändert, und das Ende der Straße stellt eine Frage.',
            }
      - id: secret
        label: 'Ein Geheimnis'
        description: 'Etwas Verborgenes, das einer von beiden, oder beide, bewahren oder finden müssen.'
        example: 'Er weiß, wer die Briefe geschrieben hat, die ihre Familie ruiniert haben.'
        beats:
          - {
              id: outside-start,
              name: 'Das Geheimnis',
              at: 8,
              lane: outside,
              text: 'Was verborgen ist, und wer verliert, wenn es herauskommt.',
            }
          - {
              id: outside-rise,
              name: 'Näher an der Wahrheit',
              at: 45,
              lane: outside,
              text: 'Sie kommen dem Geheimnis näher, und einander.',
            }
          - {
              id: outside-fall,
              name: 'Aufgeflogen',
              at: 72,
              lane: outside,
              text: 'Das Geheimnis kommt im schlimmsten Moment heraus.',
            }
          - {
              id: outside-end,
              name: 'Was die Wahrheit kostet',
              at: 93,
              lane: outside,
              text: 'Die Wahrheit wird bezahlt, und die Liebe ist Teil des Preises oder des Lohns.',
            }
      - id: own
        label: 'Etwas anderes'
        example: 'Den ganzen Dezember im selben Gasthaus eingeschneit.'
        beats:
          - {
              id: outside-start,
              name: 'Die äußere Handlung beginnt',
              at: 8,
              lane: outside,
              text: 'Was sie zusammenwirft, und warum keiner gehen kann.',
            }
          - {
              id: outside-rise,
              name: 'Der Einsatz steigt',
              at: 45,
              lane: outside,
              text: 'Die äußere Handlung wird schwieriger, und sie brauchen einander mehr.',
            }
          - {
              id: outside-fall,
              name: 'Alles geht schief',
              at: 72,
              lane: outside,
              text: 'Die äußere Handlung bricht zusammen, so wie die Romanze.',
            }
          - {
              id: outside-end,
              name: 'Sie löst sich',
              at: 93,
              lane: outside,
              text: 'Die äußere Handlung endet, und die Liebesgeschichte entscheidet, wie.',
            }
  - id: outside
    step: together
    type: text
    after: together
    question: 'In einem Satz'
    placeholder: 'Ein Backwettbewerb, den sich keiner von beiden leisten kann zu verlieren.'
    into: note.outside-plot
  - id: tropes
    step: tropes
    into: note.tropes
    type: tropes
    question: 'Tropes'
    why: 'Zwei oder drei reichen völlig. Jeder ist ein Versprechen an die Leser, und zu viele verwischen das Buch.'
  - id: heat
    step: heat
    into: note.tropes
    question: 'Spice'
    why: 'Das legt fest, wie hoch die Spice-Linie auf der Kurve unten steigt, und sagt den Lesern von der ersten Seite an, was sie erwartet.'
    default: closed
    choices:
      - {
          id: sweet,
          label: 'Zart',
          description: 'Höchstens Küsse, die Spannung liegt ganz in Blicken und Worten.',
        }
      - {
          id: closed,
          label: 'Geschlossene Tür',
          description: 'Verlangen auf der Seite, die Tür schließt sich vor dem Rest.',
        }
      - id: open
        label: 'Offene Tür'
        description: 'Liebesszenen auf der Seite, für das Gefühl geschrieben.'
        beats:
          - {
              id: first-night,
              name: 'Die erste Nacht',
              at: 55,
              lane: romance,
              text: 'Sie wählen einander, und in der Szene geht es darum, was sich dadurch ändert.',
              expect: 'Einvernehmen, Verlangen und die emotionale Wende in der körperlichen.',
              trap: 'Eine Szene, die man streichen könnte, ohne die Geschichte zu verändern.',
              template: first-night,
            }
      - id: explicit
        label: 'Explizit'
        description: 'Nichts hinter verschlossener Tür, und jede Szene bringt trotzdem die Geschichte voran.'
        beats:
          - {
              id: first-night,
              name: 'Die erste Nacht',
              at: 55,
              lane: romance,
              text: 'Sie wählen einander, und in der Szene geht es darum, was sich dadurch ändert.',
              expect: 'Einvernehmen, Verlangen und die emotionale Wende in der körperlichen.',
              trap: 'Eine Szene, die man streichen könnte, ohne die Geschichte zu verändern.',
              template: first-night,
            }
  - id: ending
    step: heat
    into: note.tropes
    question: 'Ende'
    why: 'Romance-Leser verlassen sich darauf, dass die beiden am Ende zusammen sind. Ein „Glücklich fürs Erste“ lässt Raum für eine Reihe.'
    choices:
      - id: hea
        label: 'Für immer glücklich'
        beats:
          - {
              id: epilogue,
              name: 'Epilog',
              at: 100,
              lane: romance,
              text: 'Ein Blick auf ihr späteres Leben, der Beweis, dass es hält.',
              expect: 'Das gehaltene Versprechen: zusammen, und immer noch sie selbst.',
              template: epilogue,
              promise: true,
            }
      - {
          id: hfn,
          label: 'Glücklich fürs Erste',
          description: 'Am Ende zusammen, die Zukunft noch offen.',
        }
  - id: pov
    step: shape
    question: 'Erzählperspektiven'
    why: 'Mit zwei Perspektiven sehen die Leser beiden beim Verlieben zu. Mit einer bleibt der andere ein Rätsel.'
    default: two
    choices:
      - id: one
        label: 'Eine'
      - id: two
        label: 'Beide Hauptfiguren, abwechselnd'
        pov: [cast.lead-1, cast.lead-2]
        subtemplates: { chapters: [romance-chapter] }
        defaults: { chapter: romance-chapter }
      - id: several
        label: 'Mehrere'
---
