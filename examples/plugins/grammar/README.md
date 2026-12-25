# Grammar and style

Underlines grammar, typography and style as you write, in English and French, the way the
spellchecker underlines spelling. It runs offline and uses no AI: every rule is a pattern with its
exceptions, so the same sentence always gets the same answer and nothing leaves your device.

Click an underline, or press the menu key with the caret on it, to read what is wrong and why,
then:

- apply a fix,
- **Ignore** this one place,
- **Add to style sheet**, for a spelling or turn of phrase that is yours on purpose,
- **Turn off** the rule for this project.

Settings, Editor, Grammar and style lists every rule with its switch, and says whether dialogue
is checked: everything, grammar only (the default, so a character can speak in clichés), or
nothing.

Shiro ships with this plugin. It is also the example of a checker: a script that registers
`shiro.checkers.register(id, run)` and declares its rules in `contributes.checkers` (plugins spec
section 6.5). Another checker, such as one built on Grammalecte or LanguageTool, can sit beside it
or replace it.

## Rules

English: a or an, could of, its or it’s, your or you’re, then or than, subject and verb, affect
or effect, lose or loose, misheard phrases, capital I, redundancy, wordy phrases (off), clichés
(off), adverbs on dialogue tags (off), passive voice (off), intensifiers (off).

French: espaces de la ponctuation (none before ; ! ? in a Quebec project, as the OQLF
recommends), élision, a ou à, accents manquants, pluriel après un
déterminant, terminaison du verbe, quel que soit, après que, si et le conditionnel, malgré que,
pléonasmes, anglicismes, clichés (off).

Both: repeated word, capital at the start of a sentence, space before punctuation, missing space
after punctuation, double space, three dots (off), long sentence (off), same start three times
(off).

Most rules marked off are ones Write's prose report already shows (clichés, wordy phrases, dialogue
tags, sentence starts, passive voice, long sentences). Turn them on here to have them underlined
as you type as well.
