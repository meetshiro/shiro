# Shiro over MCP: the complete surface

This is the spec for Shiro's MCP server at full parity with a writer. It extends spec section 13
and `packages/ai/src/mcp/server.ts`. The rule it holds is Kuro's: **every capability a writer has
in Shiro is reachable by an agent, or this document says in one sentence why it stays with the
writer.** A test holds that rule (section 9), so a new feature fails the suite until its author
answers the question.

The server is one definition for three hosts: the command-line tool (`shiro mcp`), the desktop
app's local server, and Shiro Cloud's remote server. A host gives the capabilities it can
(`McpHost`); a tool whose host capability is missing is not offered, never offered and refused.
The connection files for the hosted server (Claude plugin, Gemini extension, MCP Registry
entry) live in [meetshiro/shiro-mcp](https://github.com/meetshiro/shiro-mcp).

## 1. Principles

1. **One surface, every host.** Tools are defined once. Hosts differ only in the optional
   `McpHost` members they set. `docs/agents/tools.md` says which tools each host offers.
2. **The agent decides, change by change, whether it makes a change or suggests it
   (2026-11-16).** An agent makes a change as the writer would, without asking, and no call
   needs `confirmed` (tools offered over MCP have no `confirmed` field; `ToolCtx.trusted`). The
   exception is the writer's own yes (2026-11-29, Anthropic's directory review): what History
   cannot bring back or what reaches other people (`WRITERS_YES` in `server.ts`: `trash` delete
   and empty, `stash` remove, `snapshots` delete, `skill` delete, `suggestions` accept or reject
   with `all`, `members` invite, role, revoke and remove, `readers` remove, `pen_names`
   publish_page, take_down and delete) is asked of the writer first. A client that can ask gets an elicitation (an `input_required` result on
   the 2026-07-28 revision, an `elicitation/create` request on an older stateful connection); the
   writer's no changes nothing. A client that cannot ask, such as one on Shiro Cloud's stateless
   JSON transport, gets `status: 'proposed'`: the call waits in Shiro as a proposal with one
   action, run only when the writer applies it (`runShiroTool`, which never asks again). For a change the writer did not ask for, one it is unsure of, or one the
   writer wants to review first, it calls `suggest` instead (section 3): the change waits as a
   proposal the writer applies or rejects, change by change. The server's instructions say so.
   The writer does not choose per change; they choose only how far an agent may go, with its
   role in Settings › MCP (for the agents on this computer and those on their Shiro Cloud
   account; `shiro mcp --suggest` for the command-line tool): **Edits and suggests**, the
   default, or **Suggests only**. An agent that suggests only (`McpHost.suggests`) is offered no
   tool that changes the book, and makes every change with `suggest`. So is an agent on a shared
   book where the writer's own role only suggests: the role on the book says so, whatever the
   agent's. Manual, Auto and Max are modes of Shiro's own chat, never of agents.
3. **The history is the safety net.** Every call that changes the book is one entry in the
   project's history, named for the agent ("Claude: edit"), and every scene whose text it changed
   gets a snapshot before ("Before Claude’s change") and after ("Changed by Claude") in its
   History, so the writer restores earlier text from there. An agent's change has no Undo
   of its own in the editor. A suggestion changes nothing until the writer applies it, and the
   change applied is in the history.
4. **Private stays private.** Scenes and notes hidden from Shiro, entries kept from Shiro, and the
   writer's credentials are out of every tool, resource and REST answer.
5. **Results say what happened.** Every write returns what changed, the proposal id when it was
   proposed, and the next step when there is one. Errors say why, and data comes back as both text
   and `structuredContent`.

## 2. Bugs this spec fixes

| #   | Bug                                                                                                              | Fix                                                                                                                     |
| --- | ---------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| B1  | A cloud agent's role cannot be set: nothing writes it.                                                           | `/v1/agents` routes and Settings › MCP on the web (section 7.1).                                                        |
| B2  | Agent file writes skip the storage limit and the hash check (`blobStore().put`).                                 | The server's blob store checks the owner's storage like `putBlob`.                                                      |
| B3  | REST `GET /scenes/:id` returns a hidden scene's title, path and fields.                                          | A hidden scene reads as hidden: no title, path or fields, as in `outline`.                                              |
| B4  | `confirmed: true` is self-asserted, and a suggested call runs confirm-class actions with it.                     | A suggested call that would ask is proposed as an action, and no agent sends `confirmed` (principle 2).                 |
| B5  | The desktop app reports a cancelled export as saved.                                                             | `saveExport` returns null on cancel; the tools say "Not saved".                                                         |
| B6  | Suggesting is uneven: `goals set` and `export set` write directly, `publish set` and `snapshots restore` refuse. | Every write follows principle 2.                                                                                        |
| B7  | `compile` makes print PDFs without the style's fonts.                                                            | `compile` passes `host.fonts`.                                                                                          |
| B8  | The CLI never sets `captureSource: 'cli'`, and keeps the project it loaded at start while the writer edits it.   | The CLI host sets it, and reads the project again when its files changed.                                               |
| B9  | Agents get `DEFAULT_GUARDS`, not the writer's banned words and guard settings.                                   | `McpHost.guards`; the desktop app passes the writer's.                                                                  |
| B10 | `write`, meaning search, plugin variables and the personal inbox are wired on no host, though the app has them.  | The desktop app passes `writeProse`, `searchMeaning`, `pluginVariables`, `personalInbox`; Cloud passes `personalInbox`. |
| B11 | A retried call duplicates a proposal.                                                                            | A proposal identical to one still waiting from the same agent returns that one's id.                                    |
| B12 | The proposal id is not returned, and an agent cannot see whether the writer applied its proposals.               | Writes return the id; the `proposals` tool lists, reads and withdraws them.                                             |
| B13 | Only `readOnlyHint` is set, on five tools; app tools have no hints or titles.                                    | Every tool has a title and all four hints (section 8).                                                                  |
| B14 | `goals` says it sets writing days; its schema has none.                                                          | `writingDays`, `ownDaily`, and clearing a value.                                                                        |
| B15 | `docs/agents/tools.md` is generated from a fake host and claims every tool answers everywhere.                   | Generated with every capability, with the hosts each tool answers on.                                                   |
| B16 | A confirmation request comes back as a success.                                                                  | It comes back with `structuredContent.status: 'needs_confirmation'` and the question.                                   |
| B17 | On Cloud a single unchecked `shiro` scope, open client registration with no limit, and no per-call record.       | Read and write scopes, a registration limit, and a call log the writer sees (section 7).                                |

## 3. Proposals and actions

`Op` gains one kind:

```ts
{
  kind: 'action'
  tool: string
  input: Record<string, unknown>
  summary: string
}
```

- **`suggest`** (new tool, offered to every agent that may write) takes one change or several
  (`changes`), each with a `note` the writer reads beside it, and saves them as one proposal the
  writer applies or rejects change by change. Nothing lands at suggest time. A change to a
  scene's text has `edit`'s own fields, typed (scene, `old` and `new`, or `anchor`, `position` and
  `text`...): `edit` runs as in Shiro's chat in Manual, so the change only gathers, and the writer
  sees it word by word, as a tracked change. Any other change names the tool and its input,
  checked against that tool's schema (a field it does not have is named, with the fields it has).
  The tools whose run in Manual only gathers or asks first (checked tool by tool: `structure`,
  `note`, `comments`, `alternatives`, `entries`, `book`, `fields`, `story` and others, listed in
  `server.ts`) run so too, and the writer sees the change itself. Any other call, and any call
  that would pause for the writer, waits as a proposal holding an action op: its `summary` is the
  question the writer would have been asked, or what the call does. One change that cannot be
  made as asked refuses the whole call, and nothing is suggested.
- Not suggested: `memory` (the agent's own notes of what the writer asked it to keep), `proposals`
  (its own suggestions), the view's `review_apply` and `review_reject` (the writer's clicks), what
  only reads, and what changes nothing in the book (`feedback`, `compile`, `files upload`,
  `project open`), which the agent calls itself, whatever its role.
- `applyProposal(book, id, op?, { run })` takes the runner that executes actions. The desktop app
  runs an action as the same MCP tool on its own host, acting, with `confirmed`. A cloud agent's
  proposal is applied through `POST /v1/projects/:id/proposals/:proposal/apply` on Shiro Cloud,
  where the agent's host lives, so the writer applies it from any device. Without a runner, an
  action op is left waiting.
- `proposals` (new tool), offered to every agent: `list` (the agent's own, with each op's state:
  waiting, applied, rejected, stale, and its note), `read` (one, op by op), `withdraw` (one or one
  op of it, while waiting).
- A suggestion returns the proposal id in its text and in `structuredContent.proposal`, with
  `status: 'proposed'`.
- A proposal identical to one still waiting from the same client returns the waiting one (B11).
- A proposal records the agent's client id beside its name, so the review list names the agent
  as connected, not as it describes itself.

## 4. Tools: what an agent can do in the book

Shiro's own tools (`packages/ai/src/agent`), shared with the in-app chat. New tools and new
actions are in **bold**.

| Tool                                                                            | Actions                                                                                                | Notes                                                                                                                                                                                              |
| ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `read`                                                                          | scene, entry, outline, note, memory, plugin                                                            | Plugin variables where the host gives them.                                                                                                                                                        |
| `search`                                                                        | text, mentions, meaning, **markers**                                                                   | **markers**: TK markers and highlights, with the highlight key.                                                                                                                                    |
| `count`                                                                         | unchanged                                                                                              |                                                                                                                                                                                                    |
| `edit`, `replace_all`, `write`                                                  | unchanged                                                                                              | `write` where the host has a Write model.                                                                                                                                                          |
| `structure`                                                                     | create, create_chapter, rename, set, delete, move, split, merge, **create_part**                       | rename, set (summary, target, status), delete and move take a **chapter or part** too. Notes move into note folders.                                                                               |
| `note`                                                                          | create, update, **rewrite**, **move**, **pin**, **link**, **unlink**, **create_folder**                |                                                                                                                                                                                                    |
| **`stash`**                                                                     | list, add, remove                                                                                      | The cut lines kept beside the manuscript.                                                                                                                                                          |
| `comments`                                                                      | list, read, add, reply, **resolve**, **reopen**, **delete**, **edit**, **task**, **untask**            | A task is done when its comment is resolved. Delete and edit only the agent's own comments; resolve anyone's.                                                                                      |
| **`suggestions`**                                                               | list, accept, reject                                                                                   | CriticMarkup suggestions: one, a scene's, or the book's.                                                                                                                                           |
| `labels`, `entries`, `folders`, `maps`, `style_sheet`, `language`, `whiteboard` | unchanged                                                                                              |                                                                                                                                                                                                    |
| `media`                                                                         | ..., import, **view**, **insert**                                                                      | **view** returns the picture itself as image content. **insert** puts a picture in a scene at an exact quote, with alt text and caption; `import` brings a file into a scene's files with `scene`. |
| `check`                                                                         | guards, continuity                                                                                     | Uses the writer's guards (B9).                                                                                                                                                                     |
| **`story`**                                                                     | facts, knowledge, findings, marks, **record**, **dismiss**, **restore**                                | Story data (docs/analysis): facts as of a scene, who knows what, check findings, marks; record a fact on a scene, dismiss or restore a finding.                                                    |
| **`fields`**                                                                    | list, create, update, delete                                                                           | Scene and note field definitions (Board › Fields), with their choices. Values stay on `structure set`.                                                                                             |
| `book`                                                                          | get, extension, **set**, **structure**                                                                 | **set**: format, fiction, genre, shape, readers, notebook name, chapter numbering, the scene word, the process step. **structure**: list the story structures, set or remove the book's.           |
| `passes`                                                                        | ..., **create**, **update**, **delete**                                                                | Pass definitions: a template or the writer's own checklist.                                                                                                                                        |
| **`trash`**                                                                     | list, restore, delete, empty                                                                           | Delete and empty are confirm-class.                                                                                                                                                                |
| **`history`**                                                                   | list, read, undo                                                                                       | The project's change history (docs/history): who changed what, and undoing one change. Undo is confirm-class.                                                                                      |
| `snapshots`                                                                     | list, take, restore, **rename**, **delete**, **pin**, **compare**, **book**, **versions**, **version** | **book** snapshots every scene. **versions**/**version**: Shiro Cloud's automatic history of a scene, restored with `restore` and a `version`.                                                     |
| **`import`**                                                                    | preview, add                                                                                           | Word, Markdown, text, RTF, a zip of Markdown, Scrivener, novelcrafter: from base64, a link, or an upload link (section 6). `add` adds the chapters and scenes, or suggested, proposes them.        |
| `skill`                                                                         | list, load, **create**, **update**, **delete**                                                         | The writer's skills, in their library (never the project's); the book's own style and voices are read only.                                                                                        |
| `memory`, `alternatives`, `translations`, `inbox`                               | unchanged                                                                                              | `inbox` reaches the writer's Unsorted where the host has it.                                                                                                                                       |
| `beta_reads`                                                                    | ..., **revoke**, **push**, **comments**                                                                | **push** sends the book's current text to a link's readers; **revoke** turns a whole link off; **comments** lists readers' comments. `share` makes **copy** links too, with expiry and password.   |

## 5. Tools: what an agent can do around the book

App actions (`packages/ai/src/mcp`), registered by the MCP server. New ones in **bold**.

| Tool                | Actions                                                                                                                    | Host capability                                                                                                                                                                                                                                                                                                                                                                       |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `project`           | card, list, open, create, **rename**, **settings**, **duplicate**, **delete**, **deleted**, **restore**, **focus**, search | `rename`/`settings` (language, spelling, title) work on any host; `duplicate`, `delete`, `deleted`, `restore` need `host.lifecycle`; **focus** (the scene, selection and view the writer is on) needs `host.focus`; **search** (every project in one call, hits grouped by project, never moving the writer's editor: docs/search/projects.md section 5) needs `host.searchProjects`. |
| `goals`             | get, set, **history**                                                                                                      | **history**: words per day, the writer’s run (days or weeks) and sprints. Writing days are the rhythm’s.                                                                                                                                                                                                                                                                              |
| `publish`           | get, set, **cover**                                                                                                        | **set** takes every field of `PublishInfo` (title, ISBNs, publisher, year, contact, AI use, age range, KDP checklist...). **cover** sets the cover from a project image or removes it.                                                                                                                                                                                                |
| `compile`, `export` | unchanged, plus **kindle** in export                                                                                       | **kindle** sends the EPUB to the writer's Kindle (`host.kindle`). Saved files come back with a download link where the host has `host.links`.                                                                                                                                                                                                                                         |
| **`proposals`**     | list, read, withdraw                                                                                                       | Section 3. Offered to every agent.                                                                                                                                                                                                                                                                                                                                                    |
| **`feedback`**      | send                                                                                                                       | `host.feedback`. Section 7.3.                                                                                                                                                                                                                                                                                                                                                         |
| **`account`**       | get                                                                                                                        | `host.account`: plan, storage used and limit, credits, tool calls used and left (this month on the free account, today on a plan), AI spending by day. Read only.                                                                                                                                                                                                                     |
| **`files`**         | list, link, upload                                                                                                         | `host.links`. **list**: the project's files (exports, pictures). **link**: a download link to one. **upload**: a link where the writer drops a file from their device; the file then comes in by `upload` id to `media import` and `import`.                                                                                                                                          |
| **`members`**       | list, invite, role, revoke, remove                                                                                         | `host.members` (Shiro Cloud): who shares the book, with which role and on which chapters. All but list are confirm-class.                                                                                                                                                                                                                                                             |
| **`pen_names`**     | list, create, update, delete, page, publish_page, take_down                                                                | `host.penNames`: the writer's pen names, their bio and links, and their author page. Which pen name a book carries stays the writer's choice (docs/pen-names).                                                                                                                                                                                                                        |
| **`rhythm`**        | get, set                                                                                                                   | `host.rhythm`: how the writer counts, for every book (docs/goals): daily or weekly, writing days, sessions a week, a minimum, forgiving a slip, breaks.                                                                                                                                                                                                                               |
| **`readers`**       | list, questions, answer, remove                                                                                            | `host.readers`: the reader list from author pages and readers' questions; `answer` saves a draft reply the writer sends.                                                                                                                                                                                                                                                              |
| **`plugins`**       | list, on, off, run                                                                                                         | `host.plugins` (the desktop app): the plugins installed, on or off in this project, and running one of their commands.                                                                                                                                                                                                                                                                |
| **`series`**        | get, create, join, add, order, set                                                                                         | `host.seriesAdmin` (the desktop app): the series the book is in and its settings.                                                                                                                                                                                                                                                                                                     |

Beside them, **`suggest`** (section 3), defined in `server.ts` and offered to every agent that may
write: one change or several, saved as one proposal.

Resources gain `shiro://project/comments`, `shiro://project/proposals` and
`shiro://project/goals`. Every skill is also an MCP prompt.

## 6. Files in and out

- **In**: `media import` and `import` take `data` (base64), `url` (a public https link, fetched
  by the host's `fetch`) or `upload` (an id from `files upload`). On Shiro Cloud, `files upload`
  returns `https://<cloud>/u/<id>`: a page where the writer picks a file. The upload is kept an
  hour, counts toward their storage, and is read once.
- **Out**: on Shiro Cloud, `compile`, `export` and `files link` return a signed link
  (`/f/<token>`) valid for an hour. On the desktop app and the CLI, the path the file was saved to.

## 7. Shiro Cloud

### 7.1 Agents the writer controls (B1)

- `GET /v1/agents`: every agent connected to the account: name, client id, role (`edit` or
  `suggest`), the project it works on, when it was last used, its last 50 calls.
- `PATCH /v1/agents/:client`: `role` (`edit` or `suggest`), `projectId`.
- `DELETE /v1/agents/:client`: signs the agent out (every token of that client) and forgets its
  grant.
- The role is kept on the grant (`agent_grants.role`, `edit` until the writer changes it):
  `edit` is Edits and suggests, `suggest` is Suggests only (principle 2). The host suggests only
  when that role is `suggest`, or when the writer's role on the open book does not let them edit
  all of it. The grant's older `mode` column is retired: nothing reads it.
- Settings › MCP on the web lists them with their role (Edits and suggests, or Suggests only), the
  project, the recent calls and Disconnect, as the desktop app's Connected agents does for the
  local server.
- On the desktop app, each agent on this computer has its role too, kept with its key in the
  local server's settings (`role`, `edit` by default). A `mode` saved there before 2026-11-16 is
  ignored, so those agents keep editing, as they did since 2026-11-14.

### 7.2 Call log (B17)

Every MCP and REST tool call writes an `agent_calls` row: user, client, project, tool, action,
ok or error, the error's first line, duration. Kept 90 days. It feeds 7.1 and the feedback in 7.3.

### 7.3 Feedback

`feedback send` takes `kind` (`missing_tool`, `bug`, `confusing`, `wrong_result`), `message`
(10 to 2,000 characters) and optional `tool`. It is stored in `agent_feedback` with the account's
last 10 calls, and listed in the admin page. The agent offers it to the writer and sends it only
when they say yes (the server's instructions and the tool's words say so); nobody replies, and the
agent tells the writer it was sent. The desktop app signed in to Shiro Cloud sends it there; elsewhere the tool is not offered.

### 7.4 Scopes and limits

- Scopes: `shiro` (read and write) and `shiro.read` (read only). Consent shows which. A read-only
  token sees only the read-only tools.
- Clients: a client names itself by the https address of its Client ID Metadata Document, used
  as its `client_id` (MCP authorization 2026-07-28; the metadata says
  `client_id_metadata_document_supported`). Shiro Cloud reads the document when the client asks
  to connect: only at a public https address on the usual port, without following a redirect, at
  most 64 KB of JSON whose `client_id` is that address, with no secret and no way to
  authenticate but `none`. It is kept in memory for as long as it asks (`cache-control`, between
  a minute and a day; an hour without one), at most 30 new documents are fetched per address per
  hour, and nothing is written down until a writer allows the client.
- Client registration (RFC 7591) stays for the clients that publish no document: at most 20 per
  address per hour, and one no writer allows within 30 days is forgotten. The writer's choices
  for an app that registered before (suggests only, its project) follow it when it comes back
  named by a document that lists the same https redirects.
- A redirect URI is https, loopback, or an app's own scheme (`myapp://…`), without a fragment,
  and matched to the letter; a loopback one may use any port (RFC 8252). The connect screen names
  where the client is sent back, and says so when Shiro does not know that site, or cannot tell
  which app on the computer is asking. A request that cannot be shown gets a page on Shiro Cloud
  and is not sent on to the client, so a link to Shiro Cloud never leads to another site by
  itself.
- Consent: Shiro Cloud's authorization endpoint checks the request, then sends the client's
  window to Shiro on the web (`app.meetshiro.com/#/connect`). A writer already signed in there in
  that browser goes straight to Allow, with their account shown and a way to use another; anyone
  else signs in on the same screen first, with the same steps as the app's sign-in page. The
  screen asks Shiro Cloud who the client is (`GET /v1/oauth/client`: its mark is shown only for a
  chat app recognised by where it is sent back, never by the name it registered) and sends the
  decision with the app's own session (`POST /v1/oauth/consent`, taken only from the web app's
  origin and only with an app's session). The web app is never framed by another site. The
  console's connector keeps its own page on Shiro Cloud.
- Tokens: an access token lasts an hour; the refresh token rotates on every use. One used a second
  time ends the connection, and one not used for 90 days expires. `/oauth/revoke` (RFC 7009) takes
  either token back. Each authorization answer carries `iss` (RFC 9207).
- Calls are counted per account: by the month on a free one, by the day on a plan. `account` shows how
  many are used and left, and is never counted, nor are the review view and its Apply and Reject.

### 7.5 What the Cloud host gives

`projects`, `open`, `create`, `lifecycle`, `saveExport`, `links`, `skills`, `betaReads`,
`personalInbox`, `members`, `penNames`, `rhythm`, `readers`, `kindle`, `account`, `feedback`, `versions`,
`fetch` (public addresses only). Print PDF, export fonts, series and the Write model stay with the
apps: Cloud does not run Typst or the writer's models (section 10).

## 8. Protocol

- Every tool has a `title` and the four hints: `readOnlyHint`, `destructiveHint` (true only where
  something is deleted or overwritten), `idempotentHint`, `openWorldHint` (true where the tool
  reaches outside the book: links, email, the web).
- Results: text, plus `structuredContent` with `status` (`done`, `proposed`, `needs_confirmation`,
  `error`) and, where there is one, `proposal`.
- The server's instructions stay under 2,000 characters (a test holds it) and name the routing:
  card and outline first; that changes land at once, in the history, and when to call `suggest`
  instead (a change the writer did not ask for, one the agent is unsure of, or one the writer
  wants to review first), or, for an agent that suggests only, that every change goes through
  `suggest`; which calls wait for the writer's own yes; `proposals` for what the writer did; and,
  when nothing fits, telling the writer and offering `feedback`, sent only on their yes.
- Skills from the gallery, plugins and Shiro are loaded only when the writer picks them
  (`skill_read`'s words); the writer's library's craft, task and reference skills when their
  description fits. A style or voice loads when the writer names it ("in My voice"), or when it
  is how the book sounds; an outside agent's model has no skill the writer turned on in Shiro's
  chat, so it is not refused there (`outside` in the tool context). `load` takes the skill's name
  or its title, in any case ("My voice" loads `my-voice`), and the writer's library wins over an
  older copy of the book's that shares a name (`agentSkills`) (2026-12-13).
- Skills are prompts as well as the `skill` tool.
- **How the book sounds (2026-12-13).** The book's voice and point-of-view voices (the project's,
  else the library's), its own style (a style in `.shiro/skills`), and the styles of the writer's
  library it names in `.shiro/settings.json` `sound.styles` (Publish › Book, "How this book
  sounds", or the skill tool's `sound` when the writer asks) are how it sounds
  (`bookSoundSkills`). Shiro's own actions apply them, and the project card (tool and
  `shiro://project/card`) names them on a "How this book sounds" line, to load with `skill_read`.
- **Skills over MCP (2026-12-02).** The server speaks the MCP Skills extension (SEP-2640,
  `io.modelcontextprotocol/skills`, `skills-ext.ts`): `skills/list`, `skills/get` and each file
  at `skill://shiro/<name>/…`, with digests. Claude Code and Claude list them beside their own
  skills and load one when it fits. It serves what changes only with a release: how to work
  with Shiro (`shiro-review`, `shiro-revise`, `shiro-delete-book`, in `agent-skills.ts`, served
  to agents only) and Shiro's own skills, which say to load them only when the writer picks
  them. Since 2026-12-13 the writer's library and the book's own skills are left to `skill_read`:
  a skill an agent saved a moment ago was new to Claude, which held it back until its own checks
  on it finished ("Couldn't load skill"). The `skill` tools and prompts stay for clients without
  the extension. No skills request opens the book.
- **Saving a skill.** `skill create` runs the library's checks first and says what to fix
  (a quote over 60 words, a short version over 600 tokens…); the tool's fields state the limits.
  A name the library has already is never worked around: the agent updates that skill if the
  writer means it, or asks. Titles and descriptions are about the writing, never the writer's
  name. On Shiro Cloud the library keeps who saved it (`by`, the client's name); Settings › Skills
  reads the library again every few seconds while it is open and marks it New, "Added by Claude".
- **Reads apart.** A tool that both reads and writes is offered in two (`offered` in
  `server.ts`): `<name>_read`, its reading actions (`READ_ACTIONS`), marked read only, and
  `<name>`, its writing actions. Claude runs a read-only tool without asking each time and always
  asks before a destructive one, and Anthropic's connector review rejects one tool that does both.
  Each half has its own words, written for its own actions, and the reading half only the fields
  its actions take (`halves.ts`; a test holds every split tool to an entry there): a tool marked
  read only never says it can change anything. The writing half keeps every field. Proposals
  still name the whole tool, so they apply as before.
- **What a role is offered.** An agent that suggests only is not offered a tool, or a writing
  action of one, that changes the book (`split` in `server.ts`): it has the reading halves, the
  views, `proposals`, `suggest`, and what changes nothing in the book (`feedback`, `compile`,
  `files upload`, `project open`). A call it is not offered is refused all the same, with what to
  call instead, over MCP and the REST API: a cloud agent's role can change with the book it
  opens, after its client listed the tools. The hints are those of `meta.ts`, the same for every
  role: they say what a tool does once it runs.
- The server names its icon and site (`https://meetshiro.com/favicon.svg`) for clients that show
  them beside the connector.

### 8.1 Views in the conversation (MCP Apps)

Clients that show MCP Apps (Claude on the web, desktop and phone, and Cowork) draw three of Shiro's
tools as Shiro's own view, one page at `ui://shiro/book` (`text/html;profile=mcp-app`):

- `overview`: the book at a glance. Inline, a card with the words, the target and deadline,
  today's words against the day's goal, the streak, scenes by status and what waits for the
  writer, with two buttons: the outline, which opens full screen, and the review. Full screen,
  the outline by chapter, filtered by status; a scene opens on its synopsis and POV, with Read
  this scene and a button that asks Claude to work on it, and each chapter has Read.
- `reading`: a chapter to read, by chapter or from a scene (it opens on that scene). Inline, the
  chapter's name and the start of the scene, with Read the chapter; full screen, the chapter's
  scenes in the book's type (notes, comments and template prompts left out, a scene hidden from
  Shiro shown by its place only), Go on reading past about 100,000 characters, and the previous
  and next chapters. The view calls it on the writer's click and tells Claude which chapter they
  read (`ui/update-model-context`); Claude can call it too, to show a chapter, and gets only what
  was shown, not the text, which it reads with `read`.
- `review`: the proposals waiting, each change as a diff in the book's type (text, details,
  comments, actions). Where the host gives `review` (`McpHost.review`), the writer applies or
  rejects there, all at once inline or change by change full screen, through `review_apply` and
  `review_reject`, which are marked for the view only (`_meta.ui.visibility: ["app"]`), so a
  client keeps them out of the model's tool list. The server holds to it too: `overview` and
  `review` give the view a ticket in their result's `_meta` (`TICKET_KEY`), which clients give the
  view and never the model, and `review_apply` and `review_reject` refuse a call without it. A
  host on a fresh server per request signs the ticket (`ProposalReview.ticket` and `takes`; Shiro
  Cloud); otherwise one is kept per host in memory. So the writer's click stays the yes. Each decision is told to Claude for
  its next turn (`ui/update-model-context`). Without `review`, the view says to decide in Shiro.

Each answers as text too, for clients without views (Claude Code). The page takes the host's
theme, type and style variables, with Shiro's indigo as its one accent, in English and French.
Its source is `packages/ai/views/`, built by `pnpm --filter @shiro/ai views` into
`src/mcp/views/*.generated.ts` (a test fails when they are out of date); the MCP Apps SDK is
built apart, since it changes only with its version. `node packages/ai/scripts/views-preview.mjs`
renders the views with the sample book under the SDK's own host and saves screenshots, light,
dark, French and full screen: those a directory listing of an MCP App asks for.

Shiro Cloud gives `review` only to a client that keeps view-only tools from its model: Claude,
whose connector signs in through `https://claude.ai/api/mcp/auth_callback`.

## 9. Parity, held by tests

- `packages/ai/src/mcp/parity.ts`: every capability of the app (each command of the command
  palette, each settings page, each Publish tab) names the tools that reach it or the sentence
  that keeps it with the writer. `packages/ui/test/mcp-parity.test.ts` fails on a command or page
  with no entry, and on an entry naming a tool that does not exist.
- `packages/ai/test/mcp-surface.test.ts`: every tool has its title and its hints, a host tool is
  offered only where the host gives it, and the instructions are under 2,000 characters.
- Shiro Cloud's `test/route-parity.test.ts`: every route in `api.ts` names its tool or its reason.

## 10. With the writer, by decision

| Capability                                                                        | Why                                                                                                       |
| --------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Signing in, devices, OAuth consent, account deletion                              | The writer's own handshake and account.                                                                   |
| Plans, credits, gifts, the Extras shop                                            | No purchases over MCP.                                                                                    |
| Provider keys, connectors, mailing-list keys, webhooks, the Inbox’s email address | Credentials the writer grants themselves.                                                                 |
| Hiding a scene or entry from Shiro, unlocking, whether an agent may only suggest  | The boundaries the writer sets on agents.                                                                 |
| Applying proposals, the World scan review queue                                   | The writer's review is the point of suggesting.                                                           |
| Appearance, focus nooks, sound, dictation, read aloud, dictionaries, shortcuts    | This device's interface.                                                                                  |
| Shiro's chat, its conversations and AI history                                    | An agent is its own conversation.                                                                         |
| Encrypted backups of local projects                                               | Sealed on the writer's device; the server cannot read them.                                               |
| Accepting an invitation to someone else's book                                    | Joining is consent.                                                                                       |
| Print PDF, export fonts and series on Shiro Cloud                                 | Typst and the font library run in the apps; on Cloud an agent exports EPUB, Word, Markdown, HTML or text. |
| Running Shiro's own models (image, Write, meaning search) on Shiro Cloud          | They run on the writer's device or keys in the apps; an agent brings its own model.                       |
| Bookmarks, stars, collections, sprints                                            | The writer's own place-keeping in the interface, with nothing an agent adds by doing them.                |
| Bringing a whole project back as it was on a day                                  | The owner's own last resort (docs/files); an agent restores scenes with `snapshots`.                      |
| Choosing the pen name a book carries                                              | The writer's choice of byline (docs/pen-names); an agent reads it with `publish get`.                     |
