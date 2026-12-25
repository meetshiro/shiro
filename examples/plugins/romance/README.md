# Romance

Shiro's official plugin for romance and romantasy. The Romance template sets a book up as plain
files (docs/templates, "Beat cards"): a chapter per beat card, each scene with its slot
(`beat.first-kiss`) and lane, and in `project.json` its setup: the answers and the reader's contract,
the scenes readers of the genre count on and where they should fall. This plugin reads them back.

- **Checks** (scripts, no model), in World › Checks:
  - `reader-contract`: every promised scene is in the book, near where readers look for it (within
    20% of the book).
  - `romance-offstage`: a run of scenes without the romance lane longer than 15% of the book.
- **Views**, in Board › Charts:
  - `chemistry`: tension and heat across the book (the outline's rating fields), and what the leads
    long for (the tracker's facts).
  - `trope-deck`: each trope picked, what readers expect of it, how to make it fresh, and which of
    its scenes the book holds, written or not.
- **Tracker**: `trackers/chemistry.md`, Longing and what keeps them apart.
- **Marks**: Longing, Banter, Almost kiss.
- **Field**: Together, a checkbox on Board cards.
- **Pass**: Romance pass, eight questions for a revision.
- **Tools** for Ask Shiro (read-only): `romance_next-beat`, `romance_contract`,
  `romance_tropes`.

It reads `project()` (`genre`, `plotlines`, `setup`) and `outline()` (`slot`, `plotlines`,
`values`). Permissions: `read`.

```sh
shiro plugin check examples/plugins/romance
```
