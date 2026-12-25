import { api, json, readJson } from '@/lib/http';
import { createToken, listTokens } from '@/lib/tokens';

export const GET = api(async (_req, user) => json(await listTokens(user)));
export const POST = api(async (req, user) => json(await createToken(user, await readJson(req)), 201));
