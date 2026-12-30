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

## Linux renderer recovery

After the connector checks, `run.sh` starts a separate copy with a temporary home,
a private D-Bus session and its own app data. The check terminates only WebKit web
processes whose parent is that test copy. It requires a second successful Vue mount
in the same Shiro process. No external model or account is required.

Set `SHIRO_SOAK_MINUTES=180` when running `apps/desktop/native-e2e/run.sh` for a
three-hour idle test after recovery. The test prints the largest renderer's resident
memory each minute and fails on a further crash or growth above 512 MiB from the
first sample. This is a regression threshold for the test, separate from WebKit's
memory limit.

For a real download, compare the shell and renderer samples in
`$XDG_DATA_HOME/com.meetshiro.app/diagnostics/health.log` (by default under
`~/.local/share`) before, during and after a disconnect. Each line contains a Unix
timestamp, an event name and a number. Memory samples are in KiB. Transfer wait
values are seconds until retry. WebKit termination codes 0, 1 and 2 indicate a
crash, a memory limit and explicit termination respectively. The log rotates at
256 KiB and keeps one previous file. It excludes URLs, model names and book text.

The Rust test `disconnect_at_63_percent_retries_only_the_remaining_bytes` uses
a loopback server that closes an incomplete response. The next request must
start at byte 63 and the assembled file must match the original digest.
