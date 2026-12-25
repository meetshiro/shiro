/* global definePlugin */
// A test plugin for e2e/plugin-story.spec.ts: the events it hears and the last ctx.changed.
definePlugin((shiro) => {
  const heard = new Set()
  let changed = null
  for (const name of ['data-changed', 'findings-changed', 'analysis-done'])
    shiro.on(name, () => heard.add(name))
  shiro.checks.register('probe', (ctx) => {
    changed = ctx.changed
    return []
  })
  shiro.views.register('probe', (ui) =>
    ui.stack([
      ui.text(`Heard: ${[...heard].sort().join(', ') || 'nothing'}`),
      ui.text(
        changed
          ? `Changed: ${changed.scenes.length} scenes, ${changed.entries.length} entries`
          : 'Changed: not run',
      ),
    ]),
  )
})
