import { api, json } from '@/lib/http';
import { dashboard } from '@/lib/service';

export const GET = api(async (_req, user) => json(await dashboard(user)));
