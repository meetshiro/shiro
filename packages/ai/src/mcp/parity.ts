/**
 * Parity with a writer (spec docs/agents/mcp.md section 9): every capability of the app names the
 * MCP tools that reach it, or the one sentence that keeps it with the writer (section 10). Keys are
 * `palette:<command id>` for the command palette (`palette:go-*` for a family of commands made
 * from one template), `settings:<page>` for each page of Settings, the book's own settings
 * included, and `publish:<tab>` for each Publish tab. `packages/ui/test/mcp-parity.test.ts` reads
 * those from the app's source and fails on a capability with no entry, an entry with no
 * capability, and a tool that does not exist.
 */
export type Parity = { tools: string[] } | { writer: string }

const tools = (...names: string[]): Parity => ({ tools: names })
const writer = (why: string): Parity => ({ writer: why })

const DEVICE = writer(
  'This device’s interface: an agent changes the book, not how this screen shows it.',
)
const PLACE = writer(
  'The writer’s own place-keeping in the interface, with nothing an agent adds by doing it.',
)
const CHAT = writer(
  'Shiro’s chat, its conversations and AI history: an agent is its own conversation.',
)
const OWN_MODELS = writer(
  'Shiro’s own models run on the writer’s device or keys; an agent brings its own model.',
)
const CREDENTIALS = writer('Credentials the writer grants themselves.')
const NO_PURCHASE = writer(
  'No purchases over MCP; an agent reads the plan and credits with account.',
)
const WATCHING = writer('Watching a lesson is the writer’s own; nothing for an agent to do.')
const ACCOUNT = writer('The writer’s own handshake and account.')
const BOUNDARIES = writer(
  'The boundaries the writer sets on agents: whether each may edit or only suggest, and what Shiro may read.',
)
const GRAMMAR = writer(
  'Which rules the grammar checker runs is how the writer reads their own prose; an agent checks with check and its own judgement.',
)
const BOOK_AI = writer(
  'What Shiro reads in the background and the book’s own models are the writer’s boundaries and Shiro’s models; an agent brings its own.',
)

export const PARITY: Record<string, Parity> = {
  // ------------------------------------------------------------ the command palette
  'palette:new-scene': tools('structure'),
  'palette:split-scene': tools('structure'),
  'palette:merge-scene': tools('structure'),
  'palette:trash-scene': tools('structure', 'pages'),
  'palette:snapshot': tools('snapshots'),
  'palette:book-page': DEVICE,
  // Japanese: how the text is drawn here, and the clipboard of this device.
  'palette:vertical': DEVICE,
  'palette:site-copy': DEVICE,
  'palette:hindi-keys': DEVICE,
  'palette:notes': tools('note'),
  'palette:prose': tools('count', 'check'),
  'palette:adapt-book': tools('adapt'),
  'palette:open-beside': DEVICE,
  'palette:new-tab': DEVICE,
  'palette:open-tab': DEVICE,
  'palette:close-tab': DEVICE,
  'palette:reopen-tab': DEVICE,
  'palette:new-window': DEVICE,
  'palette:continuous-book': DEVICE,
  'palette:one-scene': DEVICE,
  'palette:replace': tools('replace_all'),
  'palette:replace-found': tools('replace_all'),
  'palette:inbox': tools('inbox'),
  'palette:inbox-page': tools('inbox'),
  'palette:history': tools('history'),
  'palette:read-aloud': DEVICE,
  'palette:read-scene': DEVICE,
  'palette:read-chapter': DEVICE,
  'palette:read-book': DEVICE,
  'palette:dictate': DEVICE,
  'palette:show-markers': tools('search'),
  'palette:show-stash': tools('stash'),
  'palette:clean-images': tools('media'),
  'palette:focus': DEVICE,
  'palette:authorship': DEVICE,
  'palette:shiro': CHAT,
  'palette:manuscript-report': tools('report'),
  'palette:manuscript-report-open': tools('report'),
  'palette:inspect': CHAT,
  'palette:ask': CHAT,
  'palette:meaning-read': OWN_MODELS,
  'palette:sprint': PLACE,
  'palette:home': tools('project'),
  'palette:help': writer(
    'The help pages are on the website, for the writer to read; an agent has the docs.',
  ),
  'palette:help-*': writer('Each help page opens on the website, for the writer to read.'),
  'palette:display': DEVICE,
  'palette:text-bigger': DEVICE,
  'palette:text-smaller': DEVICE,
  'palette:theme-flip': DEVICE,
  'palette:write': tools('write', 'edit'),
  'palette:new-project': tools('project'),
  'palette:new-series': tools('series'),
  'palette:new-pen-name': tools('pen_names'),
  // Search across projects (docs/search/projects.md): every book in one call, then each book's own.
  'palette:library-search': tools('project', 'search'),
  'palette:library-find': tools('project', 'search'),
  'palette:library-unfinished': tools('project', 'search', 'comments', 'inbox'),
  'palette:import': tools('import'),
  'palette:extras': NO_PURCHASE,
  'palette:courses': WATCHING,
  'palette:progress': tools('goals'),
  'palette:settings': writer(
    'Opening Settings is this device’s interface; each page has its own entry here.',
  ),
  'palette:all-commands': DEVICE,
  'palette:act-open': DEVICE,
  'palette:act-tab': DEVICE,
  'palette:act-beside': DEVICE,
  'palette:act-star': PLACE,
  'palette:act-replace': tools('replace_all'),
  'palette:act-ask': CHAT,
  // Families: one command per lens, font, plugin command, search hit and so on.
  'palette:go-*': tools('read', 'project'),
  'palette:font-*': DEVICE,
  'palette:revise-font-*': DEVICE,
  'palette:leading-*': DEVICE,
  'palette:width-*': DEVICE,
  'palette:theme-*': DEVICE,
  'palette:bookmark-*': PLACE,
  'palette:plugin-*': tools('plugins'),
  'palette:action-*': OWN_MODELS,
  'palette:extras-*': NO_PURCHASE,
  'palette:course-*': WATCHING,
  'palette:entry-*': tools('entries', 'read'),
  'palette:conversation-*': CHAT,
  'palette:m-*': tools('search'),
  'palette:hit-*': tools('search'),
  'palette:comment-*': tools('comments'),
  'palette:marker-*': tools('search'),
  'palette:p-*': tools('project'),

  // ------------------------------------------------------------ Settings
  'settings:progress': tools('goals'),
  'settings:rhythm': tools('rhythm'),
  'settings:profile': ACCOUNT,
  'settings:notifications': writer(
    'What Shiro tells the writer and how (letters, notices, reminders) is their own choice; reminders stay on the device.',
  ),
  'settings:penNames': tools('pen_names'),
  'settings:readers': tools('readers'),
  'settings:plan': NO_PURCHASE,
  'settings:usage': NO_PURCHASE,
  'settings:gifts': NO_PURCHASE,
  'settings:ai': writer(
    'Turning AI on or off for the whole app is the writer’s own choice; an agent only runs while it is on.',
  ),
  'settings:providers': CREDENTIALS,
  'settings:tasks': OWN_MODELS,
  'settings:skills': tools('skill'),
  'settings:history': CHAT,
  'settings:connectors': CREDENTIALS,
  'settings:agents': BOUNDARIES,
  'settings:webhooks': CREDENTIALS,
  'settings:plugins': tools('plugins'),
  'settings:start': writer(
    'How much of Shiro the writer sees, their tips and tours are their own choice about the app.',
  ),
  'settings:appearance': DEVICE,
  'settings:language': DEVICE,
  'settings:editor': DEVICE,
  'settings:shortcuts': DEVICE,
  'settings:backups': writer(
    'Encrypted backups of local projects are sealed on the writer’s device; the server cannot read them.',
  ),
  'settings:encryption': writer(
    'The encryption passphrase, the recovery code and locking a device stay with the writer; Shiro Cloud cannot open an encrypted book.',
  ),
  'settings:offline': writer(
    'Which books this device keeps for use without a connection is about the device itself; an agent reaches every book through Shiro Cloud.',
  ),
  'settings:privacy': writer(
    'What leaves this device and what Shiro keeps is the writer’s own choice about their account.',
  ),
  'settings:about': writer(
    'The version of the app on this device and when it restarts to update: the writer’s own moment to choose.',
  ),
  // The book's own settings, which live in its Publish lens.
  'settings:labels': tools('labels'),
  'settings:structure': tools('book'),
  'settings:grammar': GRAMMAR,
  'settings:analysis': BOOK_AI,

  // ------------------------------------------------------------ Publish
  'publish:details': tools('publish'),
  'publish:cover': tools('publish'),
  'publish:export': tools('export', 'compile'),
  'publish:kdp': tools('publish', 'export'),
  'publish:aiReport': tools('publish'),
  'publish:authorship': writer(
    'The authorship record is signed on the writer’s device and records how their own words arrived.',
  ),
  'publish:translate': tools('translations'),
  'publish:series': tools('series'),
  'publish:feedback': tools('beta_reads'),
  'publish:copies': tools('beta_reads'),
  'publish:readerList': tools('readers'),
  'publish:authorPage': tools('pen_names'),
  'publish:book': tools('book'),
  'publish:notebook': tools('book'),
  'publish:templates': writer(
    'Which templates the book keeps, and the ones New scene, New entry and New note use, are the writer’s to set; no tool changes them yet.',
  ),
  'publish:goals': tools('goals'),
  'publish:coauthors': tools('members'),
  'publish:writing': DEVICE,
  'publish:storyTime': tools('entries', 'story'),
  'publish:labels': tools('labels'),
  'publish:structure': tools('book'),
  'publish:grammar': GRAMMAR,
  'publish:ai': BOOK_AI,
  'publish:storage': writer(
    'Where the project lives, on this device or on Shiro Cloud, is the writer’s choice; an agent exports what it needs with export.',
  ),
  'publish:trash': tools('trash'),
}
