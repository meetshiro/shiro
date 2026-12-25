import { APP_CSS, APP_JS } from './app.generated'
import { SDK_JS } from './sdk.generated'

/** Text that would end the element it sits in, made harmless inside it. */
const inline = (s: string) => s.replace(/<\/(script|style)/gi, '<\\/$1')

/**
 * The page of Shiro's view (`ui://shiro/book`): one document with everything inline, since the
 * client's sandbox loads nothing else. The SDK's script runs first; the view's module after it.
 */
export const VIEW_HTML = `<!doctype html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light dark"><title>Shiro</title>
<style>${inline(APP_CSS)}</style></head>
<body><div id="root"></div>
<script>${inline(SDK_JS)}</script>
<script type="module">${inline(APP_JS)}</script>
</body></html>`
