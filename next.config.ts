import type { NextConfig } from 'next';
import { PHASE_DEVELOPMENT_SERVER } from 'next/constants';

// NEXT_BASE_PATH serves the app under a path prefix, e.g. /absproxy/3001 for
// code-server's proxy (see `npm run dev:proxy`). It is fixed at build/dev start.
const basePath = process.env.NEXT_BASE_PATH || '';
if (basePath && !/^\/[^\s]*[^/\s]$/.test(basePath)) {
  throw new Error('NEXT_BASE_PATH must start with "/" and must not end with "/"');
}

export default function config(phase: string): NextConfig {
  const dev = phase === PHASE_DEVELOPMENT_SERVER;
  const csp = [
    "default-src 'self'",
    // Next.js needs inline scripts without a nonce set-up; dev mode also needs eval.
    `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ''}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' blob: data:",
    "font-src 'self'",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');

  return {
    // Every page reads the signed-in user, so all pages are per request; no component caching.
    cacheComponents: false,
    basePath: basePath || undefined,
    env: { NEXT_PUBLIC_BASE_PATH: basePath },
    output: 'standalone',
    // A separate build folder (used by the tests) so a build does not collide with `next dev`.
    distDir: process.env.NEXT_DIST_DIR || '.next',
    poweredByHeader: false,
    // Hosts allowed to load dev-only resources (HMR) when the page is opened through a proxy.
    allowedDevOrigins: (process.env.DEV_ORIGINS || '127.0.0.1')
      .split(',').map((s) => s.trim()).filter(Boolean),
    turbopack: {
      rules: {
        '*.css': { loaders: ['@tailwindcss/turbopack'], as: '*.css' },
      },
    },
    async headers() {
      return [{
        source: '/:path*',
        headers: [
          { key: 'Content-Security-Policy', value: csp },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'same-origin' },
          { key: 'X-Frame-Options', value: 'DENY' },
        ],
      }];
    },
  };
}
