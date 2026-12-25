'use client';
import { useState, type SubmitEvent } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/client-api';
import { FormError } from './Modal';

export function CommentForm({ bugId }: { bugId: number }) {
  const router = useRouter();
  const [body, setBody] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function submit(e: SubmitEvent) {
    e.preventDefault();
    if (!body.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await api('POST', `/api/bugs/${bugId}/comments`, { body });
      setBody('');
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit} className="flex flex-col gap-2">
      <textarea aria-label="Comment" value={body} onChange={(e) => setBody(e.target.value)} maxLength={10000} rows={3}
        placeholder="Leave a comment" className="field w-full" />
      <FormError message={error} />
      <div className="flex justify-end">
        <button type="submit" className="btn btn-primary" disabled={busy || !body.trim()}>Comment</button>
      </div>
    </form>
  );
}

export function DeleteCommentButton({ commentId }: { commentId: number }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <button type="button" disabled={busy}
      className="text-xs text-muted hover:text-red-600 dark:hover:text-red-400"
      onClick={async () => {
        if (!window.confirm('Delete this comment?')) return;
        setBusy(true);
        try {
          await api('DELETE', `/api/comments/${commentId}`);
          router.refresh();
        } catch (err) {
          window.alert((err as Error).message);
          setBusy(false);
        }
      }}>
      Delete
    </button>
  );
}
