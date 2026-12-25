import { api } from '@/lib/http';
import { deleteComment, parseId } from '@/lib/service';

export const DELETE = api<RouteContext<'/api/comments/[id]'>>(async (_req, user, ctx) => {
  await deleteComment(user, parseId((await ctx.params).id));
  return new Response(null, { status: 204 });
});
