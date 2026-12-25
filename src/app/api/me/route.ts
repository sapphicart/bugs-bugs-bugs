import { api, json } from '@/lib/http';

export const GET = api(async (_req, user) => json({ user }));
