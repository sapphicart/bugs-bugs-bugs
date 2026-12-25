import { api, json } from '@/lib/http';
import { listBugs, parseBugFilters } from '@/lib/service';

export const GET = api(async (req, user) => {
  const sp = req.nextUrl.searchParams;
  return json(await listBugs(user, parseBugFilters((k) => sp.get(k) ?? undefined)));
});
