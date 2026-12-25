// What answers an agent that connects to Shiro: the MCP server over HTTP, the REST API beside it,
// and one tool run for the writer. It carries the MCP SDK and the pages Shiro shows inside a chat
// (about 1.4 MB of source), so an app imports it from here, when the first agent calls, not from
// the package's index with everything else.
export { mcpHttp, restApi } from './http'
export { runShiroTool } from './server'
