import { api, json, readJson } from '@/lib/http';
import { getBugDetail, parseId, updateBug } from '@/lib/service';

type Ctx = RouteContext<'/api/bugs/[id]'>;

export const GET = api<Ctx>(async (_req, _user, ctx) => json(await getBugDetail(parseId((await ctx.params).id))));
export const PATCH = api<Ctx>(async (req, user, ctx) =>
  json(await updateBug(user, parseId((await ctx.params).id), await readJson(req))));
