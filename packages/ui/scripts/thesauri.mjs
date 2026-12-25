// Writes the thesauri (thesauri/<package>/*.thesaurus) and their catalogue
// (src/dictionaries/thesauri.json). Like spelling dictionaries they are never bundled: Write
// downloads one on the writer's click, from Shiro's mirror, and keeps it only if it matches here.
//   English: WordNet 3.1 (the `wordnet-db` package pinned in devDependencies), with WordNet 3.0's
//            irregular forms (scripts/wordnet/*.exc). Synonyms, opposites, related words and
//            definitions with an example.
//   French:  two files, each under its own licence, which the reader merges.
//            wiktionnaire.thesaurus: the Wiktionnaire (CC BY-SA 4.0), as kaikki.org extracts it
//            with Wiktextract (raw-wiktextract-data.jsonl.gz from kaikki.org/frwiktionary, checked
//            against WIKT_SHA256). Meanings with their definition, an example, synonyms,
//            opposites, and the inflected forms the reader's rules miss ("fut", être). kaikki.org
//            replaces the extract every week: to move to a newer one, set WIKT_DUMP and
//            WIKT_SHA256 to it.
//            index.thesaurus: the LibreOffice thesaurus (thes_fr.dat, Dicollecte, LGPL-2.1+),
//            synonyms only. It is not on npm; pass its path, checked against FR_SHA256. It comes
//            in LibreOffice's dictionaries (fr_FR/thes_fr.dat, 24.2) and in Debian's mythes-fr
//            package (/usr/share/mythes/thes_fr.dat).
//   pnpm --filter @shiro/ui thesauri [--fr <thes_fr.dat>] [--wiktionnaire <extract>] [--mirror <dir>]
// Without --fr or --wiktionnaire, that French file in thesauri/ is kept as it is. The output is the
// same byte for byte on every run, so the catalogue's checksums only change with the sources. The
// script imports src/thesaurus/candidates.ts, so it needs a Node that runs TypeScript (22.18 or
// later).
//
// Each file is zlib-compressed text (src/thesaurus/format.ts reads it):
//   shiro-thesaurus 1 <tab> lang <tab> source <tab> licence
//   <n senses>, then one line each: pos <tab> definition <tab> example <tab> words <tab> antonyms <tab> related
//   <n words>,  then one line each: word <tab> sense ids, base 36, comma separated, commonest first
//   <n forms>,  then one line each: inflected form <tab> base word(s), `|` separated
// Words within a field are `|` separated. A sense's words include the word looked up; the reader
// leaves it out.
import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { readFile, writeFile } from 'node:fs/promises'
import { createInterface } from 'node:readline'
import { createGunzip } from 'node:zlib'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { unzlibSync, zlibSync } from 'fflate'
import { candidates } from '../src/thesaurus/candidates.ts'
import { entry, mirrorDir, writeCatalogue } from './catalogue.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const out = join(here, '../thesauri')

/** The format's revision: the last part of each version, bumped when the format changes. */
const FORMAT = 1
/** thes_fr.dat as shipped in LibreOffice 24.2 (Debian mythes-fr 1:24.2.1-1). */
const FR_SHA256 = 'a28216ddcf499f377979ec1d876472a53527a6450744cd1219b4d04a3c854318'
/** The Wiktionnaire dump kaikki.org's extract was made from, and that extract's sha256. */
const WIKT_DUMP = '2026-10-01'
const WIKT_SHA256 = 'fdc0acd0dc33cb98323479bfc95ae17563f0e706868e7bef2413693b635354e3'
/** Longest definition and example kept, in characters. */
const WIKT_DEFINITION = 200
const WIKT_EXAMPLE = 100
/** Meanings kept per part of speech and per word, the commonest first. */
const WIKT_SENSES = 8
const WIKT_WORD_SENSES = 16

const THESAURI = {
  'thesaurus-en': { name: 'shiro-thesaurus-en', license: 'WordNet', files: ['index.thesaurus'] },
  'thesaurus-fr': {
    name: 'shiro-thesaurus-fr',
    version: `24.2.1-${WIKT_DUMP.replace(/-/g, '')}-${FORMAT}`,
    license: 'CC-BY-SA-4.0 AND LGPL-2.1-or-later',
    // Meanings first: the reader merges the synonyms into them.
    files: ['wiktionnaire.thesaurus', 'index.thesaurus'],
  },
}

const args = process.argv.slice(2)
const frPath = args.includes('--fr') ? args[args.indexOf('--fr') + 1] : null
const wiktPath = args.includes('--wiktionnaire') ? args[args.indexOf('--wiktionnaire') + 1] : null

const clean = (s) => s.replace(/[\t\n|]/g, ' ').trim()
const join36 = (ids) => ids.map((i) => i.toString(36)).join(',')

function write(name, header, senses, index, forms, file = 'index.thesaurus') {
  const lines = [
    header.join('\t'),
    String(senses.length),
    ...senses.map((s) =>
      [
        s.pos,
        clean(s.definition ?? ''),
        clean(s.example ?? ''),
        s.words.map(clean).join('|'),
        (s.antonyms ?? []).map(clean).join('|'),
        (s.related ?? []).map(clean).join('|'),
      ].join('\t'),
    ),
    String(index.length),
    ...index.map(([w, ids]) => `${w}\t${join36(ids)}`),
    String(forms.length),
    ...forms.map(([f, bases]) => `${f}\t${bases.join('|')}`),
  ]
  const text = new TextEncoder().encode(lines.join('\n') + '\n')
  const data = zlibSync(text, { level: 9 })
  const sha = createHash('sha256').update(data).digest('hex')
  console.log(
    `${name}: ${senses.length} senses, ${index.length} words, ${data.length} bytes, ${sha}`,
  )
  return writeFile(join(out, name, file), data)
}

// ------------------------------------------------------------------------------------- English

async function english() {
  const dict = join(here, '../node_modules/wordnet-db/dict')
  const POS = { noun: 'n', verb: 'v', adj: 'a', adv: 'r' }
  /** Synsets by `pos:offset` (satellites are filed with adjectives). */
  const synsets = new Map()
  const word = (w) => w.replace(/\(.*\)$/, '').replace(/_/g, ' ')
  for (const [file, pos] of Object.entries(POS)) {
    const text = await readFile(join(dict, `data.${file}`), 'utf8')
    for (const line of text.split('\n')) {
      if (!line || line.startsWith(' ')) continue
      const [head, gloss = ''] = line.split(' | ')
      const f = head.trim().split(' ')
      const offset = f[0]
      const type = f[2]
      const n = parseInt(f[3], 16)
      const words = []
      for (let i = 0; i < n; i++) words.push(word(f[4 + i * 2]))
      let at = 4 + n * 2
      const pc = parseInt(f[at++], 10)
      const pointers = []
      for (let i = 0; i < pc; i++) {
        const [sym, off, p, st] = f.slice(at, at + 4)
        at += 4
        pointers.push({
          sym,
          to: `${p === 's' ? 'a' : p}:${off}`,
          source: parseInt(st.slice(0, 2), 16),
          target: parseInt(st.slice(2), 16),
        })
      }
      const g = gloss.trim()
      const cut = g.indexOf('; "')
      const definition = (cut < 0 ? g : g.slice(0, cut)).replace(/;\s*$/, '').trim()
      const example = cut < 0 ? '' : (g.slice(cut + 2).match(/"([^"]+)"/)?.[1] ?? '')
      synsets.set(`${pos}:${offset}`, { pos, type, words, pointers, definition, example })
    }
  }

  const wordOf = (key, n) => synsets.get(key)?.words[n - 1]
  const antonymsOf = (s) =>
    s.pointers.filter((p) => p.sym === '!').map((p) => wordOf(p.to, p.target) ?? '')
  const ids = new Map()
  const senses = []
  for (const [key, s] of synsets) {
    let antonyms = antonymsOf(s)
    // A satellite ("blissful") has the antonyms of the adjective it hangs from ("happy").
    if (s.type === 's' && !antonyms.length)
      for (const p of s.pointers)
        if (p.sym === '&' && synsets.get(p.to)) antonyms.push(...antonymsOf(synsets.get(p.to)))
    const lower = new Set(s.words.map((w) => w.toLowerCase()))
    antonyms = [...new Set(antonyms.filter(Boolean))]
    // Related: similar adjectives, see-also, and the broader term of a noun or verb.
    const related = []
    for (const p of s.pointers) {
      if (!['&', '^', '@', '@i'].includes(p.sym)) continue
      const t = synsets.get(p.to)
      if (!t) continue
      related.push(...(p.target ? [t.words[p.target - 1]] : t.words.slice(0, 2)))
    }
    const rel = [...new Set(related)].filter(
      (w) => w && !lower.has(w.toLowerCase()) && !antonyms.includes(w),
    )
    ids.set(key, senses.length)
    senses.push({
      pos: s.pos,
      definition: s.definition,
      example: s.example,
      words: [...new Set(s.words)],
      antonyms,
      related: rel.slice(0, 12),
    })
  }

  /** Each word's senses, the commonest part of speech first, then WordNet's order. */
  const byWord = new Map()
  for (const [file, pos] of Object.entries(POS)) {
    const text = await readFile(join(dict, `index.${file}`), 'utf8')
    for (const line of text.split('\n')) {
      if (!line || line.startsWith(' ')) continue
      const f = line.trim().split(' ')
      const lemma = f[0].replace(/_/g, ' ')
      const count = parseInt(f[2], 10)
      const pc = parseInt(f[3], 10)
      const tagged = parseInt(f[5 + pc], 10)
      const offsets = f.slice(6 + pc, 6 + pc + count)
      const list = offsets.map((o) => ids.get(`${pos}:${o}`)).filter((i) => i !== undefined)
      const e = byWord.get(lemma) ?? []
      e.push({ pos, tagged, list })
      byWord.set(lemma, e)
    }
  }
  const order = 'nvar'
  const index = [...byWord]
    .map(([w, groups]) => [
      w,
      groups
        .sort((a, b) => b.tagged - a.tagged || order.indexOf(a.pos) - order.indexOf(b.pos))
        .flatMap((g) => g.list),
    ])
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))

  const forms = new Map()
  for (const file of ['noun', 'verb', 'adj']) {
    const text = await readFile(join(here, `wordnet/${file}.exc`), 'utf8')
    for (const line of text.split('\n')) {
      const [form, ...bases] = line.trim().split(' ')
      if (!form || !bases.length) continue
      const f = form.replace(/_/g, ' ')
      const known = bases.map((b) => b.replace(/_/g, ' ')).filter((b) => byWord.has(b) && b !== f)
      if (known.length) forms.set(f, [...new Set([...(forms.get(f) ?? []), ...known])])
    }
  }
  const formList = [...forms].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
  await write(
    THESAURI['thesaurus-en'].name,
    ['shiro-thesaurus 1', 'en', 'WordNet 3.1', 'WordNet'],
    senses,
    index,
    formList,
  )
}

// -------------------------------------------------------------------------------------- French

const FR_POS = {
  Nom: 'n',
  Verbe: 'v',
  Adjectif: 'a',
  Adverbe: 'r',
  Interjection: 'i',
  Pronom: 'pro',
  Preposition: 'prep',
  Determinant: 'det',
  Conjonction: 'conj',
}

async function french() {
  if (!frPath) {
    console.log('French: kept as it is (pass --fr <path to thes_fr.dat> to write it again)')
    return
  }
  const raw = await readFile(frPath)
  const sha = createHash('sha256').update(raw).digest('hex')
  if (sha !== FR_SHA256) throw new Error(`thes_fr.dat is not the pinned version (${sha})`)
  const lines = raw.toString('utf8').split('\n')
  const senses = []
  const byWord = new Map()
  // MyThes: `word|count`, then `count` lines of `(pos)|synonym|synonym…`.
  for (let i = 1; i < lines.length; i++) {
    const head = lines[i]
    if (!head) continue
    const [w, n] = head.split('|')
    const count = parseInt(n, 10)
    const list = []
    for (let k = 0; k < count; k++) {
      const [p, ...words] = lines[++i].split('|')
      const pos = p
        .replace(/[()]/g, '')
        .split(' ')
        .map((x) => FR_POS[x])
        .filter(Boolean)
        .join(' ')
      const syn = [...new Set(words.map((x) => x.trim()).filter((x) => x && x !== w))]
      if (!syn.length) continue
      list.push(senses.length)
      senses.push({ pos, words: [w, ...syn] })
    }
    if (list.length) byWord.set(w.toLowerCase(), [...(byWord.get(w.toLowerCase()) ?? []), ...list])
  }
  const index = [...byWord].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
  await write(
    THESAURI['thesaurus-fr'].name,
    ['shiro-thesaurus 1', 'fr', 'Dicollecte thesaurus (LibreOffice 24.2)', 'LGPL-2.1+'],
    senses,
    index,
    [],
  )
}

// --------------------------------------------------------------------------- French, Wiktionnaire

/** Wiktextract's parts of speech, as the format writes them. Proper nouns, affixes and symbols are left out. */
const WIKT_POS = {
  noun: 'n',
  verb: 'v',
  adj: 'a',
  adv: 'r',
  intj: 'i',
  onomatopoeia: 'i',
  pron: 'pro',
  prep: 'prep',
  postp: 'prep',
  det: 'det',
  article: 'det',
  num: 'det',
  conj: 'conj',
  phrase: '',
  proverb: '',
}

/** Usage labels, in front of a definition as the Wiktionnaire writes them: (Figuré). */
const WIKT_TAGS = {
  figuratively: 'Figuré',
  dated: 'Vieilli',
  obsolete: 'Désuet',
  archaic: 'Archaïsme',
  familiar: 'Familier',
  informal: 'Familier',
  'very-familiar': 'Très familier',
  colloquial: 'Populaire',
  slang: 'Argot',
  vulgar: 'Vulgaire',
  offensive: 'Injurieux',
  pejorative: 'Péjoratif',
  literary: 'Littéraire',
  formal: 'Soutenu',
  poetic: 'Poétique',
  ironic: 'Ironique',
  childish: 'Enfantin',
  euphemism: 'Euphémisme',
  rare: 'Rare',
  neologism: 'Néologisme',
  Anglicism: 'Anglicisme',
}

/** A definition, without what is left of the templates the extract could not read. */
function gloss(text) {
  return text
    .replace(/\^\([^)]*\)/g, '')
    .replace(/\(\s*\)/g, '')
    .replace(/\s+([,.;:)])/g, (_, p) => (p === ';' || p === ':' ? ` ${p}` : p))
    .replace(/^(?:ou\s*)?[,;:.]\s*/i, '')
    .replace(/\s+/g, ' ')
    .trim()
}

const short = (text, max) => {
  if (text.length <= max) return text
  const cut = text.lastIndexOf(' ', max - 1)
  return `${text.slice(0, cut > max / 2 ? cut : max - 1).replace(/[\s,;:]+$/, '')}…`
}

/** The words of an entry's synonyms or opposites, attached to the meaning they belong to. */
function attach(list, senses, key) {
  for (const x of list ?? []) {
    const w = x.word?.trim()
    if (!w || /[|\t]/.test(w)) continue
    let to = null
    const i = parseInt(x.sense_index, 10)
    if (i >= 1 && i <= senses.length) to = senses[i - 1]
    else if (x.sense) {
      // The sense is named, not numbered: the definition sharing most of its words.
      const words = new Set(
        x.sense
          .toLowerCase()
          .split(/[^\p{L}]+/u)
          .filter((s) => s.length > 2),
      )
      let best = 0
      for (const s of senses) {
        const n = s.definition
          .toLowerCase()
          .split(/[^\p{L}]+/u)
          .filter((g) => words.has(g)).length
        if (n > best) [to, best] = [s, n]
      }
    }
    // Not tied to a meaning: the Wiktionnaire lists them for the word's main one.
    to ??= senses[0]
    if (to && !to[key].includes(w) && !to.words.includes(w)) to[key].push(w)
  }
}

async function wiktionnaire() {
  if (!wiktPath) {
    console.log(
      'Wiktionnaire: kept as it is (pass --wiktionnaire <path to raw-wiktextract-data.jsonl.gz>)',
    )
    return
  }
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(wiktPath)) hash.update(chunk)
  const sha = hash.digest('hex')
  if (sha !== WIKT_SHA256)
    throw new Error(`The Wiktionnaire extract is not the pinned one (${sha})`)

  // The words a writer meets: those the French spelling dictionary knows (dictionary-fr, pinned in
  // devDependencies) or Dicollecte has synonyms for. The Wiktionnaire's long tail (taxonomy,
  // dialects, old spellings) would make the file four times larger.
  const dicollecte = new Set(await dicollecteWords())
  const lexicon = new Set(dicollecte)
  const dic = await readFile(join(here, '../node_modules/dictionary-fr/index.dic'), 'utf8')
  for (const line of dic.split('\n').slice(1)) {
    const stem = line.split('/')[0].split(/\s/)[0].toLowerCase()
    if (stem) lexicon.add(stem)
  }

  const senses = []
  const byWord = new Map()
  const forms = new Map()
  const lines = createInterface({ input: createReadStream(wiktPath).pipe(createGunzip()) })
  for await (const line of lines) {
    if (!line.includes('"lang_code": "fr"')) continue
    const e = JSON.parse(line)
    const w = e.word
    if (e.lang_code !== 'fr' || !w || w !== w.toLowerCase() || /[|\t]/.test(w)) continue
    if (!(e.pos in WIKT_POS)) continue
    const own = []
    for (const s of e.senses ?? []) {
      const tags = s.tags ?? []
      // An inflected or other spelling ("chevaux", plural of cheval) is a form, not a meaning.
      const bases = [...(s.form_of ?? []), ...(s.alt_of ?? [])]
        .map((b) => b.word?.trim())
        .filter((b) => b && b !== w && b === b.toLowerCase())
      if (tags.includes('form-of') || tags.includes('alt-of')) {
        if (bases.length) forms.set(w, [...new Set([...(forms.get(w) ?? []), ...bases])])
        continue
      }
      const text = gloss(s.glosses?.at(-1) ?? '')
      if (!text || tags.includes('no-gloss')) continue
      const labels = [
        ...new Set([...tags.map((t) => WIKT_TAGS[t]), ...(s.raw_tags ?? [])].filter(Boolean)),
      ].slice(0, 2)
      const definition = short(
        `${labels.map((l) => `(${l}) `).join('')}${text.replace(/^./, (c) => c.toUpperCase())}`,
        WIKT_DEFINITION,
      )
      // Only the Wiktionnaire's own examples: a quotation keeps its author's rights.
      const example =
        (s.examples ?? []).find((x) => !x.ref && x.text && x.text.length <= WIKT_EXAMPLE)?.text ??
        ''
      own.push({ pos: WIKT_POS[e.pos], definition, example, words: [w], antonyms: [], related: [] })
    }
    if (!own.length || !lexicon.has(w)) continue
    attach(e.synonyms, own, 'words')
    attach(e.antonyms, own, 'antonyms')
    const ids = byWord.get(w) ?? []
    for (const s of own.slice(
      0,
      Math.max(0, Math.min(WIKT_SENSES, WIKT_WORD_SENSES - ids.length)),
    )) {
      ids.push(senses.length)
      senses.push(s)
    }
    byWord.set(w, ids)
  }

  // Inflected forms the reader's own rules would not find: "fut" finds être, "mangeait" manger.
  // A form that is a word in its own right is looked up as itself.
  const known = new Set([...byWord.keys(), ...dicollecte])
  const first = (form) => candidates(form, 'fr').find((c) => known.has(c))
  const formList = [...forms]
    .filter(([f]) => !known.has(f))
    .map(([f, bases]) => [f, bases.filter((b) => known.has(b))])
    .filter(([f, bases]) => bases.length && !(bases.length === 1 && first(f) === bases[0]))
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
  const index = [...byWord].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
  await write(
    THESAURI['thesaurus-fr'].name,
    ['shiro-thesaurus 1', 'fr', `Wiktionnaire (${WIKT_DUMP})`, 'CC-BY-SA-4.0'],
    senses,
    index,
    formList,
    'wiktionnaire.thesaurus',
  )
}

/** The words the Dicollecte file has entries for. */
async function dicollecteWords() {
  const file = join(out, THESAURI['thesaurus-fr'].name, 'index.thesaurus')
  const lines = new TextDecoder().decode(unzlibSync(await readFile(file))).split('\n')
  const n = parseInt(lines[1], 10)
  const words = parseInt(lines[2 + n], 10)
  return lines.slice(3 + n, 3 + n + words).map((l) => l.slice(0, l.indexOf('\t')))
}

await english()
await french()
await wiktionnaire()

const wordnet = JSON.parse(
  await readFile(join(here, '../node_modules/wordnet-db/package.json'), 'utf8'),
)
THESAURI['thesaurus-en'].version = `${wordnet.version}-${FORMAT}`
const mirror = mirrorDir()
const catalogue = {}
for (const [id, t] of Object.entries(THESAURI))
  catalogue[id] = await entry({
    kind: 'thesaurus',
    root: join(out, t.name),
    ...t,
    npm: false,
    mirror,
  })
await writeCatalogue('thesauri.json', catalogue, mirror)
