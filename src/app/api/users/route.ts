import { api, json } from '@/lib/http';
import { listUsers } from '@/lib/service';

export const GET = api(async () => json(await listUsers()));
