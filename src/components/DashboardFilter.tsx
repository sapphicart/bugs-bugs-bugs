'use client';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import {
  PRIORITIES, PRIORITY_LABEL, STATUSES, STATUS_LABEL, TYPES, TYPE_LABEL,
} from '@/lib/constants';
import { TbFilter2 } from 'react-icons/tb';

export interface DashboardFilterValues { project: string; type: string[]; status: string[]; priority: string[] }

interface Props {
  path: string; // page path without basePath
  values: DashboardFilterValues;
  projects: { id: number; name: string }[];
}

interface Position { top: number; left: number; width: number; maxHeight: number }

// Places the panel under the button, right edges aligned, and keeps it inside the window.
function place(anchor: HTMLElement): Position {
  const r = anchor.getBoundingClientRect();
  const vw = document.documentElement.clientWidth;
  const width = Math.min(vw >= 640 ? 448 : 288, vw - 32);
  const left = Math.max(16, Math.min(r.right - width, vw - width - 16));
  const top = r.bottom + 8;
  return { top, left, width, maxHeight: window.innerHeight - top - 16 };
}

// "Filter" button with a panel: one project, and any number of types, statuses and priorities.
// The choice is kept in the URL (?project=3&type=bug,design&status=open&priority=high).
export function DashboardFilter({ path, values: urlValues, projects }: Props) {
  const router = useRouter();
  // The panel shows a choice at once; the URL and the board follow. A new URL resets the choice.
  const urlKey = JSON.stringify(urlValues);
  const [seenKey, setSeenKey] = useState(urlKey);
  const [values, setValues] = useState(urlValues);
  if (seenKey !== urlKey) { setSeenKey(urlKey); setValues(urlValues); }
  const [pos, setPos] = useState<Position | null>(null); // null means closed
  const open = pos !== null;
  const box = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const active = (values.project ? 1 : 0) + values.type.length + values.status.length + values.priority.length;

  useEffect(() => {
    if (!open) return;
    panel.current?.focus({ preventScroll: true });
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (!box.current?.contains(target) && !panel.current?.contains(target)) setPos(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setPos(null);
      box.current?.querySelector('button')?.focus();
    };
    const onMove = () => { if (box.current) setPos(place(box.current)); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', onMove);
    window.addEventListener('scroll', onMove, true);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onMove);
      window.removeEventListener('scroll', onMove, true);
    };
  }, [open]);

  function go(next: DashboardFilterValues) {
    setValues(next);
    const p = new URLSearchParams();
    if (next.project) p.set('project', next.project);
    for (const k of ['type', 'status', 'priority'] as const) if (next[k].length) p.set(k, next[k].join(','));
    const qs = p.toString();
    router.replace(qs ? `${path}?${qs}` : path, { scroll: false });
  }
  function toggle(k: 'type' | 'status' | 'priority', v: string, all: readonly string[]) {
    const set = new Set(values[k]);
    if (set.has(v)) set.delete(v); else set.add(v);
    go({ ...values, [k]: all.filter((x) => set.has(x)) });
  }

  const group = (k: 'type' | 'status' | 'priority', title: string, all: readonly string[], label: Record<string, string>) => (
    <fieldset>
      <legend className="label mb-1.5">{title}</legend>
      <div className="flex flex-col gap-1">
        {all.map((v) => (
          <label key={v} className="flex items-center gap-2 text-sm">
            <input type="checkbox" className="size-4 accent-brand-magenta dark:accent-brand-salmon"
              checked={values[k].includes(v)} onChange={() => toggle(k, v, all)} />
            {label[v]}
          </label>
        ))}
      </div>
    </fieldset>
  );

  return (
    <div ref={box} className="relative">
      <button type="button" className="btn" aria-haspopup="dialog" aria-expanded={open}
        onClick={() => setPos(open || !box.current ? null : place(box.current))}>
        <TbFilter2 size={20} />
        {active > 0 && (
          <span className="rounded-full bg-brand-pink px-1.5 text-xs font-bold text-brand-ink" aria-label={`${active} active`}>{active}</span>
        )}
      </button>
      {pos && createPortal(
        <div ref={panel} tabIndex={-1} role="dialog" aria-label="Filter issues"
          className="card overflow-y-auto p-4 shadow-lg" style={{ ...pos, position: 'fixed', zIndex: 50 }}>
          <label className="block">
            <span className="label mb-1.5 block">Project</span>
            <select className="field w-full" value={values.project} onChange={(e) => go({ ...values, project: e.target.value })}>
              <option value="">All projects</option>
              {projects.map((p) => <option key={p.id} value={String(p.id)}>{p.name}</option>)}
              {values.project && !projects.some((p) => String(p.id) === values.project) && <option value={values.project}>{values.project}</option>}
            </select>
          </label>
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
            {group('type', 'Type', TYPES, TYPE_LABEL)}
            {group('status', 'Status', STATUSES, STATUS_LABEL)}
            {group('priority', 'Priority', PRIORITIES, PRIORITY_LABEL)}
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <button type="button" className="btn btn-sm" disabled={active === 0}
              onClick={() => go({ project: '', type: [], status: [], priority: [] })}>Clear all</button>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setPos(null)}>Done</button>
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}