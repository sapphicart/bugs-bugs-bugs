// Status indicators, priority tags and type indicators. No hooks: usable on server and client.
import {
  PRIORITY_LABEL, STATUS_LABEL, TYPE_LABEL,
  type BugType, type Priority, type Status,
} from '@/lib/constants';

// Full class names (not built from parts), so Tailwind finds them in the source.
export const STATUS_DOT: Record<Status, string> = {
  open: 'bg-sky-500',
  in_progress: 'bg-amber-500',
  resolved: 'bg-emerald-500',
  closed: 'bg-zinc-400',
};

export const PRIORITY_STYLE: Record<Priority, string> = {
  low: 'bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300',
  medium: 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300',
  high: 'bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-300',
  critical: 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300',
};

export const PRIORITY_BAR: Record<Priority, string> = {
  low: 'bg-zinc-400',
  medium: 'bg-sky-500',
  high: 'bg-orange-500',
  critical: 'bg-red-600',
};

export const TYPE_STYLE: Record<BugType, string> = {
  bug: 'border-rose-300 text-rose-700 dark:border-rose-800 dark:text-rose-300',
  design: 'border-fuchsia-300 text-fuchsia-700 dark:border-fuchsia-800 dark:text-fuchsia-300',
  feature: 'border-indigo-300 text-indigo-700 dark:border-indigo-800 dark:text-indigo-300',
  improvement: 'border-teal-300 text-teal-700 dark:border-teal-800 dark:text-teal-300',
  docs: 'border-slate-300 text-slate-700 dark:border-slate-700 dark:text-slate-300',
  task: 'border-lime-400 text-lime-800 dark:border-lime-800 dark:text-lime-300',
};

export const TYPE_ICON: Record<BugType, string> = {
  bug: '🐞',
  design: '🎨',
  feature: '✨',
  improvement: '🔧',
  docs: '📄',
  task: '✅',
};

export function StatusDot({ status }: { status: Status }) {
  return <span aria-hidden className={`inline-block size-2.5 shrink-0 rounded-full ${STATUS_DOT[status]}`} />;
}

export function StatusBadge({ status }: { status: Status }) {
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-sm">
      <StatusDot status={status} />
      {STATUS_LABEL[status]}
    </span>
  );
}

export function PriorityTag({ priority }: { priority: Priority }) {
  return (
    <span className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold ${PRIORITY_STYLE[priority]}`}>
      {PRIORITY_LABEL[priority]}
    </span>
  );
}

export function TypeTag({ type }: { type: BugType }) {
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-md border px-1.5 py-0.5 text-xs font-medium ${TYPE_STYLE[type]}`}>
      <span aria-hidden>{TYPE_ICON[type]}</span>
      {TYPE_LABEL[type]}
    </span>
  );
}
