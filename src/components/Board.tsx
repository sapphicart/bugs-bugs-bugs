import Link from 'next/link';
import type { Bug } from '@/lib/service';
import { STATUS_LABEL, type Priority, type Status } from '@/lib/constants';
import { TypeTag } from '@/components/badges';

const CARD_COLOR: Record<Priority, string> = {
  critical: 'bg-red-50 dark:bg-red-950/50',
  high: 'bg-blue-50 dark:bg-blue-950/50',
  medium: 'bg-fuchsia-50 dark:bg-fuchsia-950/50',
  low: 'bg-orange-50 dark:bg-orange-950/50',
};
const LINE_COLOR: Record<Priority, string> = {
  critical: 'border-red-400',
  high: 'border-blue-400',
  medium: 'border-fuchsia-400',
  low: 'border-orange-400',
};
const pad = (n: number) => String(n).padStart(2, '0');

export function Board({ bugs, statuses, showProject = true }: {
  bugs: Bug[]; statuses: readonly Status[]; showProject?: boolean;
}) {
  return (
    <div className="flex items-start gap-4 overflow-x-auto pb-2">
      {statuses.map((s) => {
        const items = bugs.filter((b) => b.status === s);
        return (
          <section key={s} className="flex min-w-56 flex-1 flex-col gap-3" aria-label={STATUS_LABEL[s]}>
            <h2 className="flex justify-between rounded-lg bg-brand-salmon px-3 py-2 text-sm font-semibold text-brand-ink dark:bg-brand-purple dark:text-white">
              <span>{STATUS_LABEL[s]}</span>
              <span className="tabular-nums">{pad(items.length)}</span>
            </h2>
            {items.map((b) => <BoardCard key={b.id} bug={b} showProject={showProject} />)}
          </section>
        );
      })}
    </div>
  );
}

function BoardCard({ bug, showProject }: { bug: Bug; showProject: boolean }) {
  return (
    <Link href={`/bugs/${bug.id}`} className={`block rounded-lg p-3 text-sm hover:shadow-md ${CARD_COLOR[bug.priority]}`}>
      <div className="flex items-start justify-between gap-2 font-semibold">
        <span className="min-w-0 break-words">{showProject ? bug.project_name : bug.title}</span>
        <span aria-hidden>→</span>
      </div>
      {showProject && <div className="mt-2 break-words font-medium">{bug.title}</div>}
      <div className={`mt-2 border-b pb-2 ${LINE_COLOR[bug.priority]}`}>
        <TypeTag type={bug.type} />
      </div>
      {bug.description && <p className="mt-2 line-clamp-6 break-words text-xs">{bug.description}</p>}
      <div className="mt-3 text-xs">
        <span className="font-semibold">Assigned to: </span>
        {bug.assignee ? bug.assignee.display_name || bug.assignee.username : 'Unassigned'}
      </div>
    </Link>
  );
}