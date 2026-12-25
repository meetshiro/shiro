/* global definePlugin */
// Noir: a casebook of suspects in the right panel (a component panel, plugins spec 7.1).
// definePlugin is provided by Shiro in the plugin's worker; a bundled plugin imports it from
// @shiro/sdk instead.
definePlugin((shiro) => {
  const load = async () => (await shiro.storage.get('suspects')) ?? []
  const save = (list) => shiro.storage.set('suspects', list)

  shiro.panels.register('casebook', async (ui) => {
    const suspects = await load()
    const fr = (await shiro.project()).language === 'fr'
    return ui.stack([
      ui.list({
        items: suspects.map((s, i) =>
          ui.item({
            title: s.name,
            subtitle: s.alibi || (fr ? 'Pas d’alibi' : 'No alibi'),
            actions: [
              ui.action({
                title: fr ? 'Vérifier' : 'Check alibi',
                run: () => shiro.ai.run('alibi', { form: { who: s.name } }),
              }),
              ui.action({
                title: fr ? 'Retirer' : 'Remove',
                run: async () => save(suspects.filter((_, j) => j !== i)),
              }),
            ],
          }),
        ),
        empty: ui.empty({
          title: fr ? 'Aucun suspect' : 'No suspects yet',
          text: fr ? 'Ajoutez-en un ci-dessous.' : 'Add one below.',
        }),
      }),
      ui.form({
        fields: [
          { id: 'name', type: 'text', label: fr ? 'Nom' : 'Name' },
          { id: 'alibi', type: 'text', label: 'Alibi' },
        ],
        submit: {
          title: fr ? 'Ajouter' : 'Add suspect',
          run: async (v) => {
            const name = String(v.name ?? '').trim()
            if (name) await save([...suspects, { name, alibi: String(v.alibi ?? '').trim() }])
          },
        },
      }),
    ])
  })
})
