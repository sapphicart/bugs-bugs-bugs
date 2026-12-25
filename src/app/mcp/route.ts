import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { config } from '@/lib/config';
import { RESOURCE_METADATA_PATH, buildMcpServer, mcpUser, publicBase } from '@/lib/mcp';

const rpcError = (status: number, message: string, headers: Record<string, string> = {}) =>
  Response.json({ jsonrpc: '2.0', error: { code: -32000, message }, id: null },
    { status, headers: { 'Cache-Control': 'no-store', ...headers } });

// Stateless: each request has its own server object, so any app instance can answer it.
export async function POST(req: Request) {
  try {
    const user = await mcpUser(req);
    const base = publicBase(req.headers);
    if (!user) {
      // The metadata address makes Claude start the authentik sign-in. Without OAuth there is only the token.
      const meta = config().mcpOauth ? ` resource_metadata="${base}${RESOURCE_METADATA_PATH}"` : '';
      return rpcError(401, 'Sign-in needed: send a valid token', { 'WWW-Authenticate': `Bearer${meta}` });
    }
    const server = buildMcpServer(user, base);
    const transport = new WebStandardStreamableHTTPServerTransport({
      sessionIdGenerator: undefined, enableJsonResponse: true, maxRequestBodySize: 100 * 1024,
    });
    await server.connect(transport);
    const res = await transport.handleRequest(req);
    res.headers.set('Cache-Control', 'no-store');
    return res;
  } catch (err) {
    console.error(err);
    return rpcError(500, 'Internal server error');
  }
}

// No server-to-client stream and no sessions to delete.
const notAllowed = () => rpcError(405, 'Method not allowed', { Allow: 'POST' });
export { notAllowed as GET, notAllowed as DELETE };
