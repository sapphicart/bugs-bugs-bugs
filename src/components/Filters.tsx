'use client';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  PRIORITIES, PRIORITY_LABEL, STATUSES, STATUS_LABEL, TYPES, TYPE_LABEL,
} from '@/lib/constants';

interface Props {
  path: string; // page path without basePath, e.g. /bugs or /projects/3
  values: { status?: string; priority?: string; type?: string; assignee?: string; q?: string };
  users: { id: number; username: string; display_name: string | null }[];
}

const OPEN_SET = 'open,in_progress';

export function Filters({ path, values, users }: Props) {
  const router = useRouter();
  const [q, setQ] = useState(values.q ?? '');
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  function go(change: Partial<Props['values']>) {
    const next = { ...values, q, ...change };
    const p = new URLSearchParams();
    for (const k of ['status', 'priority', 'type', 'assignee', 'q'] as const) {
      const v = next[k]?.trim();
      if (v) p.set(k, v);
    }
    const qs = p.toString();
    router.replace(qs ? `${path}?${qs}` : path, { scroll: false });
  }

  const statusKnown = !values.status || values.status === OPEN_SET || (STATUSES as readonly string[]).includes(values.status);

  return (
    <div className="mb-4 flex flex-wrap gap-2">
      <select aria-label="Status" className="field" key={`status:${values.status ?? ''}`} defaultValue={values.status ?? ''} onChange={(e) => go({ status: e.target.value })}>
        <option value="">Any status</option>
        <option value={OPEN_SET}>Open + in progress</option>
        {STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
        {!statusKnown && <option value={values.status}>{values.status}</option>}
      </select>
      <select aria-label="Priority" className="field" key={`priority:${values.priority ?? ''}`} defaultValue={values.priority ?? ''} onChange={(e) => go({ priority: e.target.value })}>
        <option value="">Any priority</option>
        {PRIORITIES.map((p) => <option key={p} value={p}>{PRIORITY_LABEL[p]}</option>)}
        {values.priority && !(PRIORITIES as readonly string[]).includes(values.priority) && <option value={values.priority}>{values.priority}</option>}
      </select>
      <select aria-label="Type" className="field" key={`type:${values.type ?? ''}`} defaultValue={values.type ?? ''} onChange={(e) => go({ type: e.target.value })}>
        <option value="">Any type</option>
        {TYPES.map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}
        {values.type && !(TYPES as readonly string[]).includes(values.type) && <option value={values.type}>{values.type}</option>}
      </select>
      <select aria-label="Assignee" className="field" key={`assignee:${values.assignee ?? ''}`} defaultValue={values.assignee ?? ''} onChange={(e) => go({ assignee: e.target.value })}>
        <option value="">Anyone</option>
        <option value="me">Assigned to me</option>
        <option value="none">Unassigned</option>
        {users.map((u) => <option key={u.id} value={String(u.id)}>{u.display_name || u.username}</option>)}
      </select>
      <input type="search" aria-label="Search" placeholder="Search title or description" className="field min-w-56 flex-1 sm:flex-none"
        value={q} onChange={(e) => {
          const v = e.target.value;
          setQ(v);
          clearTimeout(timer.current);
          timer.current = setTimeout(() => go({ q: v }), 300);
        }} />
    </div>
  );
}
