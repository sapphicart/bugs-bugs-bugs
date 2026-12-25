import { headers } from 'next/headers';
import { config } from '@/lib/config';
import { publicBase } from '@/lib/mcp';
import { getUser } from '@/lib/session';
import { listTokens } from '@/lib/tokens';
import { ConnectClaudeCode } from '@/components/ConnectClaudeCode';

export default async function ConnectPage() {
  const user = await getUser();
  if (!user) return null;
  const url = `${publicBase(await headers())}/mcp`;
  const oauth = config().mcpOauth;
  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold">Connect Claude</h1>
        <p className="mt-2 text-muted">
          Tell Claude about a problem in your chat, and it files the issue here with you as the reporter. For example:
        </p>
        <p className="mt-2 border-l-2 border-line pl-3">
          File a feature request for pocket: needs more anime.
        </p>
      </div>
      <ConnectClaudeCode url={url} tokens={await listTokens(user)} />
      {oauth && (
        <section className="card p-5">
          <h2 className="text-lg font-semibold">claude.ai and Claude Desktop</h2>
          <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm">
            <li>Open Settings, then Connectors, and select Add custom connector.</li>
            <li>Enter the address <code className="break-all">{url}</code></li>
            <li>In the advanced settings, enter the OAuth Client ID <code>{oauth.clientIds[0]}</code>. Leave the secret empty.</li>
            <li>Select Connect and sign in.</li>
          </ol>
        </section>
      )}
    </div>
  );
}
