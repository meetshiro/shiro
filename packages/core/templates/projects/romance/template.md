---
template: book
name: 'Romance'
description: 'Two leads with wounds of their own, the beats of a love story in four lanes, the tropes you play with, and the scenes readers wait for.'
genre: romance
start: beats
# What New chapter, New scene, New entry and New note offer in a romance (docs/templates/README.md,
# “Subtemplates”): the scenes readers wait for, the reaction after them, the romance lead and its
# eight archetypes for every lead the writer adds. A romance chapter is the default only with both
# points of view (the `pov` question).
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
    title: 'The story'
    description: 'The book in a line. You can change it as often as you like.'
    tip: 'Write it like a back-cover line: who, what they want, and what stands in the way. You will rewrite it ten times, and that is the point.'
  - id: leads
    title: 'The leads'
    description: 'Who falls in love, and what keeps each of them from it.'
    tip: 'The wound is the past; the lie is the rule they live by because of it. Make the love interest the one person who makes that rule impossible to keep.'
  - id: together
    title: 'What keeps them together'
    description: 'The outside plot that puts them in the same room, again and again.'
    tip: 'The best outside plots make them choose between winning and loving. If both could get what they want, there is no story.'
  - id: tropes
    title: 'Tropes'
    description: 'Each one adds the scenes its readers wait for, where they fall.'
    tip: 'Readers come for the trope and stay for what you do with it. Keep what they expect, then use the Make it yours line to surprise them anyway.'
  - id: heat
    title: 'Heat and ending'
    description: 'How much is on the page, and how it ends.'
    tip: 'Heat follows trust. Let the first kiss cost something, and the first night change something.'
  - id: shape
    title: 'Points of view and length'
    tip: "Switching points of view by chapter is the genre's rhythm. End each chapter on a reason to want the other side."
ask:
  - id: premise
    step: story
    type: text
    question: 'The story in a line'
    why: "It goes on the book's premise note: the line to come back to when a scene loses its way."
    placeholder: 'A wedding baker fakes a romance with the grumpy rival next door to save her shop.'
    into: note.premise
  - id: lead-1
    step: leads
    type: name
    question: 'Lead one'
    called: 'lead one'
    placeholder: 'Nell'
    into: cast.lead-1
  - id: lead-1-type
    step: leads
    question: 'Lead one is'
    choices:
      - { id: open, label: 'Let them surprise me' }
      - {
          id: grumpy,
          label: 'Grumpy',
          description: 'Closed, blunt, soft for one person only.',
          variant: { cast.lead-1: lead-grumpy },
        }
      - {
          id: sunshine,
          label: 'Sunshine',
          description: 'Warm, open, hiding a hurt behind the light.',
          variant: { cast.lead-1: lead-sunshine },
        }
      - {
          id: rogue,
          label: 'Rogue',
          description: 'Charming, careless, never stays.',
          variant: { cast.lead-1: lead-rogue },
        }
      - {
          id: wallflower,
          label: 'Wallflower',
          description: 'Overlooked, quietly sharp, rarely chosen.',
          variant: { cast.lead-1: lead-wallflower },
        }
      - {
          id: golden-retriever,
          label: 'Golden retriever',
          description: 'Loyal, eager, all heart on the sleeve.',
          variant: { cast.lead-1: lead-golden-retriever },
        }
      - {
          id: ice-cold,
          label: 'Ice cold',
          description: 'Controlled, distant, burned before.',
          variant: { cast.lead-1: lead-ice-cold },
        }
      - {
          id: protector,
          label: 'Protector',
          description: 'Takes care of everyone but themselves.',
          variant: { cast.lead-1: lead-protector },
        }
      - {
          id: overachiever,
          label: 'Overachiever',
          description: 'Ambitious, organised, love is not on the plan.',
          variant: { cast.lead-1: lead-overachiever },
        }
  - id: lead-1-wound
    step: leads
    type: text
    question: 'What keeps them from love?'
    placeholder: 'Left at the altar, she stopped believing in big gestures.'
    into: cast.lead-1.wound
  - id: lead-1-lie
    step: leads
    type: text
    question: 'The lie it taught them'
    placeholder: 'Big gestures are lies. Better to expect nothing.'
    into: cast.lead-1.lie
  - id: lead-2
    step: leads
    type: name
    question: 'Lead two'
    called: 'lead two'
    placeholder: 'Theo'
    into: cast.lead-2
  - id: lead-2-type
    step: leads
    question: 'Lead two is'
    choices:
      - { id: open, label: 'Let them surprise me' }
      - {
          id: grumpy,
          label: 'Grumpy',
          description: 'Closed, blunt, soft for one person only.',
          variant: { cast.lead-2: lead-grumpy },
        }
      - {
          id: sunshine,
          label: 'Sunshine',
          description: 'Warm, open, hiding a hurt behind the light.',
          variant: { cast.lead-2: lead-sunshine },
        }
      - {
          id: rogue,
          label: 'Rogue',
          description: 'Charming, careless, never stays.',
          variant: { cast.lead-2: lead-rogue },
        }
      - {
          id: wallflower,
          label: 'Wallflower',
          description: 'Overlooked, quietly sharp, rarely chosen.',
          variant: { cast.lead-2: lead-wallflower },
        }
      - {
          id: golden-retriever,
          label: 'Golden retriever',
          description: 'Loyal, eager, all heart on the sleeve.',
          variant: { cast.lead-2: lead-golden-retriever },
        }
      - {
          id: ice-cold,
          label: 'Ice cold',
          description: 'Controlled, distant, burned before.',
          variant: { cast.lead-2: lead-ice-cold },
        }
      - {
          id: protector,
          label: 'Protector',
          description: 'Takes care of everyone but themselves.',
          variant: { cast.lead-2: lead-protector },
        }
      - {
          id: overachiever,
          label: 'Overachiever',
          description: 'Ambitious, organised, love is not on the plan.',
          variant: { cast.lead-2: lead-overachiever },
        }
  - id: lead-2-wound
    step: leads
    type: text
    question: 'What keeps them from love?'
    placeholder: 'The one who stayed home when everyone left.'
    into: cast.lead-2.wound
  - id: lead-2-lie
    step: leads
    type: text
    question: 'The lie it taught them'
    placeholder: 'People leave. Count only on yourself.'
    into: cast.lead-2.lie
  - id: together
    step: together
    question: 'What keeps them in the same room?'
    why: "Readers forgive a lot, but not two people who could just walk away. It adds four cards on the outside plot's lane, so it breaks when the romance does."
    choices:
      - id: competition
        label: 'A competition'
        description: 'A contest, a race, a prize only one can win.'
        example: 'A bakery contest neither of them can afford to lose.'
        beats:
          - {
              id: outside-start,
              name: 'The contest is announced',
              at: 8,
              lane: outside,
              text: 'The prize, the rules, and why each of them needs to win.',
            }
          - {
              id: outside-rise,
              name: 'Neck and neck',
              at: 45,
              lane: outside,
              text: 'They are winning, together or against each other, and the stakes go up.',
            }
          - {
              id: outside-fall,
              name: 'Sabotage',
              at: 72,
              lane: outside,
              text: 'The contest turns against them, and it looks like one betrayed the other.',
            }
          - {
              id: outside-end,
              name: 'The final',
              at: 93,
              lane: outside,
              text: 'The contest ends, and what they choose matters more than who wins.',
            }
      - id: project
        label: 'A project'
        description: 'Work they have to finish together: a renovation, a case, a wedding.'
        example: 'Restoring the old lighthouse before the town sells it.'
        beats:
          - {
              id: outside-start,
              name: 'The job lands',
              at: 8,
              lane: outside,
              text: 'The project, its deadline, and why neither can walk away.',
            }
          - {
              id: outside-rise,
              name: 'It starts to work',
              at: 45,
              lane: outside,
              text: 'The project works because they do, and that scares them.',
            }
          - {
              id: outside-fall,
              name: 'It falls apart',
              at: 72,
              lane: outside,
              text: 'The project breaks, and each blames the other.',
            }
          - {
              id: outside-end,
              name: 'Delivered',
              at: 93,
              lane: outside,
              text: 'The project is done, and it shows what they built together.',
            }
      - id: journey
        label: 'A journey'
        description: 'A road trip, a trek, a voyage with nowhere to hide.'
        example: 'Driving her late aunt’s ashes across the country in one borrowed van.'
        beats:
          - {
              id: outside-start,
              name: 'The road ahead',
              at: 8,
              lane: outside,
              text: 'Where they must go, and why they must go together.',
            }
          - {
              id: outside-rise,
              name: 'Halfway there',
              at: 45,
              lane: outside,
              text: 'The journey opens them up, far from their lives.',
            }
          - {
              id: outside-fall,
              name: 'Stranded',
              at: 72,
              lane: outside,
              text: 'The journey stops, and so does everything between them.',
            }
          - {
              id: outside-end,
              name: 'Arrival',
              at: 93,
              lane: outside,
              text: 'They arrive, changed, and the end of the road asks a question.',
            }
      - id: secret
        label: 'A secret'
        description: 'Something hidden that one of them, or both, must keep or find.'
        example: 'He knows who wrote the letters that ruined her family.'
        beats:
          - {
              id: outside-start,
              name: 'The secret',
              at: 8,
              lane: outside,
              text: 'What is hidden, and who stands to lose if it comes out.',
            }
          - {
              id: outside-rise,
              name: 'Closer to the truth',
              at: 45,
              lane: outside,
              text: 'They get close to the secret, and to each other.',
            }
          - {
              id: outside-fall,
              name: 'Exposed',
              at: 72,
              lane: outside,
              text: 'The secret comes out at the worst moment.',
            }
          - {
              id: outside-end,
              name: 'What the truth costs',
              at: 93,
              lane: outside,
              text: 'The truth is paid for, and love is part of the price or the prize.',
            }
      - id: own
        label: 'Something else'
        example: 'Snowed in at the same inn for the whole of December.'
        beats:
          - {
              id: outside-start,
              name: 'The outside plot begins',
              at: 8,
              lane: outside,
              text: 'What throws them together, and why neither can leave.',
            }
          - {
              id: outside-rise,
              name: 'The stakes rise',
              at: 45,
              lane: outside,
              text: 'The outside plot gets harder, and they need each other more.',
            }
          - {
              id: outside-fall,
              name: 'It all goes wrong',
              at: 72,
              lane: outside,
              text: 'The outside plot collapses as the romance does.',
            }
          - {
              id: outside-end,
              name: 'It resolves',
              at: 93,
              lane: outside,
              text: 'The outside plot ends, and the love story decides how.',
            }
  - id: outside
    step: together
    type: text
    after: together
    question: 'In a line'
    placeholder: 'A bakery contest neither of them can afford to lose.'
    into: note.outside-plot
  - id: tropes
    step: tropes
    into: note.tropes
    type: tropes
    question: 'Tropes'
    why: 'Two or three is plenty. Each one is a promise to the reader, and too many blur the book.'
  - id: heat
    step: heat
    into: note.tropes
    question: 'Heat'
    why: 'It sets how high the heat line rises on the curve below, and tells readers what to expect from the first page.'
    default: closed
    choices:
      - {
          id: sweet,
          label: 'Sweet',
          description: 'Kisses at most; the tension is all in looks and words.',
        }
      - {
          id: closed,
          label: 'Closed door',
          description: 'Desire on the page, the door closes on the rest.',
        }
      - id: open
        label: 'Open door'
        description: 'Love scenes on the page, written for feeling.'
        beats:
          - {
              id: first-night,
              name: 'First night',
              at: 55,
              lane: romance,
              text: 'They choose each other, and the scene is about what it changes.',
              expect: 'Consent, desire, and the emotional turn inside the physical one.',
              trap: 'A scene that could be cut without changing the story.',
              template: first-night,
            }
      - id: explicit
        label: 'Explicit'
        description: 'Nothing behind the door; every scene still moves the story.'
        beats:
          - {
              id: first-night,
              name: 'First night',
              at: 55,
              lane: romance,
              text: 'They choose each other, and the scene is about what it changes.',
              expect: 'Consent, desire, and the emotional turn inside the physical one.',
              trap: 'A scene that could be cut without changing the story.',
              template: first-night,
            }
  - id: ending
    step: heat
    into: note.tropes
    question: 'Ending'
    why: 'Romance readers count on them being together at the end. Happy for now leaves room for a series.'
    choices:
      - id: hea
        label: 'Happily ever after'
        beats:
          - {
              id: epilogue,
              name: 'Epilogue',
              at: 100,
              lane: romance,
              text: 'A glimpse of their life later, proof that it lasts.',
              expect: 'The promise kept: together, and still themselves.',
              template: epilogue,
              promise: true,
            }
      - {
          id: hfn,
          label: 'Happy for now',
          description: 'Together at the end, the future still open.',
        }
  - id: pov
    step: shape
    question: 'Points of view'
    why: 'Two points of view let readers watch each of them fall. One keeps the other a mystery.'
    default: two
    choices:
      - id: one
        label: 'One'
      - id: two
        label: 'Both leads, taking turns'
        pov: [cast.lead-1, cast.lead-2]
        subtemplates: { chapters: [romance-chapter] }
        defaults: { chapter: romance-chapter }
      - id: several
        label: 'Several'
---
