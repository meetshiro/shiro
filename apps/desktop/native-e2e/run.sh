#!/bin/bash
# Runs the native checks against the built desktop app, in a virtual display on Linux.
# Needs: Xvfb, WebKitWebDriver (webkit2gtk-driver), tauri-driver (cargo install tauri-driver),
# the app built (cargo build --features tauri/custom-protocol) and the CLI built.
set -u
here="$(cd "$(dirname "$0")" && pwd)"
app="$here/../src-tauri/target/debug/Shiro"
cli="$here/../../cli/dist/cli.js"
Xvfb :99 -screen 0 1440x900x24 >/dev/null 2>&1 &
xv=$!
export DISPLAY=:99
sleep 1
tauri-driver --native-driver "$(command -v WebKitWebDriver)" >/dev/null 2>&1 &
td=$!
sleep 2
node "$here/connectors.mjs" "$app" "$cli"
status=$?
if [ "$status" = 0 ]; then
  dbus-run-session -- node "$here/renderer-recovery.mjs" "$app"
  status=$?
fi
kill $td $xv 2>/dev/null
exit $status
