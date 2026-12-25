import { api } from '@/lib/http';
import { parseId } from '@/lib/service';
import { revokeToken } from '@/lib/tokens';

type Ctx = RouteContext<'/api/tokens/[id]'>;

export const DELETE = api<Ctx>(async (_req, user, ctx) => {
  await revokeToken(user, parseId((await ctx.params).id));
  return new Response(null, { status: 204 });
});
