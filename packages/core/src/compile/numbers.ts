// Chapter and part numbers as words or roman numerals, in English, French, German and Spanish.

const EN_ONES = [
  'zero',
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
  'eleven',
  'twelve',
  'thirteen',
  'fourteen',
  'fifteen',
  'sixteen',
  'seventeen',
  'eighteen',
  'nineteen',
]
const EN_TENS = [
  '',
  '',
  'twenty',
  'thirty',
  'forty',
  'fifty',
  'sixty',
  'seventy',
  'eighty',
  'ninety',
]
const FR_ONES = [
  'zéro',
  'un',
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
  'dix-sept',
  'dix-huit',
  'dix-neuf',
]
const FR_TENS = [
  '',
  '',
  'vingt',
  'trente',
  'quarante',
  'cinquante',
  'soixante',
  'soixante',
  'quatre-vingt',
  'quatre-vingt',
]

function en(n: number): string {
  if (n < 20) return EN_ONES[n]!
  if (n < 100) return EN_TENS[Math.floor(n / 10)]! + (n % 10 ? `-${EN_ONES[n % 10]}` : '')
  if (n < 1000) {
    const rest = n % 100
    return `${EN_ONES[Math.floor(n / 100)]} hundred${rest ? ` and ${en(rest)}` : ''}`
  }
  return String(n)
}

function fr(n: number): string {
  if (n < 20) return FR_ONES[n]!
  if (n < 100) {
    const t = Math.floor(n / 10)
    const u = n % 10
    if (u === 1 && t < 8) return `${FR_TENS[t]} et ${t === 7 ? 'onze' : 'un'}`
    // 70-79 and 90-99 count on from 60 and 80: soixante-douze, quatre-vingt-onze.
    const unit = t === 7 || t === 9 ? u + 10 : u
    if (unit === 0) return t === 8 ? 'quatre-vingts' : FR_TENS[t]!
    return `${FR_TENS[t]}-${FR_ONES[unit]}`
  }
  if (n < 1000) {
    const h = Math.floor(n / 100)
    const rest = n % 100
    const head = h === 1 ? 'cent' : `${FR_ONES[h]} cent${rest ? '' : 's'}`
    return rest ? `${head} ${fr(rest)}` : head
  }
  return String(n)
}

const DE_ONES = [
  'null',
  'eins',
  'zwei',
  'drei',
  'vier',
  'fünf',
  'sechs',
  'sieben',
  'acht',
  'neun',
  'zehn',
  'elf',
  'zwölf',
  'dreizehn',
  'vierzehn',
  'fünfzehn',
  'sechzehn',
  'siebzehn',
  'achtzehn',
  'neunzehn',
]
const DE_TENS = [
  '',
  '',
  'zwanzig',
  'dreißig',
  'vierzig',
  'fünfzig',
  'sechzig',
  'siebzig',
  'achtzig',
  'neunzig',
]

/** German writes a number as one word: "einundzwanzig", "hundertzwei". */
function de(n: number): string {
  if (n < 20) return DE_ONES[n]!
  // "ein" inside a compound: einundzwanzig, einhundert.
  const unit = (u: number) => (u === 1 ? 'ein' : DE_ONES[u]!)
  if (n < 100) {
    const u = n % 10
    return `${u ? `${unit(u)}und` : ''}${DE_TENS[Math.floor(n / 10)]}`
  }
  if (n < 1000) {
    const h = Math.floor(n / 100)
    const rest = n % 100
    return `${h === 1 ? '' : unit(h)}hundert${rest ? de(rest) : ''}`
  }
  return String(n)
}

/** A German ordinal, masculine, as a heading starts with it: "Erster Teil", "Zwanzigster Teil". */
export function germanOrdinal(n: number): string {
  if (n >= 100 && n % 100 && n % 100 < 20) {
    const h = Math.floor(n / 100)
    return `${h === 1 ? '' : de(h).replace(/s$/, '')}hundert${germanOrdinal(n % 100)}`
  }
  if (n === 1) return 'erster'
  if (n === 3) return 'dritter'
  if (n === 7) return 'siebter'
  if (n === 8) return 'achter'
  if (n < 20) return `${de(n)}ter`
  return `${de(n)}ster`
}

const ES_ONES = [
  'cero',
  'uno',
  'dos',
  'tres',
  'cuatro',
  'cinco',
  'seis',
  'siete',
  'ocho',
  'nueve',
  'diez',
  'once',
  'doce',
  'trece',
  'catorce',
  'quince',
  'dieciséis',
  'diecisiete',
  'dieciocho',
  'diecinueve',
]
const ES_TWENTIES = [
  'veinte',
  'veintiuno',
  'veintidós',
  'veintitrés',
  'veinticuatro',
  'veinticinco',
  'veintiséis',
  'veintisiete',
  'veintiocho',
  'veintinueve',
]
const ES_TENS = [
  '',
  '',
  'veinte',
  'treinta',
  'cuarenta',
  'cincuenta',
  'sesenta',
  'setenta',
  'ochenta',
  'noventa',
]
const ES_HUNDREDS = [
  '',
  'ciento',
  'doscientos',
  'trescientos',
  'cuatrocientos',
  'quinientos',
  'seiscientos',
  'setecientos',
  'ochocientos',
  'novecientos',
]

function es(n: number): string {
  if (n < 20) return ES_ONES[n]!
  if (n < 30) return ES_TWENTIES[n - 20]!
  if (n < 100) {
    const u = n % 10
    return `${ES_TENS[Math.floor(n / 10)]}${u ? ` y ${ES_ONES[u]}` : ''}`
  }
  if (n === 100) return 'cien'
  if (n < 1000) {
    const rest = n % 100
    return `${ES_HUNDREDS[Math.floor(n / 100)]}${rest ? ` ${es(rest)}` : ''}`
  }
  return String(n)
}

const ES_ORDINALS = [
  '',
  'primera',
  'segunda',
  'tercera',
  'cuarta',
  'quinta',
  'sexta',
  'séptima',
  'octava',
  'novena',
  'décima',
  'undécima',
  'duodécima',
  'decimotercera',
  'decimocuarta',
  'decimoquinta',
  'decimosexta',
  'decimoséptima',
  'decimoctava',
  'decimonovena',
  'vigésima',
]

/** A Spanish ordinal, feminine, as "Primera parte" starts with it; null past twenty. */
export function spanishOrdinal(n: number): string | null {
  return ES_ORDINALS[n] || null
}

export function numberWord(n: number, lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'): string {
  if (lang === 'fr') return fr(n)
  if (lang === 'de') return de(n)
  if (lang === 'es') return es(n)
  return en(n)
}

export function roman(n: number): string {
  const table: [number, string][] = [
    [1000, 'M'],
    [900, 'CM'],
    [500, 'D'],
    [400, 'CD'],
    [100, 'C'],
    [90, 'XC'],
    [50, 'L'],
    [40, 'XL'],
    [10, 'X'],
    [9, 'IX'],
    [5, 'V'],
    [4, 'IV'],
    [1, 'I'],
  ]
  let out = ''
  for (const [v, s] of table)
    while (n >= v) {
      out += s
      n -= v
    }
  return out
}

export function capitalize(s: string): string {
  return s.charAt(0).toLocaleUpperCase() + s.slice(1)
}
