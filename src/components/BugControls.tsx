'use client';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/client-api';
import {
  PRIORITIES, PRIORITY_LABEL, STATUSES, STATUS_LABEL, TYPES, TYPE_LABEL,
  type BugType, type Priority, type Status,
} from '@/lib/constants';

interface Props {
  bugId: number;
  status: Status;
  priority: Priority;
  type: BugType;
  assignee: { id: number; name: string } | null;
  meId: number;
}

export function BugControls({ bugId, status, priority, type, assignee, meId }: Props) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [, startTransition] = useTransition();

  async function run(fn: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
      startTransition(() => router.refresh());
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const patch = (change: Record<string, string>) => run(() => api('PATCH', `/api/bugs/${bugId}`, change));
  const mine = assignee?.id === meId;

  // key={value}: after a refresh, the select shows the saved value (also after a failed save).
  return (
    <div className="card grid grid-cols-2 gap-4 p-4 sm:grid-cols-4">
      <label className="flex flex-col gap-1">
        <span className="label">Status</span>
        <select key={status} aria-label="Status" defaultValue={status} disabled={busy} className="field"
          onChange={(e) => patch({ status: e.target.value })}>
          {STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
        </select>
      </label>
      <label className="flex flex-col gap-1">
        <span className="label">Priority</span>
        <select key={priority} aria-label="Priority" defaultValue={priority} disabled={busy} className="field"
          onChange={(e) => patch({ priority: e.target.value })}>
          {PRIORITIES.map((p) => <option key={p} value={p}>{PRIORITY_LABEL[p]}</option>)}
        </select>
      </label>
      <label className="flex flex-col gap-1">
        <span className="label">Type</span>
        <select key={type} aria-label="Type" defaultValue={type} disabled={busy} className="field"
          onChange={(e) => patch({ type: e.target.value })}>
          {TYPES.map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}
        </select>
      </label>
      <div className="flex flex-col gap-1">
        <span className="label">Assignee</span>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          {assignee ? <span>{assignee.name}</span> : <span className="text-muted">Unassigned</span>}
          <button type="button" disabled={busy} className={`btn btn-sm ${mine ? '' : 'btn-primary'}`}
            onClick={() => run(() => api('POST', `/api/bugs/${bugId}/${mine ? 'unassign' : 'assign'}`))}>
            {mine ? 'Unassign me' : assignee ? 'Take over' : 'Assign to me'}
          </button>
        </div>
      </div>
      {error && <p role="alert" className="col-span-full text-sm text-red-600 dark:text-red-400">{error}</p>}
    </div>
  );
}
