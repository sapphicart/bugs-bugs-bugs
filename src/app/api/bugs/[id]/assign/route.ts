import { api, json } from '@/lib/http';
import { assignToMe, parseId } from '@/lib/service';

export const POST = api<RouteContext<'/api/bugs/[id]/assign'>>(async (_req, user, ctx) =>
  json(await assignToMe(user, parseId((await ctx.params).id))));
