import Link from 'next/link';
import type { Bug } from '@/lib/service';
import { PriorityTag, StatusBadge, TypeTag } from './badges';
import { TimeAgo } from './TimeAgo';

const name = (u: { username: string; display_name: string | null }) => u.display_name || u.username;

export function BugTable({ bugs, showProject = true, compact = false }: { bugs: Bug[]; showProject?: boolean; compact?: boolean }) {
  if (!bugs.length) {
    return <div className="card p-8 text-center text-sm text-muted">No issues match.</div>;
  }
  const project = showProject && !compact;
  const th = 'px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-muted';
  return (
    <div className="card overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="bg-page">
          <tr>
            <th className={th}>#</th>
            <th className={th}>Title</th>
            {project && <th className={`${th} hidden lg:table-cell`}>Project</th>}
            {!compact && <th className={th}>Type</th>}
            <th className={th}>Status</th>
            <th className={th}>Priority</th>
            {!compact && <th className={`${th} hidden md:table-cell`}>Assignee</th>}
            {!compact && <th className={`${th} hidden md:table-cell`}>Updated</th>}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {bugs.map((b) => (
            <tr key={b.id} className="hover:bg-hover">
              <td className="px-3 py-2 text-muted">#{b.id}</td>
              <td className="px-3 py-2">
                <Link href={`/bugs/${b.id}`} className="font-medium hover:underline">{b.title}</Link>
                {b.comment_count > 0 && <span className="ml-2 text-xs text-muted" title="Comments">💬 {b.comment_count}</span>}
                {compact && <div className="mt-1"><TypeTag type={b.type} /></div>}
              </td>
              {project && (
                <td className="hidden px-3 py-2 lg:table-cell">
                  <Link href={`/projects/${b.project_id}`} className="text-brand-magenta hover:underline dark:text-brand-salmon">{b.project_name}</Link>
                </td>
              )}
              {!compact && <td className="px-3 py-2"><TypeTag type={b.type} /></td>}
              <td className="px-3 py-2"><StatusBadge status={b.status} /></td>
              <td className="px-3 py-2"><PriorityTag priority={b.priority} /></td>
              {!compact && (
                <td className="hidden px-3 py-2 md:table-cell">
                  {b.assignee ? name(b.assignee) : <span className="text-muted">Unassigned</span>}
                </td>
              )}
              {!compact && <td className="hidden px-3 py-2 text-xs text-muted md:table-cell"><TimeAgo iso={b.updated_at} /></td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
