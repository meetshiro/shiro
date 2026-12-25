---
template: book
name: 'Romantasy'
description: 'A love story braided with a quest: two leads on the wrong sides of a world, magic with a price, the tropes you play with, and the romance and the quest in lanes side by side.'
genre: romantasy
start: beats
# The romance's scenes, the reaction after them, and what the quest needs: a bargain, a fight side
# by side, the price of magic paid, a betrayal. The romance lead and its archetypes for every lead
# the writer adds; Magic and Faction come from this template's own entries/ and kinds/.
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
    title: 'The leads'
    description: 'Who falls in love, and what keeps each of them from it.'
    tip: 'In a romantasy the wound is often the world’s doing: a war, a loss, a power nobody asked for. Let the world make the lie believable, and the other lead make it impossible to keep.'
  - id: apart
    title: 'What stands between them'
    description: 'What the world says about the two of them together.'
    tip: 'Make the obstacle the world’s, not a misunderstanding: sides, a bond, an order, a nature. When the romance wins, the world should change a little.'
  - id: world
    title: 'The world and its magic'
    description: 'The rule magic follows, and the price it takes.'
    tip: 'Readers forgive any rule the book keeps. Show the price early, on someone who does not matter yet, so it hurts later on someone who does.'
  - id: quest
    title: 'The quest'
    description: 'What they must do out in the world, and why it takes both of them.'
    tip: 'Braid the two threads: every turn of the quest should turn the romance too. When one of them goes quiet for three chapters, readers notice.'
  - id: tropes
    title: 'Tropes'
    description: 'Each one adds the scenes its readers wait for, where they fall.'
    tip: 'Romantasy readers choose books by their tropes. Keep the promise, then let the world bend it: forced proximity on a quest is not forced proximity in a flat.'
  - id: heat
    title: 'Heat and ending'
    description: 'How much is on the page, and where the book leaves them.'
    tip: 'Readers check the heat before they buy. A series can leave the war open at the end of a book; it rarely gets away with leaving the love story nowhere.'
  - id: shape
    title: 'Points of view and length'
    tip: 'Two points of view let readers live in both of their worlds. End each chapter on a reason to want the other side.'
ask:
  - id: lead-1
    step: leads
    type: name
    question: 'Lead one'
    called: 'lead one'
    placeholder: 'Isolde'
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
          description: 'Ambitious, driven, love is not on the plan.',
          variant: { cast.lead-1: lead-overachiever },
        }
  - id: lead-1-wound
    step: leads
    type: text
    question: 'What keeps them from love?'
    placeholder: 'The only one of her village who came back from the war.'
    into: cast.lead-1.wound
  - id: lead-1-lie
    step: leads
    type: text
    question: 'The lie it taught them'
    placeholder: 'I have to be worth the ones who died.'
    into: cast.lead-1.lie
  - id: lead-2
    step: leads
    type: name
    question: 'Lead two'
    called: 'lead two'
    placeholder: 'Cael'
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
          description: 'Ambitious, driven, love is not on the plan.',
          variant: { cast.lead-2: lead-overachiever },
        }
  - id: lead-2-wound
    step: leads
    type: text
    question: 'What keeps them from love?'
    placeholder: 'Lost control of his power once, and someone died.'
    into: cast.lead-2.wound
  - id: lead-2-lie
    step: leads
    type: text
    question: 'The lie it taught them'
    placeholder: 'If I feel too much, people burn.'
    into: cast.lead-2.lie
  - id: apart
    step: apart
    question: 'What stands between them?'
    why: 'The romance needs a no that comes from the world, not from a talk they could have. Each answer adds the cards where the world says it.'
    choices:
      - id: sides
        label: 'Opposite sides'
        description: 'Two courts, two kingdoms, a war between them.'
        cast:
          - { name: 'The other side', template: faction, slot: cast.faction-2 }
        beats:
          - {
              id: whose-side,
              name: 'Whose side',
              at: 20,
              lane: outside,
              text: 'Each learns which side the other serves, and what that side has done to theirs.',
              trap: 'Sides with no history. Give each a grievance the reader can believe.',
            }
          - {
              id: choosing-a-side,
              name: 'Choosing a side',
              at: 82,
              lane: romance,
              text: 'One of them has to choose between their own side and the other, and the choice costs a home.',
            }
      - id: bond
        label: 'A bond or a bargain'
        description: 'Magic or a deal ties them together before they choose each other.'
        beats:
          - {
              id: the-bargain,
              name: 'The bargain',
              at: 24,
              lane: romance,
              text: 'The deal or the bond that ties them, and the clause one of them will regret.',
              expect: 'Terms said out loud, and a loophole the reader sees before they do.',
              trap: 'A bond that does all the work. They still have to choose each other.',
              template: the-bargain,
              promise: true,
            }
          - {
              id: the-bond-pulls,
              name: 'The bond pulls',
              at: 62,
              lane: romance,
              text: 'The bond makes one feel what the other hides, or forces a choice neither wants.',
            }
      - id: hunt
        label: 'One hunts the other'
        description: 'An assassin, a captor, a hunter sent for the one they will love.'
        beats:
          - {
              id: the-order,
              name: 'The order',
              at: 6,
              lane: outside,
              text: 'Who sends one of them after the other, and what failing will cost.',
            }
          - {
              id: the-order-comes-due,
              name: 'The order comes due',
              at: 72,
              lane: outside,
              text: 'Those who gave the order want it done now, and the one who carries it has to choose.',
              trap: 'An order dropped once they fall in love. It should get louder.',
            }
      - id: nature
        label: 'What one of them is'
        description: 'A power, a bloodline, a creature the world hunts or forbids.'
        beats:
          - {
              id: what-they-are,
              name: 'What they are',
              at: 58,
              lane: romance,
              text: 'The other learns what one of them truly is, and what the world does to their kind.',
              expect: 'The truth out, and the choice to stay anyway, or not yet.',
              promise: true,
            }
      - id: own
        label: 'Something else'
  - id: magic-rule
    step: world
    type: text
    question: 'What can magic do, and who can use it?'
    why: 'It goes on the Magic entry. The rule is what lets readers fear for the leads, because they know what can and cannot save them.'
    placeholder: 'Only the bonded can touch the old fire, and only through each other.'
    into: cast.magic.rule
  - id: magic-price
    step: world
    type: text
    question: 'What does it cost?'
    why: 'A grand gesture is grand because of the price. Readers have to know it before someone pays it for love.'
    placeholder: 'Every spell takes a memory, and no one chooses which.'
    into: cast.magic.costs
  - id: languages
    step: world
    question: 'Invented languages'
    choices:
      - id: none
        label: 'Not for now'
      - id: some
        label: 'Some of their own'
        extensions: [languages]
  - id: quest
    step: quest
    question: 'What is the quest?'
    why: 'It adds four cards on the quest’s lane, so the quest breaks when the romance does, and ends where it ends.'
    choices:
      - id: find
        label: 'Something to find'
        description: 'A relic, a cure, a lost heir, before someone else does.'
        example: 'The last seed of a dead forest, before the queen burns the rest.'
        beats:
          - {
              id: quest-start,
              name: 'The quest is set',
              at: 8,
              lane: outside,
              text: 'What must be found, who else wants it, and why these two are sent.',
            }
          - {
              id: quest-rise,
              name: 'On the trail',
              at: 45,
              lane: outside,
              text: 'They get close to it, and the road shows each of them what the other is.',
              template: side-by-side,
            }
          - {
              id: quest-fall,
              name: 'Lost',
              at: 72,
              lane: outside,
              text: 'It is lost, taken or not what they thought, and it looks like one of them gave it away.',
            }
          - {
              id: quest-end,
              name: 'Found',
              at: 93,
              lane: outside,
              text: 'They find it, and what they do with it decides the world and the two of them.',
            }
      - id: curse
        label: 'A curse to break'
        description: 'On a land, a people, or one of them.'
        example: 'A curse that turns the prince to stone a little more each winter.'
        beats:
          - {
              id: quest-start,
              name: 'The curse',
              at: 8,
              lane: outside,
              text: 'Who is cursed, how it works, and the one way it might break.',
            }
          - {
              id: quest-rise,
              name: 'Closer to breaking it',
              at: 45,
              lane: outside,
              text: 'A first way to break it works, a little, and costs more than it should.',
              template: side-by-side,
            }
          - {
              id: quest-fall,
              name: 'The curse spreads',
              at: 72,
              lane: outside,
              text: 'The curse grows, or turns on the one trying to break it.',
            }
          - {
              id: quest-end,
              name: 'Breaking it',
              at: 93,
              lane: outside,
              text: 'The curse breaks or is paid for, and love is the key or part of the price.',
            }
      - id: war
        label: 'A war to win or stop'
        description: 'Armies, courts, a treaty, and the two of them in the middle.'
        example: 'Two kingdoms a month from war, and a treaty only the two of them can seal.'
        beats:
          - {
              id: quest-start,
              name: 'War is coming',
              at: 8,
              lane: outside,
              text: 'Who fights whom, why now, and which side each of them is on.',
            }
          - {
              id: quest-rise,
              name: 'A battle won',
              at: 45,
              lane: outside,
              text: 'They win something together, and their sides start to notice.',
              template: side-by-side,
            }
          - {
              id: quest-fall,
              name: 'The battle lost',
              at: 72,
              lane: outside,
              text: 'A battle is lost, and the blame lands on the two of them.',
            }
          - {
              id: quest-end,
              name: 'The last battle',
              at: 93,
              lane: outside,
              text: 'The war is won, stopped or ended, and how depends on what they are to each other.',
            }
      - id: trial
        label: 'A trial to survive'
        description: 'A school, a tournament, a test that not everyone survives.'
        example: 'A tournament of mages where the loser forfeits their magic.'
        beats:
          - {
              id: quest-start,
              name: 'The trial begins',
              at: 8,
              lane: outside,
              text: 'The rules, the prize, and what losing means, said on the first day.',
            }
          - {
              id: quest-rise,
              name: 'Halfway through',
              at: 45,
              lane: outside,
              text: 'They survive a round because of each other, and the others see it.',
              template: side-by-side,
            }
          - {
              id: quest-fall,
              name: 'The round that breaks them',
              at: 72,
              lane: outside,
              text: 'A round turns them against each other, or takes someone they love.',
            }
          - {
              id: quest-end,
              name: 'The final trial',
              at: 93,
              lane: outside,
              text: 'The last round, and what each is willing to lose to keep the other.',
            }
      - id: own
        label: 'Something else'
        example: 'Taking a stolen god across a frozen sea.'
        beats:
          - {
              id: quest-start,
              name: 'The quest begins',
              at: 8,
              lane: outside,
              text: 'What the quest is, and why these two must take it together.',
            }
          - {
              id: quest-rise,
              name: 'The road gets harder',
              at: 45,
              lane: outside,
              text: 'The quest gets harder, and they need each other more.',
              template: side-by-side,
            }
          - {
              id: quest-fall,
              name: 'It all goes wrong',
              at: 72,
              lane: outside,
              text: 'The quest collapses as the romance does.',
            }
          - {
              id: quest-end,
              name: 'The end of the road',
              at: 93,
              lane: outside,
              text: 'The quest ends, and the love story decides how.',
            }
  - id: quest-line
    step: quest
    type: text
    after: quest
    question: 'In a line'
    placeholder: 'The last seed of a dead forest, before the queen burns the rest.'
    into: note.quest
  - id: tropes
    step: tropes
    into: note.tropes
    type: tropes
    question: 'Tropes'
    why: 'Two or three is plenty. Each one is a promise to the reader, and the world already makes a lot of noise.'
  - id: heat
    step: heat
    into: note.tropes
    question: 'Heat'
    why: 'Romantasy readers call it spice, and look for it before they buy. It sets how high the heat line rises on the curve below.'
    default: closed
    choices:
      - {
          id: sweet,
          label: 'Sweet',
          description: 'Kisses at most; the tension is in looks, oaths and near misses.',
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
              text: 'They choose each other, and the scene changes what they are to each other and to their sides.',
              expect: 'Consent, desire, and the emotional turn inside the physical one.',
              trap: 'A scene the quest could do without.',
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
              text: 'They choose each other, and the scene changes what they are to each other and to their sides.',
              expect: 'Consent, desire, and the emotional turn inside the physical one.',
              trap: 'A scene the quest could do without.',
              template: first-night,
            }
  - id: ending
    step: heat
    into: note.tropes
    question: 'Ending'
    why: 'Readers count on the love story ending well, or on its way there. A series can keep the quest going.'
    choices:
      - id: hea
        label: 'Happily ever after'
        beats:
          - {
              id: epilogue,
              name: 'Epilogue',
              at: 100,
              lane: romance,
              text: 'A glimpse of their life later, and of the world they made.',
              expect: 'The promise kept: together, and still themselves.',
              template: epilogue,
              promise: true,
            }
      - {
          id: hfn,
          label: 'Happy for now',
          description: 'Together at the end, the world still unsettled.',
        }
      - id: series
        label: 'The first book of a series'
        description: 'The quest goes on in the next book; the love story ends this one on a promise or a wound.'
        beats:
          - {
              id: what-comes-next,
              name: 'What comes next',
              at: 99,
              lane: outside,
              text: 'The quest is won for now, and the last page shows what it woke.',
              expect: 'A reason to open the next book, with the two of them still standing, together or broken in a way that hurts.',
              trap: 'A cliffhanger that undoes the whole book.',
            }
  - id: pov
    step: shape
    question: 'Points of view'
    why: 'Two points of view let readers see each side of the world, and watch each of them fall. One keeps the other a mystery.'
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
