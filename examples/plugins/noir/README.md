# Noir

An example Shiro plugin with three layers:

- **Skill**: `skills/noir`, a hardboiled voice the chat can turn on.
- **Actions**: `Hardboiled` in the Rewrite menu, with a form (how hard, one simile), and `Check an
  alibi`, which reads the book and writes a report.
- **Script**: a `Casebook` side panel drawn with Shiro's components. Suspects are kept with the
  project (`storage`); each has a button that runs `Check an alibi` for them.

Permissions: `read`, `storage`, `ui`, `ai`.

```sh
shiro plugin check examples/plugins/noir
```
