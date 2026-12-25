# Word frequency

An example Shiro plugin: a command that shows the five words you use most, and an export format
that saves every word with its count as CSV. It asks only to read your text.

Install it from Settings › Plugins › Install from a folder, and choose this folder. Then open a
project and press Cmd+K (Ctrl+K): "Most used words" and "Export as Word list (CSV)" are there.

Real plugins import `definePlugin` from `@shiro/sdk` and bundle it with their code. This one
carries the few lines of the message protocol it needs, so it runs without a build step.
