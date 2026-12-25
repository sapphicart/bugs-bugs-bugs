import { api, json, readJson } from '@/lib/http';
import { addComment, parseId } from '@/lib/service';

export const POST = api<RouteContext<'/api/bugs/[id]/comments'>>(async (req, user, ctx) =>
  json(await addComment(user, parseId((await ctx.params).id), await readJson(req)), 201));
