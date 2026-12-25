# Third-party material bundled with @shiro/core

| Component                                                                                           | Use                                                                                                 | License                                             |
| --------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| [Wikipedia word frequency](https://github.com/IlyaSemenov/wikipedia-word-frequency) by Ilya Semenov | English and French word counts behind the prose report's rare words (`src/prose/frequency-data.ts`) | MIT                                                 |
| [Project Gutenberg](https://www.gutenberg.org) books                                                | Word counts over about 340 books per language, made for Shiro; no text is included                  | Public domain (counts: MIT, as the package)         |
| [wordfreq](https://github.com/rspeer/wordfreq) 3.1.1 by Robyn Speer                                 | The Hindi words Latin typing is read with (`src/hindi/words.ts`), a filtered list in order of use   | CC BY-SA 4.0 (the list stays under it)              |
| [legacy-font-converter](https://www.npmjs.com/package/legacy-font-converter) 0.4.0                  | Glyph tables of Kruti Dev and other fonts from before Unicode (`src/hindi/legacy-data.ts`)          | MIT (SmallSEOToolsPro, BharatType, EasyHindiTyping) |

wordfreq's counts come from Google Books Ngrams, the Leeds Internet Corpus, Wikipedia, ParaCrawl,
OPUS OpenSubtitles and SUBTLEX, which it credits. Shiro kept the Devanagari words of its Hindi
list, put them in order and dropped malformed ones; the counts are not included.

`scripts/frequency.mjs` builds the frequency list from both sources and lists the Gutenberg books
it counted; `pnpm --filter @shiro/core frequency` runs it. Hand-picked additions (everyday words
for young readers) are Shiro's own.
