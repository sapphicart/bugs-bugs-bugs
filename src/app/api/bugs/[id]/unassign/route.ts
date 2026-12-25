import { api, json } from '@/lib/http';
import { parseId, unassignMe } from '@/lib/service';

export const POST = api<RouteContext<'/api/bugs/[id]/unassign'>>(async (_req, user, ctx) =>
  json(await unassignMe(user, parseId((await ctx.params).id))));
