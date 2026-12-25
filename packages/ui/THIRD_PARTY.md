# Third-party material bundled with @shiro/ui

| Component                                                                                          | Use                                                                             | License                                                   |
| -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- | --------------------------------------------------------- |
| [Hunspell](https://hunspell.github.io/) via [hunspell-asm](https://github.com/kwonoj/hunspell-asm) | Offline spellcheck engine (WebAssembly, runs in a worker)                       | Hunspell: MPL-1.1 / GPL-2.0 / LGPL-2.1; hunspell-asm: MIT |
| [dictionary-en](https://github.com/wooorm/dictionaries)                                            | American English word list                                                      | MIT AND BSD                                               |
| [dictionary-en-gb](https://github.com/wooorm/dictionaries)                                         | British English word list                                                       | MIT AND BSD                                               |
| [dictionary-fr](https://github.com/wooorm/dictionaries)                                            | French word list (Grammalecte)                                                  | MPL-2.0                                                   |
| [Aspell Hindi word list](https://www.npmjs.com/package/@ashukr321/typefix-dictionary-hi)           | Hindi word list, downloaded from jsDelivr on the writer's click, never bundled  | GPL-2.0-or-later                                          |
| [WordNet 3.1](https://wordnet.princeton.edu/) via [wordnet-db](https://github.com/moos/wordnet-db) | English thesaurus and definitions (`thesauri/shiro-thesaurus-en`)               | WordNet License (Princeton University)                    |
| [Dicollecte thesaurus](https://grammalecte.net/) (LibreOffice `thes_fr.dat`)                       | French thesaurus (`thesauri/shiro-thesaurus-fr`)                                | LGPL-2.1-or-later                                         |
| [Fontsource](https://fontsource.org/) fonts                                                        | Interface and manuscript type, including Atkinson Hyperlegible and OpenDyslexic | SIL OFL 1.1                                               |

`patches/` at the repository root holds small fixes to hunspell-asm and emscripten-wasm-loader so
they bundle as ES modules and no longer depend on nanoid 2.

The thesauri are reformatted by `scripts/thesauri.mjs` from the sources above. Like the spelling
dictionaries they are downloaded on the writer's click, not bundled; `thesauri/README.md` and each
thesaurus's `license` file have their notices.
