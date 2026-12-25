/* global definePlugin */
// Grammar and style, Shiro's offline checker for English and French. Every rule is a pattern with
// its exceptions: the same text always gets the same answer, nothing leaves the device and no
// model runs. Shiro calls the checker with the paragraphs that changed and underlines what comes
// back; the writer reads why, and ignores, keeps or turns off each rule.
//
// Shiro defines definePlugin in the plugin's worker, so this file runs as it is.
;(() => {
  const NBSP = '\u00a0'
  const NNBSP = '\u202f'
  // Unicode word edges: no letter, mark, digit or inner apostrophe on the outside.
  const B = "(?<![\\p{L}\\p{M}\\p{N}_'’])"
  const E = '(?![\\p{L}\\p{M}\\p{N}_])'
  const re = (body, flags = 'giu') => new RegExp(`${B}(?:${body})${E}`, flags)
  const words = (list) => list.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')

  /** "Could" stays "Could": a fix keeps the capital of what it replaces. */
  const keepCase = (from, to) =>
    from && from[0] !== from[0].toLowerCase() ? to[0].toUpperCase() + to.slice(1) : to
  const issue = (start, end, rule, message, replacements) => ({
    start,
    end,
    rule,
    message,
    ...(replacements && replacements.length ? { replacements } : {}),
  })
  /** Runs `find` over the text; `make` turns a match into an issue, or null to let it pass. */
  function scan(text, find, make) {
    const out = []
    for (const m of text.matchAll(find)) {
      const r = make(m)
      if (r) out.push(...(Array.isArray(r) ? r : [r]))
    }
    return out
  }
  /** Sentences with where each starts: split after . ! ? … and closing quotes. */
  function sentences(text) {
    const out = []
    const split = /[.!?…]+["”»’)]*(?:\s+|$)/gu
    let at = 0
    for (const m of text.matchAll(split)) {
      const end = m.index + m[0].length
      if (text.slice(at, end).trim()) out.push({ start: at, text: text.slice(at, end) })
      at = end
    }
    if (text.slice(at).trim()) out.push({ start: at, text: text.slice(at) })
    return out
  }
  const T = (locale, en, fr) => (locale === 'fr' ? fr : en)

  // ---------------------------------------------------------------- both languages

  const REPEAT_OK = {
    en: new Set(['had', 'that', 'bye', 'very', 'really', 'so', 'no', 'yes', 'ha', 'oh', 'knock']),
    fr: new Set(['nous', 'vous', 'si', 'non', 'oui', 'très', 'bien', 'ha', 'oh', 'toc', 'tout']),
  }
  const shared = [
    {
      id: 'repeated-word',
      run: (text, lang, loc) =>
        scan(text, re("([\\p{L}’']+)(\\s+)(\\1)"), (m) => {
          if (REPEAT_OK[lang].has(m[1].toLowerCase())) return null
          // The second one goes, with the space before it.
          const at = m.index + m[1].length
          return issue(
            at,
            m.index + m[0].length,
            'repeated-word',
            T(loc, `“${m[1]}” is written twice.`, `« ${m[1]} » est écrit deux fois.`),
            [''],
          )
        }),
    },
    {
      id: 'sentence-capital',
      run: (text, lang, loc) => {
        const abbr =
          lang === 'fr'
            ? /(?:^|[\s(])(?:etc|cf|p|pp|M|MM|Mme|Mlle|Dr|St|Ste|av|apr|env|ex|vol|chap|n°|no)\.$/i
            : /(?:^|[\s(])(?:etc|e\.g|i\.e|cf|vs|approx|p|pp|Mr|Mrs|Ms|Dr|St|Jr|Sr|vol|ch|no|ca)\.$/i
        return scan(text, /([.!?])(["”»’)]*)(\s+)(\p{Ll})/gu, (m) => {
          const before = text.slice(0, m.index + 1)
          if (m[1] === '.' && (abbr.test(before) || /(?:\.\.|\p{L}\.\p{L}\.)$/u.test(before)))
            return null
          // A question or exclamation inside dialogue often runs on: “Who?” she asked.
          if (m[1] !== '.' && m[2]) return null
          if (m[1] !== '.' && lang === 'fr') return null
          const at = m.index + m[0].length - 1
          return issue(
            at,
            at + 1,
            'sentence-capital',
            T(loc, 'A sentence starts with a capital.', 'Une phrase commence par une majuscule.'),
            [m[4].toUpperCase()],
          )
        })
      },
    },
    {
      id: 'space-before-punctuation',
      run: (text, lang, loc) =>
        scan(
          text,
          lang === 'fr' ? /([\p{L}»”’)\]]) +([,.])(?!\.)/gu : /([\p{L}”’)\]]) +([,.;:!?])(?!\.)/gu,
          (m) =>
            issue(
              m.index + 1,
              m.index + m[0].length,
              'space-before-punctuation',
              T(loc, `No space before “${m[2]}”.`, `Pas d’espace avant « ${m[2]} ».`),
              [m[2]],
            ),
        ),
    },
    {
      id: 'missing-space',
      run: (text, lang, loc, spelling) =>
        scan(text, /(\p{Ll}{2})([,;]|[.!?](?=\p{Lu}\p{Ll}))(\p{L})/gu, (m) => {
          const at = m.index + m[1].length
          const p = m[2]
          const space = lang === 'fr' && p === ';' && spelling !== 'fr-CA' ? NNBSP : ''
          return issue(
            at,
            at + 1,
            'missing-space',
            T(loc, `A space goes after “${p}”.`, `Une espace suit « ${p} ».`),
            [`${space}${p} `],
          )
        }),
    },
    {
      id: 'double-space',
      run: (text, _lang, loc) =>
        scan(text, /(?<=\S)[ \u00a0]{2,}(?=\S)/gu, (m) =>
          issue(
            m.index,
            m.index + m[0].length,
            'double-space',
            T(loc, 'Two spaces where one will do.', 'Deux espaces là où une suffit.'),
            [' '],
          ),
        ),
    },
    {
      id: 'ellipsis',
      run: (text, _lang, loc) =>
        scan(text, /(?<!\.)\.\.\.(?!\.)/g, (m) =>
          issue(
            m.index,
            m.index + 3,
            'ellipsis',
            T(
              loc,
              'Three dots make one ellipsis character.',
              'Trois points font un seul caractère de points de suspension.',
            ),
            ['…'],
          ),
        ),
    },
    {
      id: 'long-sentence',
      run: (text, _lang, loc) =>
        sentences(text).flatMap((s) => {
          const n = (s.text.match(/[\p{L}\p{N}’'-]+/gu) || []).length
          if (n <= 40) return []
          const trimmed = s.text.trimEnd()
          return [
            issue(
              s.start,
              s.start + trimmed.length,
              'long-sentence',
              T(loc, `This sentence runs to ${n} words.`, `Cette phrase compte ${n} mots.`),
            ),
          ]
        }),
    },
    {
      id: 'repeated-start',
      run: (text, _lang, loc) => {
        const out = []
        const list = sentences(text).map((s) => {
          const m = s.text.match(/^[\s"“«—–-]*([\p{L}’']+)/u)
          return m
            ? {
                word: m[1].toLowerCase(),
                start: s.start + m.index + m[0].length - m[1].length,
                len: m[1].length,
                raw: m[1],
              }
            : null
        })
        for (let i = 2; i < list.length; i++) {
          const [a, b, c] = [list[i - 2], list[i - 1], list[i]]
          if (a && b && c && a.word === b.word && b.word === c.word)
            out.push(
              issue(
                c.start,
                c.start + c.len,
                'repeated-start',
                T(
                  loc,
                  `Three sentences in a row start with “${c.raw}”.`,
                  `Trois phrases de suite commencent par « ${c.raw} ».`,
                ),
              ),
            )
        }
        return out
      },
    },
  ]

  // ---------------------------------------------------------------- English

  // Words after "a" that start with a vowel letter but a consonant sound, and the other way.
  const A_BEFORE =
    /^(?:one(?:$|-|s$)|once|uni[cfloqstv]|uni$|use|usu|usa|uti|uto|ura|ure|uri|uro|ute|eu|ewe|ubiq|uga|uku|ukr|unanim)/i
  const AN_BEFORE = /^(?:hour|honest|honou?r|heir)/i
  const COMPARATIVES =
    'more|less|better|worse|rather|other|fewer|greater|larger|smaller|bigger|older|younger|faster|slower|higher|lower|longer|shorter|stronger|weaker|easier|harder|sooner|taller|richer|poorer|wiser|happier'
  const AUX =
    /(?:^|\s)(?:do|does|did|will|would|could|should|can|may|might|must|shall|to|let|make|made|help|helped|had|that|lest|doesn['’]t|didn['’]t|won['’]t|wouldn['’]t|can['’]t|couldn['’]t|shouldn['’]t|mustn['’]t)\s+$/i
  const CONFUSED = [
    ['for all intensive purposes', 'for all intents and purposes'],
    ['nip it in the butt', 'nip it in the bud'],
    ['free reign', 'free rein'],
    ['tow the line', 'toe the line'],
    ['case and point', 'case in point'],
    ['one in the same', 'one and the same'],
    ['deep seeded', 'deep-seated'],
    ['deep-seeded', 'deep-seated'],
    ['sneak peak', 'sneak peek'],
    ['peaked my interest', 'piqued my interest'],
    ['peaked his interest', 'piqued his interest'],
    ['peaked her interest', 'piqued her interest'],
    ['baited breath', 'bated breath'],
    ['wreck havoc', 'wreak havoc'],
    ['make due', 'make do'],
    ['per say', 'per se'],
    ['alot', 'a lot'],
    ['irregardless', 'regardless'],
    ['statue of limitations', 'statute of limitations'],
    ['on accident', 'by accident'],
    ['all of the sudden', 'all of a sudden'],
    ['hone in on', 'home in on'],
    ['shoe-in', 'shoo-in'],
  ]
  const WORDY = [
    ['in order to', 'to'],
    ['at this point in time', 'now'],
    ['at the present time', 'now'],
    ['due to the fact that', 'because'],
    ['owing to the fact that', 'because'],
    ['in spite of the fact that', 'although'],
    ['despite the fact that', 'although'],
    ['in the event that', 'if'],
    ['for the purpose of', 'for'],
    ['in the near future', 'soon'],
    ['a large number of', 'many'],
    ['the majority of', 'most'],
    ['each and every', 'every'],
    ['in close proximity to', 'near'],
    ['has the ability to', 'can'],
    ['is able to', 'can'],
    ['with regard to', 'about'],
    ['in regard to', 'about'],
  ]
  const REDUNDANT = [
    ['absolutely essential', 'essential'],
    ['advance planning', 'planning'],
    ['added bonus', 'bonus'],
    ['close proximity', 'proximity'],
    ['end result', 'result'],
    ['final outcome', 'outcome'],
    ['free gift', 'gift'],
    ['past history', 'history'],
    ['revert back', 'revert'],
    ['return back', 'return'],
    ['reply back', 'reply'],
    ['repeat again', 'repeat'],
    ['general consensus', 'consensus'],
    ['unexpected surprise', 'surprise'],
    ['true fact', 'fact'],
    ['completely unanimous', 'unanimous'],
    ['nodded his head', 'nodded'],
    ['nodded her head', 'nodded'],
    ['nodded their head', 'nodded'],
    ['shrugged his shoulders', 'shrugged'],
    ['shrugged her shoulders', 'shrugged'],
    ['shrugged their shoulders', 'shrugged'],
    ['blinked his eyes', 'blinked'],
    ['blinked her eyes', 'blinked'],
  ]
  const CLICHES = [
    'at the end of the day',
    'avoid it like the plague',
    'better late than never',
    'calm before the storm',
    'dead as a doornail',
    'every cloud has a silver lining',
    'few and far between',
    'heart of gold',
    'in the nick of time',
    'last but not least',
    'needle in a haystack',
    'only time will tell',
    'quiet as a mouse',
    'scared to death',
    'sent shivers down',
    'shivers down her spine',
    'shivers down his spine',
    'time stood still',
    'tip of the iceberg',
    'white as a sheet',
    'without further ado',
    'let out a breath she didn’t know she was holding',
    'let out a breath he didn’t know he was holding',
    'a breath she didn’t know she was holding',
    'a breath he didn’t know he was holding',
  ]
  const TAGS =
    'said|asked|replied|answered|whispered|shouted|muttered|murmured|cried|called|snapped|added'
  const NOT_ADVERB = new Set([
    'only',
    'early',
    'family',
    'holy',
    'ugly',
    'reply',
    'supply',
    'apply',
    'belly',
    'jelly',
    'lily',
    'rally',
    'bully',
    'italy',
    'july',
  ])
  const PARTICIPLES =
    'taken|given|seen|known|written|done|made|found|told|held|kept|left|lost|brought|bought|caught|taught|thought|built|sent|spent|shown|thrown|driven|hidden|broken|chosen|spoken|stolen|forgotten|eaten|beaten|bitten|torn|worn|sworn|born|drawn|grown|blown|flown|frozen|woven|shaken|forbidden|forgiven'

  const english = [
    {
      id: 'a-an',
      run: (text, _l, loc) =>
        scan(text, re("(a|an)\\s+([\\p{L}][\\p{L}’'-]*)", 'giu'), (m) => {
          const [, art, next] = m
          // Acronyms are read letter by letter: leave them to the writer.
          if (next === next.toUpperCase()) return null
          const vowel = /^[aeiou]/i.test(next)
          const wantAn = (vowel && !A_BEFORE.test(next)) || AN_BEFORE.test(next)
          const isAn = art.toLowerCase() === 'an'
          // "an historic", "an herb": accepted, never flagged.
          if (isAn && /^h/i.test(next)) return null
          if (wantAn === isAn) return null
          const fix = keepCase(art, wantAn ? 'an' : 'a')
          return issue(
            m.index,
            m.index + art.length,
            'a-an',
            T(
              loc,
              `Use “${fix}” before “${next}”, which starts with a ${wantAn ? 'vowel' : 'consonant'} sound.`,
              `En anglais, « ${fix} » devant « ${next} », qui commence par un son ${wantAn ? 'voyelle' : 'consonne'}.`,
            ),
            [fix],
          )
        }),
    },
    {
      id: 'could-of',
      run: (text, _l, loc) =>
        scan(text, re('(could|should|would|must|might|may)\\s+of'), (m) => {
          const fix = `${m[1]} have`
          return issue(
            m.index,
            m.index + m[0].length,
            'could-of',
            T(
              loc,
              `“${m[1]} of” is how “${m[1]}’ve” sounds; it is written “${fix}”.`,
              `« ${m[1]} of » s’écrit « ${fix} ».`,
            ),
            [keepCase(m[0], fix), keepCase(m[0], `${m[1]}’ve`)],
          )
        }),
    },
    {
      id: 'its-it-s',
      run: (text, _l, loc) => [
        ...scan(text, re("it['’]s\\s+own"), (m) =>
          issue(
            m.index,
            m.index + 4,
            'its-it-s',
            T(loc, '“Its” (of it) has no apostrophe.', '« Its » (possessif) n’a pas d’apostrophe.'),
            [keepCase(m[0], 'its')],
          ),
        ),
        ...scan(text, re('its\\s+(?:been|not|going|gonna|a|an|too|okay|true)'), (m) =>
          issue(
            m.index,
            m.index + 3,
            'its-it-s',
            T(loc, '“It’s” (it is) takes an apostrophe.', '« It’s » (it is) prend une apostrophe.'),
            [keepCase(m[0], 'it’s')],
          ),
        ),
      ],
    },
    {
      id: 'your-you-re',
      run: (text, _l, loc) =>
        scan(text, re('your\\s+(?:a|an|the|not|so|welcome|being|gonna|too)'), (m) =>
          issue(
            m.index,
            m.index + 4,
            'your-you-re',
            T(
              loc,
              '“You’re” (you are) takes an apostrophe.',
              '« You’re » (you are) prend une apostrophe.',
            ),
            [keepCase(m[0], 'you’re')],
          ),
        ),
    },
    {
      id: 'then-than',
      run: (text, _l, loc) =>
        scan(text, re(`(?:${COMPARATIVES})\\s+(then)`), (m) => {
          const at = m.index + m[0].length - 4
          return issue(
            at,
            at + 4,
            'then-than',
            T(loc, 'A comparison takes “than”.', 'Une comparaison prend « than ».'),
            ['than'],
          )
        }),
    },
    {
      id: 'agreement',
      run: (text, _l, loc) => {
        const rows = [
          [re("(he|she|it)\\s+(don['’]t)"), 'doesn’t'],
          [re("(I|you|we|they)\\s+(doesn['’]t)"), 'don’t'],
          [re('(we|they|you)\\s+(was)'), 'were'],
          [re('(he|she|it)\\s+(have)'), 'has'],
        ]
        return rows.flatMap(([find, fix]) =>
          scan(text, find, (m) => {
            // "Does he have", "would it have", "insist that she have": right as they are.
            if (AUX.test(text.slice(0, m.index))) return null
            const at = m.index + m[0].length - m[2].length
            return issue(
              at,
              at + m[2].length,
              'agreement',
              T(
                loc,
                `With “${m[1]}”, the verb is “${fix}”.`,
                `Avec « ${m[1]} », le verbe est « ${fix} ».`,
              ),
              [fix],
            )
          }),
        )
      },
    },
    {
      id: 'affect-effect',
      run: (text, _l, loc) =>
        scan(
          text,
          re('(?:the|an|no|any|positive|negative|side|great|lasting)\\s+(affects?)'),
          (m) => {
            const at = m.index + m[0].length - m[1].length
            return issue(
              at,
              at + m[1].length,
              'affect-effect',
              T(
                loc,
                'The noun is “effect”; “affect” is the verb.',
                'Le nom est « effect » ; « affect » est le verbe.',
              ),
              [m[1].replace(/affect/i, 'effect')],
            )
          },
        ),
    },
    {
      id: 'lose-loose',
      run: (text, _l, loc) =>
        scan(
          text,
          re(
            "(?:to|will|could|would|should|might|can|don['’]t|didn['’]t|won['’]t|never)\\s+(loose)",
          ),
          (m) => {
            const at = m.index + m[0].length - 5
            return issue(
              at,
              at + 5,
              'lose-loose',
              T(
                loc,
                'The verb is “lose”; “loose” means not tight.',
                'Le verbe est « lose » ; « loose » veut dire lâche.',
              ),
              ['lose'],
            )
          },
        ),
    },
    {
      id: 'confused-phrases',
      run: (text, _l, loc) =>
        CONFUSED.flatMap(([wrong, right]) =>
          scan(text, re(words([wrong])), (m) =>
            issue(
              m.index,
              m.index + m[0].length,
              'confused-phrases',
              T(loc, `The phrase is “${right}”.`, `L’expression est « ${right} ».`),
              [keepCase(m[0], right)],
            ),
          ),
        ),
    },
    {
      id: 'capital-i',
      run: (text, _l, loc) =>
        scan(text, /(?<![\p{L}\p{N}’'.-])i(?=(?:['’](?:m|d|ve|ll))?(?![\p{L}\p{N}.]))/gu, (m) =>
          issue(
            m.index,
            m.index + 1,
            'capital-i',
            T(loc, '“I” is always a capital.', '« I » prend toujours une majuscule.'),
            ['I'],
          ),
        ),
    },
    {
      id: 'wordy',
      run: (text, _l, loc) =>
        WORDY.flatMap(([long, short]) =>
          scan(text, re(words([long])), (m) =>
            issue(
              m.index,
              m.index + m[0].length,
              'wordy',
              T(
                loc,
                `“${short}” says the same in fewer words.`,
                `« ${short} » dit la même chose en moins de mots.`,
              ),
              [keepCase(m[0], short)],
            ),
          ),
        ),
    },
    {
      id: 'redundancy',
      run: (text, _l, loc) =>
        REDUNDANT.flatMap(([long, short]) =>
          scan(text, re(words([long])), (m) =>
            issue(
              m.index,
              m.index + m[0].length,
              'redundancy',
              T(loc, `“${short}” already says it.`, `« ${short} » le dit déjà.`),
              [keepCase(m[0], short)],
            ),
          ),
        ),
    },
    {
      id: 'cliche',
      run: (text, _l, loc) =>
        scan(text, re(words(CLICHES)), (m) =>
          issue(
            m.index,
            m.index + m[0].length,
            'cliche',
            T(loc, `“${m[0]}” is a cliché.`, `« ${m[0]} » est un cliché.`),
          ),
        ),
    },
    {
      id: 'tag-adverb',
      run: (text, _l, loc) =>
        scan(text, re(`(?:${TAGS})\\s+(\\p{Ll}+ly)`), (m) => {
          if (NOT_ADVERB.has(m[1])) return null
          const at = m.index + m[0].length - m[1].length
          return issue(
            at,
            at + m[1].length,
            'tag-adverb',
            T(
              loc,
              `Let the line show “${m[1]}” rather than the tag.`,
              `Que la réplique montre « ${m[1]} » plutôt que l’incise.`,
            ),
          )
        }),
    },
    {
      id: 'passive',
      run: (text, _l, loc) =>
        scan(
          text,
          re(
            `(?:am|is|are|was|were|be|been|being)\\s+(?:\\p{Ll}+ly\\s+)?(?:\\p{Ll}+ed|${PARTICIPLES})(?=\\s+by\\b)`,
          ),
          (m) =>
            issue(
              m.index,
              m.index + m[0].length,
              'passive',
              T(loc, 'Passive voice: who does it?', 'Voix passive : qui agit ?'),
            ),
        ),
    },
    {
      id: 'intensifiers',
      run: (text, _l, loc) =>
        scan(
          text,
          re('very|really|extremely|totally|utterly|incredibly|absolutely|literally'),
          (m) =>
            issue(
              m.index,
              m.index + m[0].length,
              'intensifiers',
              T(
                loc,
                `“${m[0]}” rarely adds strength; a stronger word might.`,
                `« ${m[0]} » renforce rarement ; un mot plus fort le ferait.`,
              ),
            ),
        ),
    },
  ]

  // ---------------------------------------------------------------- French

  const ELIDE = {
    le: 'l’',
    la: 'l’',
    de: 'd’',
    je: 'j’',
    me: 'm’',
    te: 't’',
    se: 's’',
    ne: 'n’',
    que: 'qu’',
    jusque: 'jusqu’',
    lorsque: 'lorsqu’',
    puisque: 'puisqu’',
  }
  // Words that start with a vowel letter but take no elision, and h aspiré is never guessed.
  const NO_ELISION =
    /^(?:onze|onzième|oui|ouate|ouistiti|uhlan|ululer|yacht|yaourt|yoga|yéti|yo-yo|yen)/i
  const A_LOCUTIONS = [
    ['a partir de', 'à partir de'],
    ['a partir d’', 'à partir d’'],
    ['a cause de', 'à cause de'],
    ['a cause d’', 'à cause d’'],
    ['grâce a', 'grâce à'],
    ['jusqu’a', 'jusqu’à'],
    ['a peu près', 'à peu près'],
    ['a travers', 'à travers'],
    ['a côté', 'à côté'],
    ['a nouveau', 'à nouveau'],
    ['a peine', 'à peine'],
    ['a moins que', 'à moins que'],
    ['a condition que', 'à condition que'],
    ['a propos', 'à propos'],
    ['a présent', 'à présent'],
    ['a jamais', 'à jamais'],
    ['face a', 'face à'],
    ['quant a', 'quant à'],
    ['par rapport a', 'par rapport à'],
  ]
  const PRONOUNS_AFTER = 'le|la|les|l’|lui|leur|me|m’|te|t’|se|s’|nous|vous|en|y|ne|n’'
  const NOT_NOUNS = new Set([
    'trop',
    'peu',
    'bien',
    'fort',
    'tout',
    'tellement',
    'vraiment',
    'deux',
    'trois',
    'quatre',
    'cinq',
    'six',
    'sept',
    'huit',
    'neuf',
    'dix',
    'onze',
    'douze',
    'treize',
    'quatorze',
    'quinze',
    'seize',
    'vingt',
    'trente',
    'quarante',
    'cinquante',
    'soixante',
    'cent',
    'mille',
    'plus',
    'moins',
    'autres',
    'uns',
    'unes',
    'lors',
    'que',
    'qu',
    'leurs',
    'miens',
    'tiens',
    'siens',
  ])
  const PLEONASMS = [
    ['monter en haut', 'monter'],
    ['monta en haut', 'monta'],
    ['monte en haut', 'monte'],
    ['descendre en bas', 'descendre'],
    ['descendit en bas', 'descendit'],
    ['descend en bas', 'descend'],
    ['sortir dehors', 'sortir'],
    ['sortit dehors', 'sortit'],
    ['sort dehors', 'sort'],
    ['entrer dedans', 'entrer'],
    ['reculer en arrière', 'reculer'],
    ['recula en arrière', 'recula'],
    ['prévoir à l’avance', 'prévoir'],
    ['prévu à l’avance', 'prévu'],
    ['au jour d’aujourd’hui', 'aujourd’hui'],
    ['puis ensuite', 'puis'],
    ['voire même', 'voire'],
    ['car en effet', 'car'],
    ['comme par exemple', 'comme'],
    ['collaborer ensemble', 'collaborer'],
    ['réunir ensemble', 'réunir'],
    ['marcher à pied', 'marcher'],
    ['panacée universelle', 'panacée'],
    ['hasard imprévu', 'hasard'],
    ['petite maisonnette', 'maisonnette'],
    ['s’entraider mutuellement', 's’entraider'],
    ['applaudir des deux mains', 'applaudir'],
  ]
  const ANGLICISMS = [
    ['faire du sens', 'avoir du sens'],
    ['fait du sens', 'a du sens'],
    ['réaliser que', 'se rendre compte que'],
    ['réalisa que', 'se rendit compte que'],
    ['réalise que', 'se rend compte que'],
    ['être en charge de', 'être chargé de'],
    ['est en charge de', 'est chargé de'],
    ['prendre une marche', 'faire une promenade'],
    ['en charge de', 'chargé de'],
    ['supporter une équipe', 'soutenir une équipe'],
  ]
  const FR_CLICHES = [
    'un silence de plomb',
    'un froid de canard',
    'à couper le souffle',
    'en un clin d’œil',
    'battait la chamade',
    'blanc comme neige',
    'pâle comme la mort',
    'le calme avant la tempête',
    'une peur bleue',
    'un sourire jusqu’aux oreilles',
    'le cœur gros',
  ]
  const CONDITIONAL =
    /^(?:aur|ser|fer|pourr|voudr|devr|viendr|tiendr|saur|faudr|vaudr|verr|enverr|\p{L}+er)(?:ais|ait|ions|iez|aient)$/u

  const french = [
    {
      id: 'fr-punctuation-space',
      run: (text, _l, loc, spelling) => {
        const msg = (p) =>
          T(
            loc,
            `In French, a no-break space ${p === '«' ? 'follows' : 'goes before'} “${p}”.`,
            `En français, une espace insécable ${p === '«' ? 'suit' : 'précède'} « ${p} ».`,
          )
        const quebec = (p) =>
          T(
            loc,
            `In Quebec French, no space goes before “${p}”, or only a narrow one.`,
            `En français du Québec, aucune espace ne précède « ${p} », sinon une espace fine.`,
          )
        return [
          ...(spelling === 'fr-CA'
            ? // Quebec (OQLF): the sign against the word, or after a narrow space the writer chose.
              scan(text, /(?<=[^\s\u00a0\u202f])[ \u00a0]([;!?])/gu, (m) =>
                issue(m.index, m.index + 2, 'fr-punctuation-space', quebec(m[1]), [m[1]]),
              )
            : // Missing, or an ordinary space that could break the line before the sign.
              scan(text, /([^\s\u00a0\u202f!?;:«([—–'’"/])([;!?])|( )([;!?])/gu, (m) => {
                const p = m[2] || m[4]
                if (m[3])
                  return issue(m.index, m.index + 2, 'fr-punctuation-space', msg(p), [
                    `${NNBSP}${p}`,
                  ])
                const at = m.index + 1
                return issue(at, at + 1, 'fr-punctuation-space', msg(p), [`${NNBSP}${p}`])
              })),
          ...scan(
            text,
            /(?<!https?|\d)([^\s\u00a0\u202f\d!?;:/«([])(:)(?!\/\/|\d)|( )(:)(?!\/\/)/gu,
            (m) => {
              if (m[3])
                return issue(m.index, m.index + 2, 'fr-punctuation-space', msg(':'), [`${NBSP}:`])
              const at = m.index + 1
              return issue(at, at + 1, 'fr-punctuation-space', msg(':'), [`${NBSP}:`])
            },
          ),
          ...scan(text, /« ?(?=[^\s\u00a0\u202f])/gu, (m) =>
            issue(m.index, m.index + m[0].length, 'fr-punctuation-space', msg('«'), [`«${NBSP}`]),
          ),
          ...scan(text, /(?<=[^\s\u00a0\u202f]) ?»/gu, (m) =>
            issue(m.index, m.index + m[0].length, 'fr-punctuation-space', msg('»'), [`${NBSP}»`]),
          ),
        ]
      },
    },
    {
      id: 'fr-elision',
      run: (text, _l, loc) =>
        scan(
          text,
          re(`(${Object.keys(ELIDE).join('|')}|si)\\s+(il|ils|[aeiouyàâéèêëîïôûœ][\\p{L}’'-]*)`),
          (m) => {
            const [, w, next] = m
            const lw = w.toLowerCase()
            if (lw === 'si' && !/^ils?$/i.test(next)) return null
            if (lw !== 'si' && NO_ELISION.test(next)) return null
            if (/^y/i.test(next) && next.toLowerCase() !== 'y') return null
            // "donne-le à", "fais-le entrer": a pronoun after a verb does not elide.
            if (text[m.index - 1] === '-') return null
            if (next.length > 1 && next === next.toUpperCase()) return null
            const fix = keepCase(w, lw === 'si' ? 's’' : ELIDE[lw]) + next
            return issue(
              m.index,
              m.index + m[0].length,
              'fr-elision',
              T(
                loc,
                `“${w}” elides before a vowel: “${fix}”.`,
                `« ${w} » s’élide devant une voyelle : « ${fix} ».`,
              ),
              [fix],
            )
          },
        ),
    },
    {
      id: 'fr-a-accent',
      run: (text, _l, loc) => [
        ...A_LOCUTIONS.flatMap(([wrong, right]) =>
          scan(text, re(words([wrong, wrong.replace(/’/g, "'")])), (m) =>
            // "Il a peine à le croire": after a subject, "a" is the verb.
            /^a /i.test(wrong) &&
            /(?:^|\s)(?:il|elle|on|qui|ça|cela|ce)\s+$/i.test(text.slice(0, m.index))
              ? null
              : issue(
                  m.index,
                  m.index + m[0].length,
                  'fr-a-accent',
                  T(
                    loc,
                    `The preposition takes an accent: “${right}”.`,
                    `La préposition prend un accent : « ${right} ».`,
                  ),
                  [keepCase(m[0], right)],
                ),
          ),
        ),
        ...scan(text, re('(il|elle|on)\\s+(à)'), (m) => {
          const at = m.index + m[0].length - 1
          return issue(
            at,
            at + 1,
            'fr-a-accent',
            T(
              loc,
              'After a subject, the verb “avoir” is written “a”.',
              'Après un sujet, le verbe avoir s’écrit « a », sans accent.',
            ),
            ['a'],
          )
        }),
      ],
    },
    {
      id: 'fr-accents',
      run: (text, _l, loc) => [
        ...scan(text, re('ca'), (m) =>
          m[0] === 'CA'
            ? null
            : issue(
                m.index,
                m.index + 2,
                'fr-accents',
                T(loc, '“Ça” takes a cedilla.', '« Ça » prend une cédille.'),
                [keepCase(m[0], 'ça')],
              ),
        ),
        ...scan(text, re("d['’]ou"), (m) =>
          issue(
            m.index,
            m.index + m[0].length,
            'fr-accents',
            T(loc, 'Of place, “où” takes an accent: “d’où”.', 'Le lieu s’écrit « où » : « d’où ».'),
            [keepCase(m[0], 'd’où')],
          ),
        ),
      ],
    },
    {
      id: 'fr-plural',
      run: (text, _l, loc) =>
        scan(
          text,
          re('(des|ces|mes|tes|ses|nos|vos|plusieurs|quelques)\\s+(\\p{Ll}[\\p{Ll}-]*)'),
          (m) => {
            const [, det, noun] = m
            if (/[sxz]$/.test(noun) || NOT_NOUNS.has(noun) || noun.length < 3) return null
            const plural = /(?:eau|au|eu)$/.test(noun)
              ? `${noun}x`
              : /al$/.test(noun)
                ? `${noun.slice(0, -2)}aux`
                : `${noun}s`
            const at = m.index + m[0].length - noun.length
            return issue(
              at,
              at + noun.length,
              'fr-plural',
              T(
                loc,
                `After “${det}”, the word is plural: “${plural}”.`,
                `Après « ${det} », le mot se met au pluriel : « ${plural} ».`,
              ),
              [plural],
            )
          },
        ),
    },
    {
      id: 'fr-conjugation',
      run: (text, _l, loc) => {
        const row = (find, fix, why) =>
          scan(text, find, (m) => {
            const [, subj, verb] = m
            if (
              new RegExp(
                `^(?:${PRONOUNS_AFTER}|toutes|seules|mêmes|même|toute|seule|autre|autres|aussi|comme|que|qui|presque)$`,
                'i',
              ).test(verb)
            )
              return null
            const before = text.slice(0, m.index)
            if (
              /(?:\s|^)(?:est|était|sera|serait|fut|a|ai|as|ont|avait|avaient|s['’]est)\s+$/i.test(
                before,
              ) &&
              /^tu$/i.test(subj)
            )
              return null
            const f = fix(verb)
            const at = m.index + m[0].length - verb.length
            return issue(
              at,
              at + verb.length,
              'fr-conjugation',
              T(loc, why.en(subj, f), why.fr(subj, f)),
              [f],
            )
          })
        return [
          ...row(re('(ils|elles)\\s+(\\p{Ll}+e)'), (v) => `${v}nt`, {
            en: (s, f) => `With “${s}”, the verb ends in -nt: “${f}”.`,
            fr: (s, f) => `Avec « ${s} », le verbe se termine par -nt : « ${f} ».`,
          }),
          ...row(re('(ils|elles)\\s+(\\p{Ll}+es)'), (v) => `${v.slice(0, -1)}nt`, {
            en: (s, f) => `With “${s}”, the verb ends in -nt: “${f}”.`,
            fr: (s, f) => `Avec « ${s} », le verbe se termine par -nt : « ${f} ».`,
          }),
          ...row(re('(tu)\\s+(\\p{Ll}+e)'), (v) => `${v}s`, {
            en: (s, f) => `With “${s}”, the verb ends in -s: “${f}”.`,
            fr: (s, f) => `Avec « ${s} », le verbe se termine par -s : « ${f} ».`,
          }),
          ...row(re('(je)\\s+(\\p{Ll}+[^s]es)'), (v) => v.slice(0, -1), {
            en: (s, f) => `With “${s}”, the verb has no -s here: “${f}”.`,
            fr: (s, f) => `Avec « ${s} », le verbe ne prend pas de -s ici : « ${f} ».`,
          }),
        ]
      },
    },
    {
      id: 'fr-quel-que',
      run: (text, _l, loc) =>
        scan(text, re('quelques?\\s+(soi(?:en)?t)'), (m) => {
          const pl = m[1] === 'soient'
          const fixes = pl
            ? ['quels que soient', 'quelles que soient']
            : ['quel que soit', 'quelle que soit']
          return issue(
            m.index,
            m.index + m[0].length,
            'fr-quel-que',
            T(
              loc,
              'Before “être”, it is written in two words, agreeing with the subject.',
              'Devant « être », on écrit « quel que » en deux mots, accordé au sujet.',
            ),
            fixes.map((f) => keepCase(m[0], f)),
          )
        }),
    },
    {
      id: 'fr-apres-que',
      run: (text, _l, loc) =>
        scan(
          text,
          re(
            "après\\s+qu(?:e\\s+|['’])\\s*(?:je|j['’]|tu|il|elle|on|nous|vous|ils|elles)\\s+(soi[st]|soient|ai[st]|aient|fasse|fassent|puisse|puissent|vienne|viennent|parte|partent)",
          ),
          (m) =>
            issue(
              m.index,
              m.index + m[0].length,
              'fr-apres-que',
              T(
                loc,
                '“Après que” takes the indicative, not the subjunctive.',
                '« Après que » se construit avec l’indicatif, pas le subjonctif.',
              ),
            ),
        ),
    },
    {
      id: 'fr-si-conditional',
      run: (text, _l, loc) =>
        scan(
          text,
          /(?:^|[.!?…»]\s+|—\s*)(?:Si\s+(?:je|tu|il|elle|on|nous|vous|ils|elles)\s+|S['’]ils?\s+|Si\s+j['’])(?:(\p{Ll}+)\s+)?(\p{Ll}+)/gu,
          (m) => {
            // "Si je le ferais": the verb may come after a pronoun.
            const verb = [m[1], m[2]].find((w) => w && CONDITIONAL.test(w))
            if (!verb) return null
            const at = m.index + m[0].lastIndexOf(verb)
            return issue(
              at,
              at + verb.length,
              'fr-si-conditional',
              T(
                loc,
                'After “si” (if), French uses the imperfect, not the conditional.',
                'Après « si » de condition, l’imparfait et non le conditionnel.',
              ),
            )
          },
        ),
    },
    {
      id: 'fr-malgre-que',
      run: (text, _l, loc) =>
        scan(text, re("malgré\\s+qu(?:e|['’])"), (m) =>
          issue(
            m.index,
            m.index + 6,
            'fr-malgre-que',
            T(loc, '“Bien que” is the written form.', '« Bien que » est la forme recommandée.'),
            [keepCase(m[0], 'bien')],
          ),
        ),
    },
    {
      id: 'fr-pleonasm',
      run: (text, _l, loc) =>
        PLEONASMS.flatMap(([long, short]) =>
          scan(text, re(words([long, long.replace(/’/g, "'")])), (m) =>
            issue(
              m.index,
              m.index + m[0].length,
              'fr-pleonasm',
              T(
                loc,
                `A pleonasm: “${short}” says it already.`,
                `Pléonasme : « ${short} » le dit déjà.`,
              ),
              [keepCase(m[0], short)],
            ),
          ),
        ),
    },
    {
      id: 'fr-anglicism',
      run: (text, _l, loc) =>
        ANGLICISMS.flatMap(([wrong, right]) =>
          scan(text, re(words([wrong])), (m) =>
            issue(
              m.index,
              m.index + m[0].length,
              'fr-anglicism',
              T(
                loc,
                `An anglicism: “${right}” is the French turn.`,
                `Anglicisme : on dit « ${right} ».`,
              ),
              [keepCase(m[0], right)],
            ),
          ),
        ),
    },
    {
      id: 'fr-cliche',
      run: (text, _l, loc) =>
        scan(text, re(words(FR_CLICHES)), (m) =>
          issue(
            m.index,
            m.index + m[0].length,
            'fr-cliche',
            T(loc, `“${m[0]}” is a cliché.`, `« ${m[0]} » est un cliché.`),
          ),
        ),
    },
  ]

  const RULES = { en: [...shared, ...english], fr: [...shared, ...french] }

  /** Every issue in one paragraph, in reading order, with no two on the same span. */
  function check(text, language, locale, spelling) {
    const seen = new Set()
    const out = []
    for (const r of RULES[language] || []) {
      let found
      try {
        found = r.run(text, language, locale, spelling)
      } catch {
        continue
      }
      for (const i of found) {
        const key = `${i.start}:${i.end}`
        if (seen.has(key)) continue
        seen.add(key)
        out.push(i)
      }
    }
    return out.sort((a, b) => a.start - b.start || a.end - b.end)
  }

  definePlugin((shiro) => {
    shiro.checkers.register('grammar', ({ language, spelling, locale, paragraphs }) =>
      paragraphs.flatMap((text, paragraph) =>
        check(text, language, locale, spelling).map((i) => ({ paragraph, ...i })),
      ),
    )
  })
})()
