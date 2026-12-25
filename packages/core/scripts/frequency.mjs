// Builds the word frequency ranks of the prose report's rare word check
// (src/prose/frequency-data.ts) from two sources, for English and French:
//
// - Wikipedia word counts by Ilya Semenov, MIT licence:
//   https://github.com/IlyaSemenov/wikipedia-word-frequency (results/enwiki-2023-04-13.txt and
//   results/frwiki-2022-08-29.txt). Encyclopedic: modern and learned words.
// - Our own counts over public domain fiction from Project Gutenberg (about 340 books per
//   language, a half in English and a quarter in French for children; their ids are listed in
//   the generated file). Everyday and concrete words: animals, food, the house, feelings. Ranked
//   twice: over all the books, and over the children's books (`<books>/kids` and
//   `<books>/adult`, one `<id>.txt` per book).
//
// A word ranks by the best of its three ranks, a little lower when Wikipedia ranks it far lower.
// Words a child knows that neither source ranks well (mum, okay, tummy) are added by hand,
// and archaic words common in old books (thou, ere) keep only their Wikipedia rank. Names are
// left out: the books are counted in lower case only, and Wikipedia words the spelling
// dictionary knows only with a capital (london) are dropped.
//
// Run after changing the sources or the rules in src/prose/forms.ts:
//   pnpm --filter @shiro/core frequency --wiki-en enwiki.txt --wiki-fr frwiki.txt \
//     --books-en gutenberg/en --books-fr gutenberg/fr --dic-en en/index.dic --dic-fr fr/index.dic
// (the .dic files are the hunspell dictionaries of dictionary-en and dictionary-fr).
import { readdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createJiti } from 'jiti'
import * as prettier from 'prettier'

const jiti = createJiti(import.meta.url)
const { baseForms } = await jiti.import('../src/prose/forms.ts')

/** Ranks kept: the rare word cutoff goes no further. */
const SIZE = 25000
/** Ranks are stored in buckets of this many. */
const BUCKET = 100

const args = Object.fromEntries(
  process.argv
    .slice(2)
    .reduce(
      (acc, a, i, all) => (a.startsWith('--') ? [...acc, [a.slice(2), all[i + 1]]] : acc),
      [],
    ),
)

const fold = (s) => s.toLowerCase().replace(/[’‘`]/g, "'").replace(/œ/g, 'oe').replace(/æ/g, 'ae')
const ELISION = /^(l|d|j|m|t|s|n|c|qu|jusqu|lorsqu|puisqu|quoiqu)'(?=\p{L})/u
const norm = (w, lang) => (lang === 'fr' ? w.replace(ELISION, '') : w.replace(/'s$/, ''))
const LETTERS = {
  en: /^[a-z]+(?:['-][a-z]+)*$/,
  fr: /^[a-zàâäçéèêëîïôöùûüÿ]+(?:['-][a-zàâäçéèêëîïôöùûüÿ]+)*$/,
}
const VOWEL = /[aeiouyàâäéèêëîïôöùûüÿ]/

/** Words a young reader knows that neither source ranks high enough. */
const CORE = {
  en: `mom mommy mum mummy dad daddy grandma grandpa granny nana papa kid kids okay ok hi hey bye
    yeah yes wow oops yay ouch yuck yummy tummy belly hug kiss cuddle cookie cupcake candy snack
    pizza pasta sandwich cereal juice milkshake popcorn chocolate ice cream lunch dinner breakfast
    toy toys teddy doll ball bike scooter kite puzzle game games crayon crayons pencil sticker
    homework school teacher classroom playground recess lunchbox backpack bus friend friends
    bedtime pajamas pyjamas bath potty diaper nap blanket pillow bed bedroom kitchen bathroom
    garden yard sofa couch tv television phone computer tablet video cartoon movie robot
    dinosaur dragon monster pirate princess fairy witch wizard superhero ghost
    puppy kitten bunny rabbit duck frog pig cow horse sheep goat chicken hen owl bear fox wolf
    lion tiger monkey elephant giraffe zebra mouse snake turtle fish shark whale dolphin bird
    bee butterfly spider ant worm snail dog cat pony
    happy sad mad angry scared silly funny grumpy sleepy hungry thirsty tired sick brave shy
    giggle laugh cry smile hop jump skip run climb swim splash dig build draw paint sing dance
    cuddly fluffy sticky messy noisy smelly
    rainbow snow snowman puddle rain sun moon star stars cloud beach sand sea
    birthday party present cake candle balloon christmas holiday
    car truck train plane boat rocket tractor
    shoe shoes sock socks hat coat boots
    unicorn spaceship astronaut alien planet mermaid giant troll goblin elf castle knight
    treasure adventure magic wand spell potion
    email internet website online app laptop smartphone selfie wifi password emoji download
    screen keyboard video podcast skateboard trampoline sleepover babysitter supermarket
    grumpy cranky bossy naughty cheeky clumsy sneaky
    red blue green yellow orange pink purple brown black white grey gray
    apple banana pear orange grape strawberry cherry lemon carrot potato tomato bread butter
    cheese egg eggs milk soup jam honey sugar
    head face eye eyes ear ears nose mouth teeth tooth hair hand hands arm leg foot feet finger
    toe knee tummy back
    baby boy girl sister brother aunt uncle cousin family
    monday tuesday wednesday thursday friday saturday sunday morning night today tomorrow
    flower grass leaf leaves tree garden park farm zoo shop`,
  fr: `maman papa mamie papi papy mémé pépé tata tonton doudou bébé enfant copain copine bisou
    câlin coucou salut bonjour bonsoir merci oui ouais super génial chouette miam beurk aïe oups
    goûter dessert gâteau bonbon chocolat glace crêpe tartine biscuit pizza frites compote
    jouet jouets poupée ballon vélo trottinette puzzle jeu jeux crayon crayons feutre cahier
    cartable école maîtresse maître classe récré récréation cantine devoirs copains
    dodo sieste pyjama lit chambre bain douche couverture oreiller cuisine salon jardin
    télé téléphone ordinateur tablette dessin animé film robot
    dinosaure dragon monstre pirate princesse fée sorcière sorcier fantôme
    chiot chaton lapin canard grenouille cochon vache cheval mouton chèvre poule hibou ours
    renard loup lion tigre singe éléphant girafe zèbre souris serpent tortue poisson requin
    baleine dauphin oiseau abeille papillon araignée fourmi escargot chien chat poney
    content contente triste fâché fâchée peur rigolo rigolote drôle fatigué fatiguée malade
    courageux timide gourmand rire pleurer sourire sauter courir grimper nager jouer danser
    chanter dessiner peindre construire
    arc-en-ciel neige bonhomme flaque pluie soleil lune étoile nuage plage sable mer
    anniversaire fête cadeau bougie ballons noël vacances
    voiture camion train avion bateau fusée tracteur
    chaussure chaussures chaussette chaussettes bonnet manteau bottes
    licorne vaisseau astronaute extraterrestre planète sirène géant troll lutin elfe château
    chevalier trésor aventure magie baguette sortilège potion
    courriel mail internet site appli application portable smartphone selfie wifi
    écran clavier vidéo skate trampoline baby-sitter supermarché
    grognon bougon coquin coquine têtu têtue maladroit maladroite chipie
    rouge bleu vert jaune orange rose violet marron noir blanc gris
    pomme banane poire raisin fraise cerise citron carotte patate tomate pain beurre fromage
    oeuf oeufs lait soupe confiture miel sucre
    tête visage oeil yeux oreille nez bouche dent dents cheveux main bras jambe pied doigt
    genou ventre dos
    bébé garçon fille soeur frère tante oncle cousin cousine famille
    lundi mardi mercredi jeudi vendredi samedi dimanche matin nuit aujourd'hui demain
    fleur herbe feuille arbre jardin parc ferme zoo magasin`,
}
/** Common in old books, rare today: ranked by Wikipedia only. */
const ARCHAIC = {
  en: `thee thou thy thine hath doth art ye ere nay aye whilst wilt shalt hast dost canst couldst
    wouldst shouldst mayst thither hither whither yonder methinks perchance anon forsooth oft
    betwixt amongst amidst wherefore whence hence thence verily twas tis o'er e'en`,
  fr: `icelle icelui iceux moult céans ains oncques jadis naguère sitôt partant lors ores`,
}
const CORE_RANK = 500

async function properOnly(path) {
  if (!path) return new Set()
  const lower = new Set()
  const upper = new Set()
  for (const line of (await readFile(path, 'utf8')).split('\n').slice(1)) {
    const w = line.split('/')[0]?.trim()
    if (!w) continue
    if (w[0] !== w[0].toLowerCase()) upper.add(fold(w))
    else lower.add(fold(w))
  }
  return new Set([...upper].filter((w) => !lower.has(w)))
}

async function wiki(path, lang, proper) {
  const counts = new Map()
  const text = await readFile(path, 'utf8')
  let n = 0
  for (const line of text.split('\n')) {
    if (++n > 600000) break
    const [raw, c] = line.split(' ')
    if (!raw || !c) continue
    const w = norm(fold(raw), lang)
    if (!LETTERS[lang].test(w) || !VOWEL.test(w) || proper.has(w)) continue
    counts.set(w, (counts.get(w) ?? 0) + Number(c))
  }
  return counts
}

/**
 * The base each form counts towards as well ("chuchota" towards "chuchoter"), so a word used in
 * many forms ranks as one: the commonest of its bases in the source, if that base is not far
 * rarer than the form ("being" does not make "bee" common).
 */
function bases(counts, lang) {
  const out = new Map()
  for (const [w, c] of counts) {
    let best = null
    for (const b of baseForms(w, lang).slice(1)) {
      const n = counts.get(b)
      if (n !== undefined && n * 20 >= c && (!best || n > counts.get(best))) best = b
    }
    if (best) out.set(w, best)
  }
  return out
}

const WORD = /[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu

async function books(dirs, lang) {
  const files = []
  for (const dir of dirs)
    for (const f of (await readdir(dir)).sort()) if (f.endsWith('.txt')) files.push(join(dir, f))
  const count = new Map()
  const perBook = []
  const ids = []
  for (const f of files) {
    let text = await readFile(f, 'utf8')
    const start = text.search(/\*\*\* ?START OF[^\n]*\n/)
    const end = text.search(/\*\*\* ?END OF/)
    if (start < 0 || end < 0) continue
    text = text.slice(text.indexOf('\n', start) + 1, end)
    ids.push(Number(f.replace(/^.*\/|\.txt$/g, '')))
    const seen = new Set()
    for (const m of text.matchAll(WORD)) {
      const raw = m[0]
      // Lower case only: names stay out.
      if (raw[0] !== raw[0].toLowerCase()) continue
      const w = norm(fold(raw), lang)
      if (!LETTERS[lang].test(w) || !VOWEL.test(w)) continue
      count.set(w, (count.get(w) ?? 0) + 1)
      seen.add(w)
    }
    perBook.push(seen)
  }
  // In how many books a word is, in any of its forms (contextual diversity), then how often: a
  // word one book repeats (its hero's trade, an invented creature) stays rare.
  const base = bases(count, lang)
  const total = new Map(count)
  for (const [w, b] of base) total.set(b, total.get(b) + count.get(w))
  const docs = new Map()
  for (const seen of perBook) {
    const here = new Set(seen)
    for (const w of seen) if (base.has(w)) here.add(base.get(w))
    for (const w of here) docs.set(w, (docs.get(w) ?? 0) + 1)
  }
  const rows = [...total].filter(([w]) => docs.get(w) >= 3).map(([w, c]) => [w, docs.get(w), c])
  return { ranks: rankBy(rows), ids: ids.sort((a, b) => a - b) }
}

/** Ranks from 1, by the first number, then the second. */
function rankBy(rows) {
  rows.sort((a, b) => b[1] - a[1] || b[2] - a[2])
  return new Map(rows.map(([w], i) => [w, i + 1]))
}

const words = (s) => s.trim().split(/\s+/).map(fold)

async function build(lang) {
  const proper = await properOnly(args[`dic-${lang}`])
  const counts = await wiki(args[`wiki-${lang}`], lang, proper)
  const total = new Map(counts)
  for (const [form, b] of bases(counts, lang)) total.set(b, total.get(b) + counts.get(form))
  const w = rankBy([...total].map(([word, c]) => [word, c, 0]))
  const dir = args[`books-${lang}`]
  const { ranks: g, ids } = await books([join(dir, 'kids'), join(dir, 'adult')], lang)
  const { ranks: k } = await books([join(dir, 'kids')], lang)
  const archaic = new Set(words(ARCHAIC[lang]))
  const score = new Map()
  for (const word of new Set([...w.keys(), ...g.keys()])) {
    const a = w.get(word) ?? Infinity
    const old = archaic.has(word)
    const lo = Math.min(
      a,
      old ? Infinity : Math.min(g.get(word) ?? Infinity, k.get(word) ?? Infinity),
    )
    if (!Number.isFinite(lo)) continue
    // Ranked well in old books only: a little rarer, since Wikipedia is today's language.
    score.set(word, lo * Math.min(a / lo, 20) ** 0.15)
  }
  for (const word of words(CORE[lang]))
    score.set(word, Math.min(score.get(word) ?? Infinity, CORE_RANK))
  const ranked = [...score].sort((a, b) => a[1] - b[1]).slice(0, SIZE)
  // A form found through a commoner base ("dogs" through "dog") is left out.
  const bucketOf = (rank) => Math.floor((rank - 1) / BUCKET)
  const kept = new Map()
  ranked.forEach(([word], i) => {
    const b = bucketOf(i + 1)
    const via = baseForms(word, lang)
      .slice(1)
      .map((f) => kept.get(f))
      .filter((x) => x !== undefined)
    if (via.length && Math.min(...via) <= b) return
    kept.set(word, b)
  })
  const buckets = Array.from({ length: Math.ceil(SIZE / BUCKET) }, () => [])
  for (const [word, b] of kept) buckets[b].push(word)
  console.error(
    `${lang}: ${w.size} Wikipedia words, ${g.size} words from ${ids.length} books, ${kept.size} kept of ${ranked.length}`,
  )
  return { data: buckets.map((b) => b.sort().join(' ')).join('|'), ids }
}

/** Gutenberg ids as comment lines. */
const idLines = (ids) => {
  const out = []
  let line = '//'
  for (const id of ids) {
    if (line.length > 90) {
      out.push(line)
      line = '//'
    }
    line += ` ${id}`
  }
  return [...out, line].join('\n')
}

const en = await build('en')
const fr = await build('fr')
const body = `// Generated by packages/core/scripts/frequency.mjs; do not edit by hand.
//
// How common words are, for the prose report's rare word check, in buckets of ${BUCKET} ranks
// separated by "|", most common first, ${SIZE} ranks in all. A form reached from a commoner base
// (src/prose/forms.ts) is left out. Sources: Wikipedia word counts by Ilya Semenov (MIT licence,
// https://github.com/IlyaSemenov/wikipedia-word-frequency), and counts over public domain books
// from Project Gutenberg (https://www.gutenberg.org), made for Shiro. MIT licence, as the package.
//
// Gutenberg ids, English:
${idLines(en.ids)}
// French:
${idLines(fr.ids)}

export const FREQUENCY_BUCKET = ${BUCKET}
export const FREQUENCY_RANKS: Partial<Record<'en' | 'fr' | 'de' | 'es', string>> = {
  en: ${JSON.stringify(en.data)},
  fr: ${JSON.stringify(fr.data)},
}
`
const target = new URL('../src/prose/frequency-data.ts', import.meta.url)
const options = await prettier.resolveConfig(fileURLToPath(target))
await writeFile(target, await prettier.format(body, { ...options, parser: 'typescript' }))
