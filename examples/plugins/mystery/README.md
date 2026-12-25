# Mystery

An example Shiro plugin for story data (docs/analysis section 20):

- **Tracker**: `trackers/clues.md`, Clues and the reveal. It reads each scene for the clues it puts
  before the reader (`clue`, about who or what the clue points to) and, in the reveal, the clues
  the detective cites (`cites`).
- **Check**: `reveal-order`, a script check with no model. Every clue the reveal cites must be
  planted before it, in reading order. Its findings show in World › Checks, where the writer can
  turn it off or dismiss a finding.
- **View**: `clue-board`, in Board › Charts: every clue, what it points to, where it is planted and
  where the reveal cites it.
- **Mark**: Red herring, for a passage that misleads on purpose.
- **Field**: Reveal, a checkbox shown on Board cards, offered in Edit fields for the scene where
  the detective explains.

Permissions: `read`.

```sh
shiro plugin check examples/plugins/mystery
```
