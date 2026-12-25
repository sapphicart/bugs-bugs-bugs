import { api, json, readJson } from '@/lib/http';
import { createBug, parseId } from '@/lib/service';

type Ctx = RouteContext<'/api/projects/[id]/bugs'>;

export const POST = api<Ctx>(async (req, user, ctx) =>
  json(await createBug(user, parseId((await ctx.params).id), await readJson(req)), 201));
