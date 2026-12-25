import { api, json, readJson } from '@/lib/http';
import { createProject, listProjects } from '@/lib/service';

export const GET = api(async () => json(await listProjects()));
export const POST = api(async (req, user) => json(await createProject(user, await readJson(req)), 201));
