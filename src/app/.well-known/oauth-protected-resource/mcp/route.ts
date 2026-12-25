import { config } from '@/lib/config';
import { publicBase } from '@/lib/mcp';

// RFC 9728: tells Claude where to sign in for /mcp.
export async function GET(req: Request) {
  const oauth = config().mcpOauth;
  if (!oauth) return Response.json({ error: 'OAuth sign-in is not set up' }, { status: 404 });
  return Response.json({
    resource: `${publicBase(req.headers)}/mcp`,
    authorization_servers: [oauth.issuer],
    scopes_supported: ['openid', 'profile', 'email', 'offline_access'],
    bearer_methods_supported: ['header'],
    resource_name: 'Bug tracker',
  });
}
