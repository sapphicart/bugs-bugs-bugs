import { ping } from '@/lib/db';

export async function GET() {
  const ok = await ping();
  return Response.json({ ok }, { status: ok ? 200 : 503, headers: { 'Cache-Control': 'no-store' } });
}
