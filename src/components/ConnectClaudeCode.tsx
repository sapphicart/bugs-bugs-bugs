'use client';
import { useState, type SubmitEvent } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/client-api';
import { Field, FormError } from './Modal';
import { TimeAgo } from './TimeAgo';

interface TokenRow { id: number; name: string; created_at: string; last_used_at: string | null }

export function ConnectClaudeCode({ url, tokens }: { url: string; tokens: TokenRow[] }) {
  const router = useRouter();
  const [made, setMade] = useState<{ id: number; token: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const command = made && `claude mcp add --transport http --scope user bug-tracker ${url} --header "Authorization: Bearer ${made.token}"`;

  async function act(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function create(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    const name = new FormData(e.currentTarget).get('name');
    void act(async () => {
      setMade(await api<{ id: number; token: string }>('POST', '/api/tokens', { name }));
      setCopied(false);
    });
  }

  function revoke(t: TokenRow) {
    if (!window.confirm(`Revoke "${t.name}"? Claude cannot use it after that.`)) return;
    void act(async () => {
      await api('DELETE', `/api/tokens/${t.id}`);
      if (made?.id === t.id) setMade(null);
    });
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(command!);
      setCopied(true);
    } catch {
      setError('The browser did not allow the copy. Select the command and copy it.');
    }
  }

  return (
    <section className="card p-5">
      <h2 className="text-lg font-semibold">Claude Code</h2>
      <p className="mt-1 text-sm text-muted">Create a token, then run the command once in your terminal.</p>
      <form onSubmit={create} className="mt-4 flex flex-wrap items-end gap-3">
        <Field label="Token name">
          <input name="name" required maxLength={100} defaultValue="Claude Code" className="field" />
        </Field>
        <button type="submit" className="btn btn-primary" disabled={busy}>Create token</button>
      </form>
      <FormError message={error} />

      {command && (
        <div role="status" className="mb-4 rounded-md border border-line bg-page p-3">
          <p className="text-sm font-semibold">Copy this now. The token is not shown again.</p>
          <pre className="my-2 whitespace-pre-wrap break-all text-xs"><code>{command}</code></pre>
          <button type="button" className="btn btn-sm" onClick={copy}>{copied ? 'Copied' : 'Copy command'}</button>
          <p className="mt-2 text-xs text-muted">Keep it private: a person with this token can file issues as you.</p>
        </div>
      )}

      {tokens.length > 0 && (
        <ul className="divide-y divide-line border-t border-line text-sm">
          {tokens.map((t) => (
            <li key={t.id} className="flex items-center justify-between gap-3 py-2">
              <span className="min-w-0">
                <span className="block truncate font-semibold">{t.name}</span>
                <span className="text-xs text-muted">
                  Created <TimeAgo iso={t.created_at} /> · {t.last_used_at ? <>last used <TimeAgo iso={t.last_used_at} /></> : 'not used yet'}
                </span>
              </span>
              <button type="button" className="btn btn-sm" disabled={busy} onClick={() => revoke(t)}>Revoke</button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
