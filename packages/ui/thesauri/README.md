# Thesauri

The thesauri Write looks words up in (right-click on a word, or Shift-F7). Like the spelling
dictionaries they are not bundled with the app: the writer downloads one once, from the thesaurus
menu or Settings, and lookups then work offline. Each folder is laid out like the npm packages the
spelling dictionaries come from, so the same code serves, checks and keeps both kinds.

| Folder               | Source                                                                                                                         | Holds                                                     | Licence               |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------- | --------------------- |
| `shiro-thesaurus-en` | WordNet 3.1 (npm `wordnet-db`), irregular forms from WordNet 3.0                                                               | Synonyms, opposites, related words, definitions, examples | WordNet License       |
| `shiro-thesaurus-fr` | `wiktionnaire.thesaurus`: the Wiktionnaire, dump of 2026-10-01, extracted by Wiktextract (kaikki.org)                          | Definitions, examples, synonyms, opposites, verb forms    | CC BY-SA 4.0          |
| `shiro-thesaurus-fr` | `index.thesaurus`: Dicollecte thesaurus, `thes_fr.dat` from LibreOffice 24.2 (Kevin Hendricks, Frédéric Labbé, Laurent Godard) | Synonyms                                                  | GNU LGPL 2.1 or later |

French comes in two files, each under its own licence; the reader merges what they say about a
word, Dicollecte's synonyms joining the Wiktionnaire meaning they fit. Each folder's `license`
file is the full notice, served beside the files on the mirror.

`pnpm --filter @shiro/ui thesauri [--fr <thes_fr.dat>] [--wiktionnaire <raw-wiktextract-data.jsonl.gz>] [--mirror <dir>]`
builds the files again, byte for byte, and writes their checksums to
`src/dictionaries/thesauri.json`; see `scripts/thesauri.mjs` for the format and the sources.
Shiro's mirror (`dictionaries.meetshiro.com`) is their only source: after a change, upload the
`--mirror` folder.
