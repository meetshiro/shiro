# Native checks

What the browser tests cannot reach: the desktop app's own Rust commands, seen from its webview.

`connectors.mjs` drives the built app through `tauri-driver`:

1. adds a connector that runs a local command, Shiro's MCP server from the built CLI
   (`node apps/cli/dist/cli.js mcp <project>`), in Settings, AI, Connectors, and waits for its
   tools to be listed: the command starts through the login shell, and JSON-RPC lines go through
   the `mcp_spawn` / `mcp_send` commands and the `mcp-line` events;
2. loads a plugin HTML panel the way the app does on desktop, from the `shiro-panel` scheme with
   its own content security policy, and checks its inline script runs and messages the app (a
   `srcdoc` page would inherit the app's policy, and its scripts would not run);
3. opens the loopback address a connector's OAuth sign-in comes back to (`oauth_listen`), requests
   it as the browser would, and checks the code reaches the webview in the `oauth-callback` event.
4. opens a second window (`window_open`) and checks it shows its route, then sends a request to
   the local API and checks only one window was sent it (`local-api-request` goes to the first
   window still open, so an agent's request is not carried out by every window).

5. shows the writing desk's capture window (`desk_capture_show`, the command the system shortcut
   runs: a test cannot press a system hotkey) and checks it is at its route, bare and visible;
   types a draft, hides the window (`desk_capture_hide`), shows it again and finds the draft;
   then sends requests to the local API and checks the capture window is never sent one, first
   beside the first window, then with the first window closed (`capture` sorts before `window-1`,
   which is what used to pick the window: docs/desk, section 2).

On Linux:

```sh
sudo apt-get install xvfb webkit2gtk-driver
cargo install tauri-driver --locked
pnpm --filter shiro build                       # the CLI
pnpm --filter @shiro/desktop build              # the web view's files
(cd apps/desktop/src-tauri && cargo build --features tauri/custom-protocol)
apps/desktop/native-e2e/run.sh
```
