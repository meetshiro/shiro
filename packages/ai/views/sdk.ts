// The MCP Apps SDK, built into a script of its own (`sdk.generated.ts`) that the page runs before
// Shiro's view, which finds it as `ShiroApps`. Kept apart because it is large and changes only
// with the SDK's version, while the view changes often.
import {
  App,
  applyDocumentTheme,
  applyHostFonts,
  applyHostStyleVariables,
} from '@modelcontextprotocol/ext-apps'

Object.assign(globalThis, {
  ShiroApps: { App, applyDocumentTheme, applyHostFonts, applyHostStyleVariables },
})
