---
template: book
name: 'Horror'
description: 'Dread before the monster: the rules of the threat, escalation in every act, and the wrong detail.'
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
    title: 'The rules'
    description: 'What haunts the book, who it haunts, and what it can and cannot do.'
    tip: 'Write the rules before the first scare, and keep them. Fear comes from the rules the reader half knows; dread from the one they have not learned yet.'
  - id: wrong
    title: 'The first wrong thing'
    description: 'Where the wrong begins, small enough to explain away.'
    tip: 'Make it so small a sensible person would ignore it. The reader will not.'
  - id: dread
    title: 'Dread'
    description: 'How the fear builds, and how long the monster stays out of sight.'
    tip: 'Every page the monster stays unseen, the reader builds it for you, and builds it worse. Show it late, and show less than they expect.'
  - id: reveal
    title: 'The reveal'
    description: 'What is behind it, and the clue that points there first.'
    tip: 'The reveal should explain the rules, not explain the fear away. Leave one thing no one can account for.'
  - id: ending
    title: 'Ending and length'
    tip: 'Horror readers forgive a dark ending, never a cheap one. Whatever survives should have paid for it.'
ask:
  - id: premise
    step: rules
    type: text
    question: 'The story in a line'
    why: "It goes on the book's premise note: the line to come back to when a scene forgets to frighten."
    placeholder: 'A night nurse takes a job in a house where every clock stops at the same minute.'
    into: note.premise
  - id: lead
    step: rules
    type: name
    question: 'Who it happens to'
    called: 'the lead'
    placeholder: 'Ada'
    into: cast.lead
  - id: threat
    step: rules
    type: name
    question: 'What haunts them'
    called: 'the threat'
    placeholder: 'The Lodger'
    into: cast.threat
  - id: rules
    step: rules
    type: text
    question: 'What it can and cannot do'
    why: 'It goes on The rules note. Readers forgive a monster anything except breaking its own rules.'
    placeholder: 'It can only come in where it has been invited, and it remembers every invitation.'
    into: note.threat-rules
  - id: wrong
    step: wrong
    question: 'Where does the wrong begin?'
    why: 'It sets the first wrong thing’s card, and the kind of horror the book is.'
    choices:
      - id: place
        label: 'In the place'
        description: 'A house, a road, a town: something in it has moved.'
        beats:
          - {
              id: first-wrong-thing,
              name: 'The first wrong thing',
              at: 5,
              lane: threat,
              template: the-first-wrong-thing,
              promise: true,
              text: 'Something in the place is wrong: moved, open, there when it was not.',
              expect: 'Unease before fear: something small, felt, and explained away.',
              trap: 'A door that slams. Too loud, too soon.',
              pivot: 'Let them put it right, and find it wrong again the next day.',
            }
      - id: someone
        label: 'In someone'
        description: 'Someone they love says or does a thing they never would.'
        beats:
          - {
              id: first-wrong-thing,
              name: 'The first wrong thing',
              at: 5,
              lane: threat,
              template: the-first-wrong-thing,
              promise: true,
              text: 'Someone close does a thing they would never do, and does not remember it.',
              expect: 'Unease before fear: something small, felt, and explained away.',
              trap: 'Someone obviously possessed. Keep it deniable.',
              pivot: 'Make it something kind, done wrong.',
            }
      - id: world
        label: 'In the world'
        description: 'The animals, the weather, the news: everything a little off at once.'
        beats:
          - {
              id: first-wrong-thing,
              name: 'The first wrong thing',
              at: 5,
              lane: threat,
              template: the-first-wrong-thing,
              promise: true,
              text: 'Everything is a little off at once: the birds, the tide, the people next door.',
              expect: 'Unease before fear: something small, felt, and explained away.',
              trap: 'Saying the world has changed. Show the one thing nobody else mentions.',
              pivot: 'Let a child or an animal notice first.',
            }
      - id: mind
        label: 'In them'
        description: 'Lost time, a memory that does not fit: they cannot trust themselves.'
        beats:
          - {
              id: first-wrong-thing,
              name: 'The first wrong thing',
              at: 5,
              lane: threat,
              template: the-first-wrong-thing,
              promise: true,
              text: 'A gap in their own day: lost time, or a memory that does not fit.',
              expect: 'Unease before fear: something small, felt, and explained away.',
              trap: 'Telling us they cannot be trusted. Show the gap and let the reader doubt with them.',
              pivot: 'Let someone else remember it differently.',
            }
  - id: dread
    step: dread
    question: 'How does the dread build?'
    why: 'It sets how high the dread line climbs on the curve below, and when the monster is seen. Drag it later: the longer it stays out of sight, the worse it is.'
    default: creeping
    choices:
      - id: quiet
        label: 'Quiet'
        description: 'Unease and doubt; the threat may never be seen in full.'
        moves: { monster-seen: 86 }
      - id: creeping
        label: 'Creeping'
        description: 'A slow build, then the horror lands, and keeps landing.'
      - id: relentless
        label: 'Relentless'
        description: 'Fear from the first chapters, and bodies on the page.'
        moves: { monster-seen: 60 }
        beats:
          - {
              id: first-death,
              name: 'The first death',
              at: 33,
              lane: threat,
              text: 'Someone dies, and the threat is real.',
              expect: 'Proof, early, that no one is safe.',
              trap: 'The death of someone the reader never met. Take someone they were starting to like.',
              pivot: 'Let it happen in daylight.',
            }
  - id: reveal
    step: reveal
    question: 'What is behind it?'
    why: 'It adds two cards on the lane of what came before: a trace planted early, and the reveal that pays it off.'
    choices:
      - id: past
        label: 'Something done long ago'
        description: 'A crime, a burial, a promise broken, in this place.'
        beats:
          - {
              id: trace,
              name: 'A trace of what happened',
              at: 35,
              lane: past,
              text: 'A photograph, a grave, a name scratched out: the past shows through, and no one asks.',
              trap: 'A clue that explains itself. Let it mean nothing yet.',
            }
          - {
              id: the-reveal,
              beat: 'Plot point two',
              name: 'What happened here',
              at: 75,
              lane: past,
              promise: true,
              text: 'The old crime comes out, and the rules make sense at last.',
              expect: 'The truth that explains the rules, and makes it worse.',
              trap: 'Explaining the fear away. Answer why, and leave what.',
              pivot: 'Let them find it in their own handwriting, or their own family.',
            }
      - id: them
        label: 'Something they did'
        description: 'The lead brought it with them, and has been hiding it.'
        beats:
          - {
              id: trace,
              name: 'What they will not talk about',
              at: 35,
              lane: past,
              text: 'The lead changes the subject, and the reader notices.',
              trap: 'Hiding it from the reader with a trick. Hide it the way the lead does.',
            }
          - {
              id: the-reveal,
              beat: 'Plot point two',
              name: 'What they did',
              at: 75,
              lane: past,
              promise: true,
              text: 'The lead’s secret comes out: they brought it here.',
              expect: 'The truth that explains the rules, and makes it worse.',
              trap: 'A secret that turns the lead into someone else. It should be the person we knew, seen whole.',
              pivot: 'Let the threat be the one who tells it.',
            }
      - id: chosen
        label: 'They were chosen'
        description: 'It wanted them from the start, for a reason they will hate.'
        beats:
          - {
              id: trace,
              name: 'Why them',
              at: 35,
              lane: past,
              text: 'A sign that it came for them in particular, read as chance.',
              trap: 'Prophecy. Keep it small and human: a name, a date, a likeness.',
            }
          - {
              id: the-reveal,
              beat: 'Plot point two',
              name: 'Why it came for them',
              at: 75,
              lane: past,
              promise: true,
              text: 'They learn what it wanted from the start, and hate the reason.',
              expect: 'The truth that explains the rules, and makes it worse.',
              trap: 'A reason that makes them special. Make it make them guilty, or merely unlucky.',
              pivot: 'Let the reason be something they love.',
            }
      - id: none
        label: 'Nothing explains it'
        description: 'No reason and no cure: the horror of what makes no sense.'
        beats:
          - {
              id: trace,
              name: 'A theory',
              at: 35,
              lane: past,
              text: 'Someone offers an explanation, and it almost fits.',
              trap: 'A theory the reader rejects at once. It should be the one they wanted.',
            }
          - {
              id: the-reveal,
              beat: 'Plot point two',
              name: 'No answer',
              at: 75,
              lane: past,
              text: 'The explanation fails: it cannot be understood, only survived.',
              expect: 'The floor taken away: the one thing they could hold on to was wrong.',
              trap: 'A shrug. The lack of an answer has to cost them something.',
              pivot: 'Let the theory work once, and then never again.',
            }
  - id: ending
    step: ending
    question: 'How does it end?'
    why: 'It sets the last card, and whether the book leaves one more wrong thing on its last page.'
    default: sting
    choices:
      - id: survive
        label: 'They get out'
        description: 'It is over, and they are not who they were.'
        beats:
          - {
              id: daylight,
              beat: 'Resolution',
              name: 'Daylight',
              at: 97,
              lane: lead,
              text: 'What is left of them, and of the place, when it is over.',
              expect: 'Relief, and the cost counted.',
              trap: 'A reset. They cannot be who they were on the first page.',
            }
      - id: sting
        label: 'It is not over'
        description: 'They get out, and the last page says otherwise.'
        beats:
          - {
              id: daylight,
              beat: 'Resolution',
              name: 'Daylight',
              at: 97,
              lane: lead,
              text: 'What is left of them, and of the place, when it seems to be over.',
              expect: 'Relief, and the cost counted.',
              trap: 'A reset. They cannot be who they were on the first page.',
            }
          - {
              id: last-wrong-thing,
              name: 'One more wrong thing',
              at: 99,
              lane: threat,
              promise: true,
              text: 'A last small wrong thing: it is not over.',
              expect: 'The sting readers wait for, an echo of the first wrong thing.',
              trap: 'A sting that undoes the ending for a cheap shock. It should mean something.',
            }
      - id: lost
        label: 'It wins'
        description: 'No one gets out, or no one gets out whole.'
        beats:
          - {
              id: daylight,
              beat: 'Resolution',
              name: 'What it leaves',
              at: 97,
              lane: threat,
              text: 'It has what it wanted, and the reader sees the price.',
              expect: 'An ending as dark as the book promised, and no darker.',
              trap: 'Despair with no meaning. Let the loss show what it was all about.',
            }
---
