'use client';
import { useSyncExternalStore } from 'react';

// A clock that ticks once a minute. On the server and during hydration the
// snapshot is null, so the first client render matches the server HTML (a
// fixed UTC text); after hydration React re-renders with relative time.
function subscribe(onChange: () => void) {
  const t = setInterval(onChange, 60_000);
  return () => clearInterval(t);
}
const clientMinute = () => Math.floor(Date.now() / 60_000);
const serverMinute = () => null;

function fixed(iso: string): string {
  return `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC`;
}

function relative(iso: string, nowMs: number): string {
  const sec = Math.max(0, (nowMs - new Date(iso).getTime()) / 1000);
  const units: [string, number][] = [['year', 31536000], ['month', 2592000], ['day', 86400], ['hour', 3600], ['minute', 60]];
  for (const [u, n] of units) {
    if (sec >= n) {
      const v = Math.floor(sec / n);
      return `${v} ${u}${v > 1 ? 's' : ''} ago`;
    }
  }
  return 'just now';
}

export function TimeAgo({ iso, className }: { iso: string; className?: string }) {
  const minute = useSyncExternalStore(subscribe, clientMinute, serverMinute);
  if (minute === null) return <time dateTime={iso} className={className}>{fixed(iso)}</time>;
  // Minute precision; an age below zero (clock rounding) shows as "just now".
  return (
    <time dateTime={iso} className={className} title={new Date(iso).toLocaleString()}>
      {relative(iso, minute * 60_000)}
    </time>
  );
}
