---
template: book
name: 'Thriller'
description: 'A clock running, an antagonist with a plan of their own, and stakes that rise every act.'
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
    title: 'The threat'
    description: 'The book in a line, and who is behind what is coming.'
    tip: 'Start with what the villain wants and what happens if they get it. The hero comes after: the one person who cannot look away.'
  - id: clock
    title: 'The clock'
    description: 'How long until it happens, and what is lost if it does.'
    tip: 'The reader should always know how much time is left. Say it on the page, then take some of it away.'
  - id: hero
    title: 'The hero'
    description: 'Who stands in the way, and who stands beside them.'
    tip: 'Give the hero the one skill this threat needs, and the one fear it will find.'
  - id: twist
    title: 'The twist'
    description: 'What the reader has wrong, and where the book shows it fairly.'
    tip: 'A twist is only as good as its clue. Plant it in plain sight, in a scene busy with something else.'
  - id: shape
    title: 'Points of view and length'
    tip: 'Short chapters keep the clock loud. End each one with less time, or less hope, than it began.'
ask:
  - id: premise
    step: threat
    type: text
    question: 'The story in a line'
    why: "It goes on the book's premise note: the line to come back to when a chapter loses its pace."
    placeholder: 'A hostage negotiator has until dawn to find the bomb her own brother built.'
    into: note.premise
  - id: villain
    step: threat
    type: name
    question: 'The villain'
    called: 'the villain'
    placeholder: 'The Clerk'
    into: cast.antagonist
  - id: villain-wants
    step: threat
    type: text
    question: 'What the villain wants'
    why: 'A villain who is right about something is twice as frightening. It goes on their page in the Notebook.'
    placeholder: 'To make the city pay for the fire it covered up.'
    into: cast.antagonist.wants
  - id: clock
    step: clock
    question: 'How long does the clock run?'
    why: 'It adds the four cards of the clock, on its own lane, each saying how much time is left. Drag them along the book below.'
    default: days
    choices:
      - id: hours
        label: 'Hours'
        description: 'One night, one day: the whole book in a breath.'
        example: 'By dawn, the hostages on the ferry start to die.'
        beats:
          - {
              id: clock-start,
              name: 'The clock starts',
              at: 14,
              lane: clock,
              template: the-clock,
              text: 'The deadline is set, out loud: what happens, and when, if no one stops it.',
              expect: 'A time the reader can count down with.',
              trap: 'A vague deadline. “Soon” is not a clock.',
              pivot: 'Let the villain set it, to the hero’s face.',
            }
          - {
              id: clock-half,
              name: 'Six hours left',
              at: 40,
              lane: clock,
              template: the-clock,
              text: 'Half the time is gone, and the hero is further away than at the start.',
              expect: 'The count, said again, and what the lost hours cost.',
              trap: 'Forgetting the clock for chapters. The reader should feel every hour.',
              pivot: 'Let a clock in the room say it, not a character.',
            }
          - {
              id: clock-late,
              name: 'One hour left',
              at: 64,
              lane: clock,
              template: the-clock,
              text: 'The deadline moves up: the time they counted on is gone.',
              expect: 'The clock jumps, and every plan has to change.',
              trap: 'A jump from nowhere. Let the villain, or the hero’s own mistake, cause it.',
              pivot: 'Make the hero’s last win the thing that moved it.',
            }
          - {
              id: clock-last,
              name: 'Minutes left',
              at: 88,
              lane: clock,
              template: the-clock,
              promise: true,
              text: 'The last minutes, close to real time.',
              expect: 'The countdown to the second, and the hero getting there with nothing to spare.',
              trap: 'Beating the clock with time left over.',
              pivot: 'Cut between the clock and the hero until the two meet.',
            }
      - id: days
        label: 'Days'
        description: 'A few days and nights, each one shorter than the last.'
        example: 'Seventy-two hours until the virus is released at the summit.'
        beats:
          - {
              id: clock-start,
              name: 'The clock starts',
              at: 14,
              lane: clock,
              template: the-clock,
              text: 'The deadline is set, out loud: what happens, and when, if no one stops it.',
              expect: 'A time the reader can count down with.',
              trap: 'A vague deadline. “Soon” is not a clock.',
              pivot: 'Let the villain set it, to the hero’s face.',
            }
          - {
              id: clock-half,
              name: 'Two days left',
              at: 40,
              lane: clock,
              template: the-clock,
              text: 'Half the time is gone, and the hero is further away than at the start.',
              expect: 'The count, said again, and what the lost day cost.',
              trap: 'Forgetting the clock for chapters. Start a chapter with the time.',
              pivot: 'Let a night pass on the page, and the hero not sleep.',
            }
          - {
              id: clock-late,
              name: 'The last day',
              at: 64,
              lane: clock,
              template: the-clock,
              text: 'The deadline moves up: the time they counted on is gone.',
              expect: 'The clock jumps, and every plan has to change.',
              trap: 'A jump from nowhere. Let the villain, or the hero’s own mistake, cause it.',
              pivot: 'Make the hero’s last win the thing that moved it.',
            }
          - {
              id: clock-last,
              name: 'The last hour',
              at: 88,
              lane: clock,
              template: the-clock,
              promise: true,
              text: 'The last hour, close to real time.',
              expect: 'The countdown to the minute, and the hero getting there with nothing to spare.',
              trap: 'Beating the clock with time left over.',
              pivot: 'Cut between the clock and the hero until the two meet.',
            }
      - id: weeks
        label: 'Weeks'
        description: 'A slower fuse: the trial, the election, the launch date.'
        example: 'The trial opens in three weeks, and the only witness is missing.'
        beats:
          - {
              id: clock-start,
              name: 'The clock starts',
              at: 14,
              lane: clock,
              template: the-clock,
              text: 'The deadline is set, out loud: what happens, and when, if no one stops it.',
              expect: 'A date the reader can count down to.',
              trap: 'A date so far off nobody feels it. Make the first week cost something.',
              pivot: 'Let the villain set it, to the hero’s face.',
            }
          - {
              id: clock-half,
              name: 'Two weeks left',
              at: 40,
              lane: clock,
              template: the-clock,
              text: 'Time is going, and the hero is further away than at the start.',
              expect: 'The date, said again, and what the lost week cost.',
              trap: 'Days that pass off the page with nothing lost.',
              pivot: 'Put the date somewhere the hero sees it every morning.',
            }
          - {
              id: clock-late,
              name: 'The last days',
              at: 64,
              lane: clock,
              template: the-clock,
              text: 'The deadline moves up: the time they counted on is gone.',
              expect: 'The clock jumps, and weeks become days.',
              trap: 'A jump from nowhere. Let the villain, or the hero’s own mistake, cause it.',
              pivot: 'Make the hero’s last win the thing that moved it.',
            }
          - {
              id: clock-last,
              name: 'The last day',
              at: 88,
              lane: clock,
              template: the-clock,
              promise: true,
              text: 'The last day, hour by hour.',
              expect: 'The slow fuse burning down to the hour, and the hero getting there with nothing to spare.',
              trap: 'Beating the clock with time left over.',
              pivot: 'Count the last day in hours, then in minutes.',
            }
  - id: deadline
    step: clock
    type: text
    after: clock
    question: 'The deadline in a line'
    placeholder: 'Seventy-two hours until the virus is released at the summit.'
    into: note.ticking-clock
  - id: stakes
    step: clock
    question: 'What is at stake?'
    why: 'It sets how high the stakes line climbs on the curve below, a step at each card of the clock.'
    default: many
    choices:
      - id: someone
        label: 'Someone they love'
        description: 'One life, and it is the hero’s to lose.'
        example: 'Her son, if the ransom is not paid by Sunday.'
      - id: many
        label: 'Many lives'
        description: 'A building, a city, a plane full of strangers.'
        example: 'Everyone on the metro during the morning rush.'
        beats:
          - {
              id: make-it-personal,
              name: 'Make it personal',
              at: 45,
              lane: hero,
              text: 'The threat reaches someone the hero loves: strangers are too many to feel.',
              trap: 'A hero who saves a city they never once look at.',
            }
      - id: everyone
        label: 'Everyone'
        description: 'A country, the world, the way things are.'
        example: 'The election, and with it the country.'
        beats:
          - {
              id: make-it-personal,
              name: 'Make it personal',
              at: 45,
              lane: hero,
              text: 'The threat reaches someone the hero loves: the world is too big to feel.',
              trap: 'Stakes so big they turn abstract. Show one face.',
            }
  - id: stakes-line
    step: clock
    type: text
    after: stakes
    question: 'In a line'
    placeholder: 'Everyone on the metro during the morning rush.'
    into: note.the-stakes
  - id: hero
    step: hero
    type: name
    question: 'The hero'
    called: 'the hero'
    placeholder: 'Ruth'
    into: cast.lead
  - id: hero-fears
    step: hero
    type: text
    question: 'What the hero fears most'
    why: 'The villain will find it. It goes on the hero’s page in the Notebook.'
    placeholder: 'Being too late, again.'
    into: cast.lead.fears
  - id: ally
    step: hero
    type: name
    question: 'Who helps them'
    called: 'the ally'
    placeholder: 'Sam'
    into: cast.ally
  - id: twist
    step: twist
    question: 'What is the twist?'
    why: 'Each adds two cards: the clue, planted early in plain sight, and the twist that pays it off.'
    choices:
      - id: open
        label: 'Let it find me'
        description: 'A clue and a twist to fill as the book tells you what they are.'
        beats:
          - {
              id: plant,
              name: 'The clue in plain sight',
              at: 30,
              lane: hero,
              text: 'Something the reader sees and does not weigh, in a scene busy with something else.',
              expect: 'Fair play: on a second reading, it was always there.',
              trap: 'A clue so loud the twist is guessed, or so hidden it feels like a cheat.',
            }
          - {
              id: twist,
              name: 'The twist',
              at: 70,
              lane: villain,
              template: the-twist,
              promise: true,
              text: 'What the hero, and the reader, had wrong all along.',
              expect: 'A turn that changes the past, not just the future.',
              trap: 'A twist the book never earned.',
              pivot: 'Reveal it through the clue, not through a confession.',
            }
      - id: ally
        label: 'The ally is the enemy'
        description: 'The one who helps is working for the other side.'
        beats:
          - {
              id: plant,
              name: 'A wrong note in {{cast.ally}}',
              at: 30,
              lane: hero,
              text: 'Something {{cast.ally}} says or knows that does not fit, shown and passed over.',
              expect: 'Fair play: on a second reading, it was always there.',
              trap: 'An ally who is too helpful, too soon. Readers have seen that one.',
            }
          - {
              id: twist,
              name: '{{cast.ally}} was with them',
              at: 70,
              lane: villain,
              template: the-twist,
              promise: true,
              text: 'The one the hero trusted has been feeding the other side.',
              expect: 'Every scene with {{cast.ally}} reads differently now.',
              trap: 'A traitor with no reason. Give them one the reader half agrees with.',
              pivot: 'Let the hero find out by trusting them one last time.',
            }
      - id: trap
        label: 'The win was the plan'
        description: 'The hero’s victory was what the villain wanted all along.'
        beats:
          - {
              id: plant,
              name: 'Too easy',
              at: 45,
              lane: hero,
              text: 'A step that goes better than it should, and the hero too relieved to ask why.',
              expect: 'Fair play: on a second reading, it was always there.',
              trap: 'Pointing at it. Let the relief hide it.',
            }
          - {
              id: twist,
              name: 'It was a trap',
              at: 70,
              lane: villain,
              template: the-twist,
              promise: true,
              text: 'The win was the villain’s plan: the hero did their work for them.',
              expect: 'The midpoint turned inside out.',
              trap: 'A villain who planned for everything. Leave them one thing they did not see.',
              pivot: 'Let the villain thank the hero.',
            }
      - id: wrong
        label: 'The wrong threat'
        description: 'The hero has been stopping the wrong thing.'
        beats:
          - {
              id: plant,
              name: 'The detail that does not fit',
              at: 30,
              lane: hero,
              text: 'A fact that fits no theory, set aside to deal with later.',
              expect: 'Fair play: on a second reading, it was always there.',
              trap: 'A detail no one could have read. It has to point somewhere.',
            }
          - {
              id: twist,
              name: 'The real target',
              at: 70,
              lane: villain,
              template: the-twist,
              promise: true,
              text: 'The threat was never where they were looking, and the clock was for something else.',
              expect: 'Everything the hero did was a step in the wrong direction, and it still mattered.',
              trap: 'Throwing the whole book away. Let the wrong chase have taught them something.',
              pivot: 'Let the set-aside detail be the key.',
            }
      - id: inside
        label: 'The hero is part of it'
        description: 'The threat goes back to something the hero did, or was.'
        beats:
          - {
              id: plant,
              name: 'An old name',
              at: 30,
              lane: hero,
              text: 'Something from the hero’s past turns up and is waved away.',
              expect: 'Fair play: on a second reading, it was always there.',
              trap: 'A past the reader has never heard of. Show it before it matters.',
            }
          - {
              id: twist,
              name: 'It was always about {{cast.lead}}',
              at: 70,
              lane: villain,
              template: the-twist,
              promise: true,
              text: 'The threat goes back to the hero: an old case, an old mistake, an old self.',
              expect: 'The villain’s plan was aimed at the hero from the first page.',
              trap: 'Making it about the hero and forgetting the stakes.',
              pivot: 'Let the villain tell the hero what they did, and be right.',
            }
  - id: pov
    step: shape
    question: 'Points of view'
    why: 'With the villain’s point of view, readers know what the hero does not, and dread it.'
    choices:
      - id: one
        label: 'One'
      - id: two
        label: 'Hero and antagonist'
        pov: [cast.lead, cast.antagonist]
        beats:
          - {
              id: villain-inside,
              name: 'Through {{cast.antagonist}}’s eyes',
              at: 30,
              lane: villain,
              pov: cast.antagonist,
              text: 'The plan from inside: what they want, and why it makes sense to them.',
              trap: 'A villain who explains the plan. Show one precise act, and what it costs them.',
            }
          - {
              id: villain-learns,
              name: '{{cast.antagonist}} learns about {{cast.lead}}',
              at: 42,
              lane: villain,
              pov: cast.antagonist,
              text: 'The other side finds out who is in the way, and changes the plan.',
              trap: 'A villain who only reacts. Let them make the better move.',
            }
          - {
              id: villain-ahead,
              name: '{{cast.antagonist}}, winning',
              at: 76,
              lane: villain,
              pov: cast.antagonist,
              text: 'The villain at the top, sure of the end, and the one thing they have not seen.',
              trap: 'Gloating. Let them be calm, and kind to someone.',
            }
      - id: several
        label: 'Several'
---
