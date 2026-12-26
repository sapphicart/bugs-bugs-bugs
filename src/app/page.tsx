import { getUser, type SearchParams } from '@/lib/session';
import {
  HttpError, type Bug, getterFromSearchParams, listBugs, listProjects, listUsers, parseBugFilters,
} from '@/lib/service';
import { STATUSES, type Status } from '@/lib/constants';
import { Board } from '@/components/Board';
import { storageEnabled } from '@/lib/storage';
import { NewBugButton } from '@/components/BugButtons';
import { DashboardFilter } from '@/components/DashboardFilter';

const split = (v: string | undefined) => (v ? v.split(',').filter(Boolean) : []);

export default async function DashboardPage(props: PageProps<'/'>) {
  const user = await getUser();
  if (!user) return null; // the layout shows the sign-in screen
  const get = getterFromSearchParams((await props.searchParams) as SearchParams);
  // Only the four dashboard filters are read from the URL.
  const only = (k: string) => (['project', 'type', 'status', 'priority'].includes(k) ? get(k) : undefined);
  const values = { project: get('project') ?? '', type: split(get('type')), status: split(get('status')), priority: split(get('priority')) };

  const [projects, users] = await Promise.all([listProjects(), listUsers()]);
  let bugs: Bug[] | null = null;
  let statuses: readonly Status[] = STATUSES;
  let filterError: string | null = null;
  try {
    const filters = parseBugFilters(only);
    statuses = filters.status ? STATUSES.filter((s) => filters.status!.includes(s)) : STATUSES;
    bugs = await listBugs(user, filters);
  } catch (err) {
    if (!(err instanceof HttpError) || err.status !== 400) throw err;
    filterError = err.message;
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-bold">Dashboard</h1>
        <div className="flex items-center gap-2">
          <DashboardFilter path="/" values={values} projects={projects.map((p) => ({ id: p.id, name: p.name }))} />
          <NewBugButton projects={projects.map((p) => ({ id: p.id, name: p.name }))} users={users} meId={user.id} allowImages={storageEnabled()} />
        </div>
      </div>
      {bugs
        ? <Board bugs={bugs} statuses={statuses} />
        : <p role="alert" className="card p-4 text-sm text-red-600">Invalid filter: {filterError}</p>}
    </div>
  );
}
