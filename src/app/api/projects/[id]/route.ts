import { api, json, readJson } from '@/lib/http';
import { getProject, parseId, updateProject } from '@/lib/service';

type Ctx = RouteContext<'/api/projects/[id]'>;

export const GET = api<Ctx>(async (_req, _user, ctx) => json(await getProject(parseId((await ctx.params).id))));
export const PATCH = api<Ctx>(async (req, _user, ctx) =>
  json(await updateProject(parseId((await ctx.params).id), await readJson(req))));
