import { api } from '@/lib/http';
import { discardImage, openImage } from '@/lib/images';
import { parseId } from '@/lib/service';

export const GET = api<RouteContext<'/api/images/[id]'>>(async (_req, user, ctx) => {
  const img = await openImage(user, parseId((await ctx.params).id));
  return new Response(img.body, {
    headers: {
      'Content-Type': img.type,
      'Content-Length': String(img.size),
      'Content-Disposition': `inline; filename="${img.name}"`,
      // An image never changes. "private": only the user's own browser keeps it, not a shared proxy.
      'Cache-Control': 'private, max-age=31536000, immutable',
      'Cross-Origin-Resource-Policy': 'same-origin',
    },
  });
});

export const DELETE = api<RouteContext<'/api/images/[id]'>>(async (_req, user, ctx) => {
  await discardImage(user, parseId((await ctx.params).id));
  return new Response(null, { status: 204 });
});
