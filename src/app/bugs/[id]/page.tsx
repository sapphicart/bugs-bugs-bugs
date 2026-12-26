import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getUser, orNotFound } from '@/lib/session';
import { getBugDetail, listUsers, parseId } from '@/lib/service';
import { storageEnabled } from '@/lib/storage';
import { userName } from '@/lib/format';
import { PriorityTag, StatusBadge, TypeTag } from '@/components/badges';
import { BugControls } from '@/components/BugControls';
import { EditBugButton } from '@/components/BugButtons';
import { CommentForm, DeleteCommentButton } from '@/components/Comments';
import { ImageGallery } from '@/components/Images';
import { TimeAgo } from '@/components/TimeAgo';

export default async function BugPage(props: PageProps<'/bugs/[id]'>) {
  const user = await getUser();
  if (!user) return null;
  const { id } = await props.params;
  let bugId: number;
  try {
    bugId = parseId(id);
  } catch {
    notFound();
  }
  const [bug, users] = await Promise.all([orNotFound(getBugDetail(bugId)), listUsers()]);

  return (
    <div className="flex flex-col gap-4">
      <div className="text-sm text-muted">
        <Link href={`/projects/${bug.project_id}`} className="text-brand-magenta hover:underline dark:text-brand-salmon">{bug.project_name}</Link>
        {' / '}#{bug.id}
      </div>
      <div className="flex items-center justify-between gap-4">
        <div className='flex items-center justify-center gap-4'>
          <h1 className="break-words text-2xl font-bold">{bug.title}</h1>
          <StatusBadge status={bug.status} />
        </div>
        <EditBugButton bug={{ id: bug.id, title: bug.title, description: bug.description, images: bug.images }} allowImages={storageEnabled()} />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <TypeTag type={bug.type} />
        <PriorityTag priority={bug.priority} />
        <span className="text-sm text-muted">
          reported by {userName(bug.reporter)}, <TimeAgo iso={bug.created_at} />
        </span>
      </div>
      <section className="flex flex-col gap-4 pb-4">
         {bug.description
          ? <div className="whitespace-pre-wrap">{bug.description}</div>
          : <p className="text-muted"> No description.</p>}
         <ImageGallery ids={bug.images} />
      </section>

      <BugControls
        bugId={bug.id}
        status={bug.status}
        priority={bug.priority}
        type={bug.type}
        assigneeId={bug.assignee?.id ?? null}
        users={users}
        meId={user.id}
      />

      <section className="flex flex-col gap-3">
        <h2 className="mt-2 font-semibold">Comments ({bug.comments.length})</h2>
        {bug.comments.length === 0 && <p className="text-sm text-muted">No comments yet.</p>}
        {bug.comments.map((c) => (
          <article key={c.id} className="card p-4">
            <div className="mb-1 flex items-center justify-between gap-4 text-sm">
              <span><strong>{userName(c.author)}</strong> <TimeAgo iso={c.created_at} className="text-muted" /></span>
              {c.author.id === user.id && <DeleteCommentButton commentId={c.id} />}
            </div>
            {c.body && <div className="whitespace-pre-wrap break-words">{c.body}</div>}
            {c.images.length > 0 && <div className="mt-3"><ImageGallery ids={c.images} /></div>}
          </article>
        ))}
        <CommentForm bugId={bug.id} allowImages={storageEnabled()} />
      </section>
    </div>
  );
}
