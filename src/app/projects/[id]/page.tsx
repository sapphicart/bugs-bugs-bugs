import { notFound } from 'next/navigation';
import { getUser, orNotFound, type SearchParams } from '@/lib/session';
import {
  BUG_LIST_LIMIT, HttpError, type Bug, getProject, getterFromSearchParams, listBugs, listUsers, parseBugFilters, parseId,
} from '@/lib/service';
import { STATUSES, type Status } from '@/lib/constants';
import { plural, userName } from '@/lib/format';
import { Board } from '@/components/Board';
import { storageEnabled } from '@/lib/storage';
import { NewBugButton } from '@/components/BugButtons';
import { EditProjectButton } from '@/components/ProjectButtons';
import { Filters } from '@/components/Filters';

export default async function ProjectPage(props: PageProps<'/projects/[id]'>) {
  const user = await getUser();
  if (!user) return null;

  const { id } = await props.params;
  let projectId: number;
  try {
    projectId = parseId(id);
  } catch {
    notFound();
  }

  const sp = (await props.searchParams) as SearchParams;
  const get = getterFromSearchParams(sp);
  const values = { status: get('status'), priority: get('priority'), type: get('type'), assignee: get('assignee'), q: get('q') };
  const [project, users] = await Promise.all([orNotFound(getProject(projectId)), listUsers()]);

  let bugs: Bug[] | null = null;
  let statuses: readonly Status[] = STATUSES;
  let filterError: string | null = null;
  try {
    const filters = parseBugFilters(get);
    statuses = filters.status ?? STATUSES;
    bugs = await listBugs(user, { ...filters, project: projectId });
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
        <div className="min-w-0">
          <h1 className="text-2xl font-bold">{project.name}</h1>
          <p className="text-sm text-muted">
            {project.open_count} open of {plural(project.bug_count, 'issue')} · created by {userName(project.created_by)}
            {count && <> · {count}</>}
          </p>
          {project.description && <p className="mt-2 whitespace-pre-wrap break-words">{project.description}</p>}
        </div>
        <div className="flex gap-2">
          <EditProjectButton project={{ id: project.id, name: project.name, description: project.description }} />
          <NewBugButton projectId={project.id} users={users} meId={user.id} allowImages={storageEnabled()} />
        </div>
      </div>
      <Filters path={`/projects/${project.id}`} values={values} users={users} />
      {bugs
        ? <Board bugs={bugs} statuses={statuses} showProject={false} />
        : <p role="alert" className="card p-4 text-sm text-red-600">Invalid filter: {filterError}</p>}
    </div>
  );
}