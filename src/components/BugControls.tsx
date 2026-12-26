'use client';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { AssigneeOptions, type UserOption } from './AssigneeOptions';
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
  assigneeId: number | null;
  users: UserOption[];
  meId: number;
}

export function BugControls({ bugId, status, priority, type, assigneeId, users, meId }: Props) {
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
  const patch = (change: Record<string, string | number | null>) => run(() => api('PATCH', `/api/bugs/${bugId}`, change));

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
      <div className="flex min-w-0 flex-col items-start gap-2">
        <label className="flex w-full flex-col gap-1">
          <span className="label">Assignee</span>
          <select key={assigneeId ?? 'none'} aria-label="Assignee" defaultValue={assigneeId ?? ''} disabled={busy} className="field w-full"
            onChange={(e) => patch({ assignee_id: e.target.value ? Number(e.target.value) : null })}>
            <AssigneeOptions users={users} meId={meId} />
          </select>
        </label>
        {assigneeId !== meId && (
          <button type="button" disabled={busy} className="btn btn-sm" onClick={() => patch({ assignee_id: meId })}>
            Assign to me
          </button>
        )}
      </div>
      {error && <p role="alert" className="col-span-full text-sm text-red-600 dark:text-red-400">{error}</p>}
    </div>
  );
}
