import { getUser, type SearchParams } from '@/lib/session';
import {
  BUG_LIST_LIMIT, HttpError, type Bug, getterFromSearchParams, listBugs, listProjects, listUsers, parseBugFilters,
} from '@/lib/service';
import { STATUSES, type Status } from '@/lib/constants';
import { plural } from '@/lib/format';
import { Board } from '@/components/Board';
import { storageEnabled } from '@/lib/storage';
import { NewBugButton } from '@/components/BugButtons';
import { Filters } from '@/components/Filters';

export default async function BugsPage(props: PageProps<'/bugs'>) {
  const user = await getUser();
  if (!user) return null;
  const sp = (await props.searchParams) as SearchParams;
  const get = getterFromSearchParams(sp);
  const values = { status: get('status'), priority: get('priority'), type: get('type'), assignee: get('assignee'), q: get('q') };
  const [projects, users] = await Promise.all([listProjects(), listUsers()]);

  let bugs: Bug[] | null = null;
  let statuses: readonly Status[] = STATUSES;
  let filterError: string | null = null;
  try {
    const filters = parseBugFilters(get);
    statuses = filters.status ?? STATUSES;
    bugs = await listBugs(user, filters);
  } catch (err) {
    if (!(err instanceof HttpError) || err.status !== 400) throw err;
    filterError = err.message;
  }
  const count = bugs
    ? `${plural(bugs.length, 'issue')} shown${bugs.length === BUG_LIST_LIMIT ? ` (first ${BUG_LIST_LIMIT})` : ''}`
    : null;

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">{values.assignee === 'me' ? 'My issues' : 'All issues'}</h1>
          {count && <p className="text-sm text-muted">{count}</p>}
        </div>
        <NewBugButton projects={projects.map((p) => ({ id: p.id, name: p.name }))} users={users} meId={user.id} allowImages={storageEnabled()} />
      </div>
      <Filters path="/bugs" values={values} users={users} />
      {bugs
        ? <Board bugs={bugs} statuses={statuses} />
        : <p role="alert" className="card p-4 text-sm text-red-600">Invalid filter: {filterError}</p>}
    </div>
  );
}