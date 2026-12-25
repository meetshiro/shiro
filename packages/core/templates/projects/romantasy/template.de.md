---
template: book
name: 'Romantasy'
description: 'Eine Liebesgeschichte, verflochten mit einer Quest: zwei Hauptfiguren auf den falschen Seiten einer Welt, Magie mit einem Preis, die Tropes, mit denen du spielst, und Romanze und Quest in Spuren nebeneinander.'
genre: romantasy
start: beats
# Die Szenen der Romanze, die Reaktion danach, und was die Quest braucht: ein Handel, ein Kampf
# Seite an Seite, der bezahlte Preis der Magie, ein Verrat. Die Romance-Hauptfigur und ihre
# Archetypen für jede Hauptfigur, die du hinzufügst; Magie und Fraktion kommen aus den eigenen
# entries/ und kinds/ dieser Vorlage.
subtemplates:
  chapters: [romance-chapter]
  scenes:
    [
      meet-cute,
      first-kiss,
      the-fight,
      confession,
      grand-gesture,
      first-night,
      epilogue,
      reaction,
      the-bargain,
      side-by-side,
      the-price-paid,
      the-betrayal,
    ]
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
      place,
    ]
  notes: [tropes, quest]
defaults:
  scene: null
  entry:
    faction: faction
    magic: magic
    place: place
  role:
    lead: romance-lead
steps:
  - id: leads
    title: 'Die Hauptfiguren'
    description: 'Wer sich verliebt, und was jede von ihnen davon abhält.'
    tip: 'In einer Romantasy ist die Wunde oft das Werk der Welt: ein Krieg, ein Verlust, eine Macht, um die niemand gebeten hat. Lass die Welt die Lüge glaubhaft machen, und die andere Hauptfigur dafür sorgen, dass sie sich nicht mehr halten lässt.'
  - id: apart
    title: 'Was zwischen ihnen steht'
    description: 'Was die Welt über die beiden zusammen sagt.'
    tip: 'Mach das Hindernis zu dem der Welt, nicht zu einem Missverständnis: Seiten, ein Band, ein Befehl, ein Wesen. Wenn die Romanze gewinnt, sollte sich die Welt ein wenig verändern.'
  - id: world
    title: 'Die Welt und ihre Magie'
    description: 'Die Regel, der die Magie folgt, und der Preis, den sie nimmt.'
    tip: 'Leser verzeihen jede Regel, an die sich das Buch hält. Zeig den Preis früh, an jemandem, der noch keine Rolle spielt, damit er später an jemandem wehtut, der eine spielt.'
  - id: quest
    title: 'Die Quest'
    description: 'Was sie draußen in der Welt tun müssen, und warum es beide braucht.'
    tip: 'Flicht die beiden Fäden ineinander: Jede Wende der Quest sollte auch die Romanze wenden. Wenn einer der beiden drei Kapitel lang verstummt, merken es die Leser.'
  - id: tropes
    title: 'Tropes'
    description: 'Jeder fügt die Szenen ein, auf die seine Leser warten, dort, wo sie hingehören.'
    tip: 'Romantasy-Leser wählen Bücher nach ihren Tropes. Halte das Versprechen, und lass es dann von der Welt biegen: Forced Proximity auf einer Quest ist nicht Forced Proximity in einer Wohnung.'
  - id: heat
    title: 'Spice und Ende'
    description: 'Wie viel auf der Seite steht, und wo das Buch sie zurücklässt.'
    tip: 'Leser prüfen den Spice-Level, bevor sie kaufen. Eine Reihe kann den Krieg am Ende eines Buchs offen lassen, aber selten die Liebesgeschichte im Nirgendwo.'
  - id: shape
    title: 'Erzählperspektiven und Länge'
    tip: 'Mit zwei Perspektiven leben die Leser in beiden Welten. Beende jedes Kapitel mit einem Grund, die andere Seite lesen zu wollen.'
ask:
  - id: lead-1
    step: leads
    type: name
    question: 'Hauptfigur 1'
    called: 'Hauptfigur 1'
    placeholder: 'Isolde'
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
          description: 'Ehrgeizig, getrieben, Liebe steht nicht auf dem Plan.',
          variant: { cast.lead-1: lead-overachiever },
        }
  - id: lead-1-wound
    step: leads
    type: text
    question: 'Was hält sie von der Liebe ab?'
    placeholder: 'Als Einzige aus ihrem Dorf aus dem Krieg zurückgekehrt.'
    into: cast.lead-1.wound
  - id: lead-1-lie
    step: leads
    type: text
    question: 'Die Lüge, die sie daraus gelernt hat'
    placeholder: 'Ich muss die Toten wert sein.'
    into: cast.lead-1.lie
  - id: lead-2
    step: leads
    type: name
    question: 'Hauptfigur 2'
    called: 'Hauptfigur 2'
    placeholder: 'Cael'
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
          description: 'Ehrgeizig, getrieben, Liebe steht nicht auf dem Plan.',
          variant: { cast.lead-2: lead-overachiever },
        }
  - id: lead-2-wound
    step: leads
    type: text
    question: 'Was hält ihn von der Liebe ab?'
    placeholder: 'Hat einmal die Kontrolle über seine Kraft verloren, und jemand ist gestorben.'
    into: cast.lead-2.wound
  - id: lead-2-lie
    step: leads
    type: text
    question: 'Die Lüge, die er daraus gelernt hat'
    placeholder: 'Wenn ich zu viel fühle, brennen Menschen.'
    into: cast.lead-2.lie
  - id: apart
    step: apart
    question: 'Was steht zwischen ihnen?'
    why: 'Die Romanze braucht ein Nein, das von der Welt kommt, nicht von einem Gespräch, das sie führen könnten. Jede Antwort fügt die Karten dort ein, wo die Welt es sagt.'
    choices:
      - id: sides
        label: 'Gegnerische Seiten'
        description: 'Zwei Höfe, zwei Königreiche, ein Krieg zwischen ihnen.'
        cast:
          - { name: 'Die andere Seite', template: faction, slot: cast.faction-2 }
        beats:
          - {
              id: whose-side,
              name: 'Wessen Seite',
              at: 20,
              lane: outside,
              text: 'Jeder erfährt, welcher Seite der andere dient, und was diese Seite der eigenen angetan hat.',
              trap: 'Seiten ohne Geschichte. Gib jeder einen Groll, den die Leser glauben können.',
            }
          - {
              id: choosing-a-side,
              name: 'Eine Seite wählen',
              at: 82,
              lane: romance,
              text: 'Einer von beiden muss zwischen der eigenen Seite und der anderen wählen, und die Wahl kostet ein Zuhause.',
            }
      - id: bond
        label: 'Ein Band oder ein Handel'
        description: 'Magie oder ein Pakt bindet sie aneinander, bevor sie einander wählen.'
        beats:
          - {
              id: the-bargain,
              name: 'Der Handel',
              at: 24,
              lane: romance,
              text: 'Der Pakt oder das Band, das sie bindet, und die Klausel, die einer von beiden bereuen wird.',
              expect: 'Bedingungen, laut ausgesprochen, und ein Schlupfloch, das die Leser vor ihnen sehen.',
              trap: 'Ein Band, das die ganze Arbeit erledigt. Sie müssen einander trotzdem wählen.',
              template: the-bargain,
              promise: true,
            }
          - {
              id: the-bond-pulls,
              name: 'Das Band zieht',
              at: 62,
              lane: romance,
              text: 'Das Band lässt einen fühlen, was der andere verbirgt, oder erzwingt eine Wahl, die keiner will.',
            }
      - id: hunt
        label: 'Einer jagt den anderen'
        description: 'Ein Assassine, ein Häscher, ein Jäger, ausgeschickt nach dem Menschen, den er lieben wird.'
        beats:
          - {
              id: the-order,
              name: 'Der Befehl',
              at: 6,
              lane: outside,
              text: 'Wer einen von beiden auf den anderen ansetzt, und was ein Scheitern kostet.',
            }
          - {
              id: the-order-comes-due,
              name: 'Der Befehl wird fällig',
              at: 72,
              lane: outside,
              text: 'Die den Befehl gegeben haben, wollen ihn jetzt ausgeführt sehen, und wer ihn trägt, muss wählen.',
              trap: 'Ein Befehl, der fallen gelassen wird, sobald sie sich verlieben. Er sollte lauter werden.',
            }
      - id: nature
        label: 'Was einer von beiden ist'
        description: 'Eine Macht, eine Blutlinie, ein Wesen, das die Welt jagt oder verbietet.'
        beats:
          - {
              id: what-they-are,
              name: 'Was er ist',
              at: 58,
              lane: romance,
              text: 'Der andere erfährt, was einer von beiden wirklich ist, und was die Welt seinesgleichen antut.',
              expect: 'Die Wahrheit ist heraus, und die Entscheidung, trotzdem zu bleiben, oder noch nicht.',
              promise: true,
            }
      - id: own
        label: 'Etwas anderes'
  - id: magic-rule
    step: world
    type: text
    question: 'Was kann Magie, und wer kann sie nutzen?'
    why: 'Das kommt in den Eintrag „Magie“. Die Regel lässt die Leser um die Hauptfiguren bangen, weil sie wissen, was sie retten kann und was nicht.'
    placeholder: 'Nur die Gebundenen können das alte Feuer berühren, und nur durcheinander.'
    into: cast.magic.rule
  - id: magic-price
    step: world
    type: text
    question: 'Was kostet sie?'
    why: 'Eine große Geste ist groß wegen des Preises. Die Leser müssen ihn kennen, bevor jemand ihn aus Liebe bezahlt.'
    placeholder: 'Jeder Zauber nimmt eine Erinnerung, und niemand wählt, welche.'
    into: cast.magic.costs
  - id: languages
    step: world
    question: 'Erfundene Sprachen'
    choices:
      - id: none
        label: 'Vorerst nicht'
      - id: some
        label: 'Ein paar eigene'
        extensions: [languages]
  - id: quest
    step: quest
    question: 'Was ist die Quest?'
    why: 'Das fügt vier Karten in die Spur der Quest ein, damit die Quest bricht, wenn die Romanze bricht, und dort endet, wo sie endet.'
    choices:
      - id: find
        label: 'Etwas finden'
        description: 'Eine Reliquie, ein Heilmittel, ein verlorener Erbe, bevor jemand anderes es findet.'
        example: 'Der letzte Samen eines toten Waldes, bevor die Königin den Rest verbrennt.'
        beats:
          - {
              id: quest-start,
              name: 'Die Quest beginnt',
              at: 8,
              lane: outside,
              text: 'Was gefunden werden muss, wer es noch will, und warum gerade diese beiden geschickt werden.',
            }
          - {
              id: quest-rise,
              name: 'Auf der Spur',
              at: 45,
              lane: outside,
              text: 'Sie kommen ihm nahe, und der Weg zeigt jedem, was der andere ist.',
              template: side-by-side,
            }
          - {
              id: quest-fall,
              name: 'Verloren',
              at: 72,
              lane: outside,
              text: 'Es ist verloren, gestohlen oder nicht das, was sie dachten, und es sieht so aus, als hätte einer von beiden es verraten.',
            }
          - {
              id: quest-end,
              name: 'Gefunden',
              at: 93,
              lane: outside,
              text: 'Sie finden es, und was sie damit tun, entscheidet über die Welt und über die beiden.',
            }
      - id: curse
        label: 'Einen Fluch brechen'
        description: 'Auf einem Land, einem Volk oder einem von beiden.'
        example: 'Ein Fluch, der den Prinzen mit jedem Winter ein wenig mehr zu Stein werden lässt.'
        beats:
          - {
              id: quest-start,
              name: 'Der Fluch',
              at: 8,
              lane: outside,
              text: 'Wer verflucht ist, wie der Fluch wirkt, und der eine Weg, auf dem er brechen könnte.',
            }
          - {
              id: quest-rise,
              name: 'Näher am Bruch',
              at: 45,
              lane: outside,
              text: 'Ein erster Weg, ihn zu brechen, wirkt ein wenig und kostet mehr, als er sollte.',
              template: side-by-side,
            }
          - {
              id: quest-fall,
              name: 'Der Fluch breitet sich aus',
              at: 72,
              lane: outside,
              text: 'Der Fluch wächst, oder wendet sich gegen den, der ihn brechen will.',
            }
          - {
              id: quest-end,
              name: 'Der Bruch',
              at: 93,
              lane: outside,
              text: 'Der Fluch bricht oder wird bezahlt, und die Liebe ist der Schlüssel oder ein Teil des Preises.',
            }
      - id: war
        label: 'Einen Krieg gewinnen oder verhindern'
        description: 'Armeen, Höfe, ein Vertrag, und die beiden mittendrin.'
        example: 'Zwei Königreiche, einen Monat vom Krieg entfernt, und ein Vertrag, den nur die beiden besiegeln können.'
        beats:
          - {
              id: quest-start,
              name: 'Der Krieg naht',
              at: 8,
              lane: outside,
              text: 'Wer gegen wen kämpft, warum jetzt, und auf welcher Seite jeder von beiden steht.',
            }
          - {
              id: quest-rise,
              name: 'Eine gewonnene Schlacht',
              at: 45,
              lane: outside,
              text: 'Sie gewinnen etwas gemeinsam, und ihre Seiten werden aufmerksam.',
              template: side-by-side,
            }
          - {
              id: quest-fall,
              name: 'Die verlorene Schlacht',
              at: 72,
              lane: outside,
              text: 'Eine Schlacht geht verloren, und die Schuld fällt auf die beiden.',
            }
          - {
              id: quest-end,
              name: 'Die letzte Schlacht',
              at: 93,
              lane: outside,
              text: 'Der Krieg ist gewonnen, verhindert oder beendet, und wie, hängt davon ab, was sie füreinander sind.',
            }
      - id: trial
        label: 'Eine Prüfung überleben'
        description: 'Eine Schule, ein Turnier, eine Prüfung, die nicht alle überleben.'
        example: 'Ein Turnier der Magier, bei dem der Verlierer seine Magie verliert.'
        beats:
          - {
              id: quest-start,
              name: 'Die Prüfung beginnt',
              at: 8,
              lane: outside,
              text: 'Die Regeln, der Preis, und was Verlieren bedeutet, am ersten Tag ausgesprochen.',
            }
          - {
              id: quest-rise,
              name: 'Auf halber Strecke',
              at: 45,
              lane: outside,
              text: 'Sie überstehen eine Runde dank des anderen, und die anderen sehen es.',
              template: side-by-side,
            }
          - {
              id: quest-fall,
              name: 'Die Runde, die sie zerbricht',
              at: 72,
              lane: outside,
              text: 'Eine Runde bringt sie gegeneinander auf, oder nimmt jemanden, den sie lieben.',
            }
          - {
              id: quest-end,
              name: 'Die letzte Prüfung',
              at: 93,
              lane: outside,
              text: 'Die letzte Runde, und was jeder zu verlieren bereit ist, um den anderen zu behalten.',
            }
      - id: own
        label: 'Etwas anderes'
        example: 'Einen gestohlenen Gott über ein gefrorenes Meer bringen.'
        beats:
          - {
              id: quest-start,
              name: 'Die Quest beginnt',
              at: 8,
              lane: outside,
              text: 'Was die Quest ist, und warum diese beiden sie gemeinsam antreten müssen.',
            }
          - {
              id: quest-rise,
              name: 'Der Weg wird härter',
              at: 45,
              lane: outside,
              text: 'Die Quest wird schwieriger, und sie brauchen einander mehr.',
              template: side-by-side,
            }
          - {
              id: quest-fall,
              name: 'Alles geht schief',
              at: 72,
              lane: outside,
              text: 'Die Quest bricht zusammen, so wie die Romanze.',
            }
          - {
              id: quest-end,
              name: 'Das Ende des Wegs',
              at: 93,
              lane: outside,
              text: 'Die Quest endet, und die Liebesgeschichte entscheidet, wie.',
            }
  - id: quest-line
    step: quest
    type: text
    after: quest
    question: 'In einem Satz'
    placeholder: 'Der letzte Samen eines toten Waldes, bevor die Königin den Rest verbrennt.'
    into: note.quest
  - id: tropes
    step: tropes
    into: note.tropes
    type: tropes
    question: 'Tropes'
    why: 'Zwei oder drei reichen völlig. Jeder ist ein Versprechen an die Leser, und die Welt macht schon genug Lärm.'
  - id: heat
    step: heat
    into: note.tropes
    question: 'Spice'
    why: 'Romantasy-Leser nennen es Spice und achten darauf, bevor sie kaufen. Das legt fest, wie hoch die Spice-Linie auf der Kurve unten steigt.'
    default: closed
    choices:
      - {
          id: sweet,
          label: 'Zart',
          description: 'Höchstens Küsse, die Spannung liegt in Blicken, Schwüren und Beinahe-Momenten.',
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
              text: 'Sie wählen einander, und die Szene verändert, was sie füreinander und für ihre Seiten sind.',
              expect: 'Einvernehmen, Verlangen und die emotionale Wende in der körperlichen.',
              trap: 'Eine Szene, auf die die Quest verzichten könnte.',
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
              text: 'Sie wählen einander, und die Szene verändert, was sie füreinander und für ihre Seiten sind.',
              expect: 'Einvernehmen, Verlangen und die emotionale Wende in der körperlichen.',
              trap: 'Eine Szene, auf die die Quest verzichten könnte.',
              template: first-night,
            }
  - id: ending
    step: heat
    into: note.tropes
    question: 'Ende'
    why: 'Leser verlassen sich darauf, dass die Liebesgeschichte gut endet, oder auf dem Weg dorthin ist. Eine Reihe kann die Quest weiterführen.'
    choices:
      - id: hea
        label: 'Für immer glücklich'
        beats:
          - {
              id: epilogue,
              name: 'Epilog',
              at: 100,
              lane: romance,
              text: 'Ein Blick auf ihr späteres Leben, und auf die Welt, die sie geschaffen haben.',
              expect: 'Das gehaltene Versprechen: zusammen, und immer noch sie selbst.',
              template: epilogue,
              promise: true,
            }
      - {
          id: hfn,
          label: 'Glücklich fürs Erste',
          description: 'Am Ende zusammen, die Welt noch in Unruhe.',
        }
      - id: series
        label: 'Der erste Band einer Reihe'
        description: 'Die Quest geht im nächsten Band weiter, die Liebesgeschichte beendet diesen mit einem Versprechen oder einer Wunde.'
        beats:
          - {
              id: what-comes-next,
              name: 'Was als Nächstes kommt',
              at: 99,
              lane: outside,
              text: 'Die Quest ist vorerst gewonnen, und die letzte Seite zeigt, was sie geweckt hat.',
              expect: 'Ein Grund, den nächsten Band aufzuschlagen, mit den beiden noch auf den Beinen, zusammen oder auf eine Weise zerbrochen, die wehtut.',
              trap: 'Ein Cliffhanger, der das ganze Buch zunichtemacht.',
            }
  - id: pov
    step: shape
    question: 'Erzählperspektiven'
    why: 'Mit zwei Perspektiven sehen die Leser jede Seite der Welt und beiden beim Verlieben zu. Mit einer bleibt der andere ein Rätsel.'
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
