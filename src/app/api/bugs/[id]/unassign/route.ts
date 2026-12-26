import { api, json } from '@/lib/http';
import { parseId, unassign } from '@/lib/service';

export const POST = api<RouteContext<'/api/bugs/[id]/unassign'>>(async (_req, _user, ctx) =>
  json(await unassign(parseId((await ctx.params).id))));
