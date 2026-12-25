---
template: book
name: 'Romantasy'
description: 'Une histoire d’amour tressée avec une quête : deux personnages dans deux camps d’un même monde, une magie qui coûte, les codes que vous jouez, et la romance et la quête côte à côte.'
genre: romantasy
start: beats
# Les scènes de la romance, la réaction qui les suit, et ce que demande la quête : un pacte, un
# combat côte à côte, le prix de la magie, une trahison. Le personnage de romance et ses
# archétypes pour chaque personnage principal ajouté ; Magie et Faction viennent du dossier
# entries/ et kinds/ de ce modèle.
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
    title: 'Les deux personnages'
    description: 'Qui s’éprend de qui, et ce qui en empêche chacun.'
    tip: 'Dans une romantasy, la blessure vient souvent du monde : une guerre, une perte, un pouvoir que personne n’a demandé. Que le monde rende le mensonge crédible, et que l’autre le rende intenable.'
  - id: apart
    title: 'Ce qui les sépare'
    description: 'Ce que le monde dit d’eux deux ensemble.'
    tip: 'Que l’obstacle vienne du monde, pas d’un malentendu : des camps, un lien, un ordre, une nature. Quand l’amour gagne, le monde doit en sortir un peu changé.'
  - id: world
    title: 'Le monde et sa magie'
    description: 'La règle que suit la magie, et le prix qu’elle prend.'
    tip: 'Les lecteurs pardonnent toutes les règles que le livre respecte. Montrez le prix tôt, sur quelqu’un qui ne compte pas encore, pour qu’il fasse mal plus tard sur quelqu’un qui compte.'
  - id: quest
    title: 'La quête'
    description: 'Ce qu’ils doivent accomplir dans le monde, et pourquoi il faut être deux.'
    tip: 'Tressez les deux fils : chaque tournant de la quête doit faire tourner la romance aussi. Quand l’un des deux se tait trois chapitres, les lecteurs le remarquent.'
  - id: tropes
    title: 'Les codes'
    description: 'Chacun ajoute les scènes que ses lecteurs attendent, là où elles tombent.'
    tip: 'Les lecteurs de romantasy choisissent leurs livres par leurs codes. Tenez la promesse, puis laissez le monde la plier : la proximité forcée sur une quête n’est pas la proximité forcée en colocation.'
  - id: heat
    title: 'Sensualité et fin'
    description: 'Ce que montre la page, et où le livre les laisse.'
    tip: 'Les lecteurs regardent l’intensité avant d’acheter. Une série peut laisser la guerre ouverte à la fin d’un tome ; elle peut rarement laisser l’histoire d’amour nulle part.'
  - id: shape
    title: 'Points de vue et longueur'
    tip: 'Deux points de vue font vivre les deux côtés du monde. Finissez chaque chapitre sur une raison de vouloir l’autre côté.'
ask:
  - id: lead-1
    step: leads
    type: name
    question: 'Protagoniste 1'
    called: 'protagoniste 1'
    placeholder: 'Isolde'
    into: cast.lead-1
  - id: lead-1-type
    step: leads
    question: 'Son archétype'
    choices:
      - { id: open, label: 'Je verrai en écrivant' }
      - {
          id: grumpy,
          label: 'Caractère bougon',
          description: 'Se ferme, parle sans détour, ne s’adoucit que pour une seule personne.',
          variant: { cast.lead-1: lead-grumpy },
        }
      - {
          id: sunshine,
          label: 'Rayon de soleil',
          description: 'Chaleur, ouverture, et une peine cachée derrière la lumière.',
          variant: { cast.lead-1: lead-sunshine },
        }
      - {
          id: rogue,
          label: 'Cœur volage',
          description: 'Séduit, ne s’inquiète de rien, ne reste jamais.',
          variant: { cast.lead-1: lead-rogue },
        }
      - {
          id: wallflower,
          label: 'Dans l’ombre',
          description: 'Qu’on ne remarque pas, d’une lucidité tranquille, et qu’on choisit rarement.',
          variant: { cast.lead-1: lead-wallflower },
        }
      - {
          id: golden-retriever,
          label: 'Cœur sur la main',
          description: 'Fidèle, enthousiaste, tout en sentiments.',
          variant: { cast.lead-1: lead-golden-retriever },
        }
      - {
          id: ice-cold,
          label: 'De glace',
          description: 'Maîtrise tout, garde ses distances, s’est déjà brûlé les ailes.',
          variant: { cast.lead-1: lead-ice-cold },
        }
      - {
          id: protector,
          label: 'Veille sur tous',
          description: 'Protège tout le monde, sauf soi.',
          variant: { cast.lead-1: lead-protector },
        }
      - {
          id: overachiever,
          label: 'Ambition avant tout',
          description: 'Vise haut, ne lâche rien, et l’amour n’est pas au programme.',
          variant: { cast.lead-1: lead-overachiever },
        }
  - id: lead-1-wound
    step: leads
    type: text
    question: 'Qu’est-ce qui tient ce personnage loin de l’amour ?'
    placeholder: 'La seule de son village à être revenue de la guerre.'
    into: cast.lead-1.wound
  - id: lead-1-lie
    step: leads
    type: text
    question: 'Ce que la blessure lui fait croire'
    placeholder: 'Je dois valoir ceux qui sont morts.'
    into: cast.lead-1.lie
  - id: lead-2
    step: leads
    type: name
    question: 'Protagoniste 2'
    called: 'protagoniste 2'
    placeholder: 'Cael'
    into: cast.lead-2
  - id: lead-2-type
    step: leads
    question: 'Son archétype'
    choices:
      - { id: open, label: 'Je verrai en écrivant' }
      - {
          id: grumpy,
          label: 'Caractère bougon',
          description: 'Se ferme, parle sans détour, ne s’adoucit que pour une seule personne.',
          variant: { cast.lead-2: lead-grumpy },
        }
      - {
          id: sunshine,
          label: 'Rayon de soleil',
          description: 'Chaleur, ouverture, et une peine cachée derrière la lumière.',
          variant: { cast.lead-2: lead-sunshine },
        }
      - {
          id: rogue,
          label: 'Cœur volage',
          description: 'Séduit, ne s’inquiète de rien, ne reste jamais.',
          variant: { cast.lead-2: lead-rogue },
        }
      - {
          id: wallflower,
          label: 'Dans l’ombre',
          description: 'Qu’on ne remarque pas, d’une lucidité tranquille, et qu’on choisit rarement.',
          variant: { cast.lead-2: lead-wallflower },
        }
      - {
          id: golden-retriever,
          label: 'Cœur sur la main',
          description: 'Fidèle, enthousiaste, tout en sentiments.',
          variant: { cast.lead-2: lead-golden-retriever },
        }
      - {
          id: ice-cold,
          label: 'De glace',
          description: 'Maîtrise tout, garde ses distances, s’est déjà brûlé les ailes.',
          variant: { cast.lead-2: lead-ice-cold },
        }
      - {
          id: protector,
          label: 'Veille sur tous',
          description: 'Protège tout le monde, sauf soi.',
          variant: { cast.lead-2: lead-protector },
        }
      - {
          id: overachiever,
          label: 'Ambition avant tout',
          description: 'Vise haut, ne lâche rien, et l’amour n’est pas au programme.',
          variant: { cast.lead-2: lead-overachiever },
        }
  - id: lead-2-wound
    step: leads
    type: text
    question: 'Qu’est-ce qui tient ce personnage loin de l’amour ?'
    placeholder: 'A perdu un jour le contrôle de son pouvoir, et quelqu’un en est mort.'
    into: cast.lead-2.wound
  - id: lead-2-lie
    step: leads
    type: text
    question: 'Ce que la blessure lui fait croire'
    placeholder: 'Si je ressens trop, les gens brûlent.'
    into: cast.lead-2.lie
  - id: apart
    step: apart
    question: 'Qu’est-ce qui les sépare ?'
    why: 'La romance a besoin d’un non qui vienne du monde, pas d’une conversation qu’ils pourraient avoir. Chaque réponse ajoute les cartes où le monde le dit.'
    choices:
      - id: sides
        label: 'Deux camps'
        description: 'Deux cours, deux royaumes, une guerre entre eux.'
        cast:
          - { name: 'L’autre camp', template: faction, slot: cast.faction-2 }
        beats:
          - {
              id: whose-side,
              name: 'Dans quel camp',
              at: 20,
              lane: outside,
              text: 'Chacun apprend quel camp sert l’autre, et ce que ce camp a fait au sien.',
              trap: 'Des camps sans histoire. Donnez à chacun un grief que le lecteur peut croire.',
            }
          - {
              id: choosing-a-side,
              name: 'Choisir son camp',
              at: 82,
              lane: romance,
              text: 'L’un doit choisir entre son camp et l’autre, et ce choix lui coûte un foyer.',
            }
      - id: bond
        label: 'Un lien ou un pacte'
        description: 'La magie ou un marché les lie avant qu’ils ne se choisissent.'
        beats:
          - {
              id: the-bargain,
              name: 'Le pacte',
              at: 24,
              lane: romance,
              text: 'Le marché ou le lien qui les attache, et la clause que l’un regrettera.',
              expect: 'Des termes dits à voix haute, et une faille que le lecteur voit avant eux.',
              trap: 'Un lien qui fait tout le travail. Ils doivent encore se choisir.',
              template: the-bargain,
              promise: true,
            }
          - {
              id: the-bond-pulls,
              name: 'Le lien tire',
              at: 62,
              lane: romance,
              text: 'Le lien fait sentir à l’un ce que l’autre cache, ou impose un choix dont aucun ne veut.',
            }
      - id: hunt
        label: 'L’un traque l’autre'
        description: 'Tuer, capturer, traquer : une mission contre la personne qu’on va aimer.'
        beats:
          - {
              id: the-order,
              name: 'L’ordre',
              at: 6,
              lane: outside,
              text: 'Qui envoie l’un contre l’autre, et ce que coûtera l’échec.',
            }
          - {
              id: the-order-comes-due,
              name: 'L’heure de l’ordre',
              at: 72,
              lane: outside,
              text: 'Ceux qui ont donné l’ordre le veulent exécuté maintenant, et celui qui le porte doit choisir.',
              trap: 'Un ordre oublié dès qu’ils tombent amoureux. Il doit se faire plus pressant.',
            }
      - id: nature
        label: 'Ce que l’un des deux est'
        description: 'Un pouvoir, un sang, une créature que le monde traque ou interdit.'
        beats:
          - {
              id: what-they-are,
              name: 'Sa vraie nature',
              at: 58,
              lane: romance,
              text: 'L’autre découvre ce que l’un est vraiment, et ce que le monde fait à ceux de son espèce.',
              expect: 'La vérité au grand jour, et le choix de rester quand même, ou pas encore.',
              promise: true,
            }
      - id: own
        label: 'Autre chose'
  - id: magic-rule
    step: world
    type: text
    question: 'Que peut faire la magie, et qui peut s’en servir ?'
    why: 'La réponse va sur la fiche Magie. C’est la règle qui fait trembler le lecteur pour eux : il sait ce qui peut les sauver, et ce qui ne le peut pas.'
    placeholder: 'Seuls les liés touchent au feu ancien, et seulement l’un par l’autre.'
    into: cast.magic.rule
  - id: magic-price
    step: world
    type: text
    question: 'Que coûte-t-elle ?'
    why: 'Un grand geste est grand par son prix. Le lecteur doit le connaître avant que quelqu’un le paie par amour.'
    placeholder: 'Chaque sort prend un souvenir, et personne ne choisit lequel.'
    into: cast.magic.costs
  - id: languages
    step: world
    question: 'Langues inventées'
    choices:
      - id: none
        label: 'Pas pour l’instant'
      - id: some
        label: 'Quelques-unes'
        extensions: [languages]
  - id: quest
    step: quest
    question: 'Quelle est la quête ?'
    why: 'Elle ajoute quatre cartes sur la ligne de la quête : la quête se brise quand la romance se brise, et finit là où elle finit.'
    choices:
      - id: find
        label: 'Quelque chose à trouver'
        description: 'Une relique, un remède, un héritier perdu, avant que d’autres ne le trouvent.'
        example: 'La dernière graine d’une forêt morte, avant que la reine ne brûle le reste.'
        beats:
          - {
              id: quest-start,
              name: 'La quête commence',
              at: 8,
              lane: outside,
              text: 'Ce qu’il faut trouver, qui d’autre le cherche, et pourquoi ce sont eux deux qu’on envoie.',
            }
          - {
              id: quest-rise,
              name: 'Sur la piste',
              at: 45,
              lane: outside,
              text: 'Ils s’en approchent, et la route montre à chacun qui est l’autre.',
              template: side-by-side,
            }
          - {
              id: quest-fall,
              name: 'Perdu',
              at: 72,
              lane: outside,
              text: 'C’est perdu, volé ou autre chose que prévu, et on dirait que l’un des deux l’a livré.',
            }
          - {
              id: quest-end,
              name: 'Trouvé',
              at: 93,
              lane: outside,
              text: 'Ils le trouvent, et ce qu’ils en font décide du monde, et d’eux deux.',
            }
      - id: curse
        label: 'Une malédiction à briser'
        description: 'Sur une terre, un peuple, ou l’un des deux.'
        example: 'Une malédiction qui change le prince en pierre un peu plus chaque hiver.'
        beats:
          - {
              id: quest-start,
              name: 'La malédiction',
              at: 8,
              lane: outside,
              text: 'Qui porte la malédiction, comment elle agit, et le seul moyen de la briser peut-être.',
            }
          - {
              id: quest-rise,
              name: 'Près de la briser',
              at: 45,
              lane: outside,
              text: 'Un premier moyen marche, un peu, et coûte plus qu’il ne devrait.',
              template: side-by-side,
            }
          - {
              id: quest-fall,
              name: 'La malédiction s’étend',
              at: 72,
              lane: outside,
              text: 'La malédiction grandit, ou se retourne contre celui qui veut la briser.',
            }
          - {
              id: quest-end,
              name: 'La briser',
              at: 93,
              lane: outside,
              text: 'La malédiction se brise ou se paie, et l’amour en est la clé, ou une part du prix.',
            }
      - id: war
        label: 'Une guerre à gagner ou à arrêter'
        description: 'Des armées, des cours, un traité, et eux deux au milieu.'
        example: 'Deux royaumes à un mois de la guerre, et un traité que seuls eux deux peuvent sceller.'
        beats:
          - {
              id: quest-start,
              name: 'La guerre approche',
              at: 8,
              lane: outside,
              text: 'Qui se bat contre qui, pourquoi maintenant, et dans quel camp est chacun.',
            }
          - {
              id: quest-rise,
              name: 'Une bataille gagnée',
              at: 45,
              lane: outside,
              text: 'Ils gagnent quelque chose ensemble, et leurs camps commencent à le remarquer.',
              template: side-by-side,
            }
          - {
              id: quest-fall,
              name: 'La bataille perdue',
              at: 72,
              lane: outside,
              text: 'Une bataille est perdue, et la faute retombe sur eux deux.',
            }
          - {
              id: quest-end,
              name: 'La dernière bataille',
              at: 93,
              lane: outside,
              text: 'La guerre est gagnée, arrêtée ou finie, et la façon dépend de ce qu’ils sont l’un pour l’autre.',
            }
      - id: trial
        label: 'Une épreuve à survivre'
        description: 'Une école, un tournoi, une épreuve dont tout le monde ne revient pas.'
        example: 'Un tournoi de mages où le perdant renonce à sa magie.'
        beats:
          - {
              id: quest-start,
              name: 'L’épreuve commence',
              at: 8,
              lane: outside,
              text: 'Les règles, le prix, et ce que perdre veut dire, dits dès le premier jour.',
            }
          - {
              id: quest-rise,
              name: 'À mi-parcours',
              at: 45,
              lane: outside,
              text: 'Ils passent une manche grâce l’un à l’autre, et les autres le voient.',
              template: side-by-side,
            }
          - {
              id: quest-fall,
              name: 'La manche qui les brise',
              at: 72,
              lane: outside,
              text: 'Une manche les dresse l’un contre l’autre, ou leur prend quelqu’un qu’ils aiment.',
            }
          - {
              id: quest-end,
              name: 'La dernière épreuve',
              at: 93,
              lane: outside,
              text: 'La dernière manche, et ce que chacun accepte de perdre pour garder l’autre.',
            }
      - id: own
        label: 'Autre chose'
        example: 'Faire traverser une mer gelée à un dieu volé.'
        beats:
          - {
              id: quest-start,
              name: 'La quête commence',
              at: 8,
              lane: outside,
              text: 'Ce qu’est la quête, et pourquoi ces deux-là doivent la mener ensemble.',
            }
          - {
              id: quest-rise,
              name: 'La route se durcit',
              at: 45,
              lane: outside,
              text: 'La quête devient plus dure, et ils ont plus besoin l’un de l’autre.',
              template: side-by-side,
            }
          - {
              id: quest-fall,
              name: 'Tout s’effondre',
              at: 72,
              lane: outside,
              text: 'La quête s’effondre en même temps que la romance.',
            }
          - {
              id: quest-end,
              name: 'Au bout de la route',
              at: 93,
              lane: outside,
              text: 'La quête s’achève, et l’histoire d’amour décide comment.',
            }
  - id: quest-line
    step: quest
    type: text
    after: quest
    question: 'En une ligne'
    placeholder: 'La dernière graine d’une forêt morte, avant que la reine ne brûle le reste.'
    into: note.quest
  - id: tropes
    step: tropes
    into: note.tropes
    type: tropes
    question: 'Les codes'
    why: 'Deux ou trois suffisent. Chacun est une promesse faite au lecteur, et le monde fait déjà beaucoup de bruit.'
  - id: heat
    step: heat
    into: note.tropes
    question: 'Sensualité'
    why: 'Les lecteurs de romantasy la cherchent avant d’acheter. Elle fixe jusqu’où monte la ligne de sensualité sur la courbe ci-dessous.'
    default: closed
    choices:
      - {
          id: sweet,
          label: 'Tendre',
          description: 'Des baisers tout au plus ; la tension est dans les regards, les serments et les presque.',
        }
      - {
          id: closed,
          label: 'Porte fermée',
          description: 'Le désir sur la page, la porte se ferme sur le reste.',
        }
      - id: open
        label: 'Porte ouverte'
        description: 'Des scènes d’amour sur la page, écrites pour l’émotion.'
        beats:
          - {
              id: first-night,
              name: 'Première nuit',
              at: 55,
              lane: romance,
              text: 'Ils se choisissent, et la scène change ce qu’ils sont l’un pour l’autre, et pour leurs camps.',
              expect: 'Le consentement, le désir, et le basculement intime sous le physique.',
              trap: 'Une scène dont la quête pourrait se passer.',
              template: first-night,
            }
      - id: explicit
        label: 'Explicite'
        description: 'Rien derrière la porte ; chaque scène fait quand même avancer l’histoire.'
        beats:
          - {
              id: first-night,
              name: 'Première nuit',
              at: 55,
              lane: romance,
              text: 'Ils se choisissent, et la scène change ce qu’ils sont l’un pour l’autre, et pour leurs camps.',
              expect: 'Le consentement, le désir, et le basculement intime sous le physique.',
              trap: 'Une scène dont la quête pourrait se passer.',
              template: first-night,
            }
  - id: ending
    step: heat
    into: note.tropes
    question: 'Fin'
    why: 'Les lecteurs comptent sur une histoire d’amour qui finit bien, ou qui en prend le chemin. Une série peut faire durer la quête.'
    choices:
      - id: hea
        label: 'Heureux pour toujours'
        beats:
          - {
              id: epilogue,
              name: 'Épilogue',
              at: 100,
              lane: romance,
              text: 'Un aperçu de leur vie plus tard, et du monde qu’ils ont fait.',
              expect: 'La promesse tenue : ensemble, et toujours eux-mêmes.',
              template: epilogue,
              promise: true,
            }
      - {
          id: hfn,
          label: 'Heureux pour l’instant',
          description: 'Ensemble à la fin, le monde encore instable.',
        }
      - id: series
        label: 'Le premier tome d’une série'
        description: 'La quête continue au tome suivant ; l’histoire d’amour finit celui-ci sur une promesse ou une blessure.'
        beats:
          - {
              id: what-comes-next,
              name: 'La suite',
              at: 99,
              lane: outside,
              text: 'La quête est gagnée pour l’instant, et la dernière page montre ce qu’elle a réveillé.',
              expect: 'Une raison d’ouvrir le tome suivant, avec eux deux encore debout, ensemble ou brisés d’une façon qui fait mal.',
              trap: 'Un rebondissement final qui défait tout le livre.',
            }
  - id: pov
    step: shape
    question: 'Points de vue'
    why: 'Deux points de vue montrent les deux côtés du monde, et comment chacun tombe sous le charme. Un seul garde l’autre mystérieux.'
    default: two
    choices:
      - id: one
        label: 'Un'
      - id: two
        label: 'Les deux, en alternance'
        pov: [cast.lead-1, cast.lead-2]
        subtemplates: { chapters: [romance-chapter] }
        defaults: { chapter: romance-chapter }
      - id: several
        label: 'Plusieurs'
---
