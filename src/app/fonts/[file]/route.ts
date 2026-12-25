import { FONT_FILES, isFontFile, type FontFile } from '@/lib/fonts';

// Gets a font from FONT_BASE_URL on the server, so the storage address never reaches the browser.
// Each file is kept in memory after the first request.
const cache = new Map<FontFile, ArrayBuffer>();

const fail = (status: number) => new Response(null, { status, headers: { 'Cache-Control': 'no-store' } });

export async function GET(_req: Request, ctx: RouteContext<'/fonts/[file]'>) {
  const { file } = await ctx.params;
  const source = process.env.FONT_BASE_URL?.replace(/\/+$/, '');
  if (!isFontFile(file) || !source) return fail(404);

  let data = cache.get(file);
  if (!data) {
    try {
      const r = await fetch(`${source}/${file}`, { cache: 'no-store', signal: AbortSignal.timeout(10_000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      data = await r.arrayBuffer();
      cache.set(file, data);
    } catch (err) {
      // The browser then uses its own Helvetica or Arial. The log does not show the address.
      console.error(`font ${file} not loaded: ${err instanceof Error ? err.message : 'unknown error'}`);
      return fail(502);
    }
  }
  return new Response(data, {
    headers: { 'Content-Type': FONT_FILES[file].mime, 'Cache-Control': 'public, max-age=86400' },
  });
}
