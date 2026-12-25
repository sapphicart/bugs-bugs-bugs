'use client';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { api } from '@/lib/client-api';
import { BASE_PATH } from '@/lib/constants';

export function NavLinks() {
  const pathname = usePathname();
  const assignee = useSearchParams().get('assignee');
  const links = [
    { href: '/', label: 'Dashboard', active: pathname === '/' },
    { href: '/bugs', label: 'All issues', active: pathname === '/bugs' && assignee !== 'me' },
    { href: '/bugs?assignee=me', label: 'Assigned to me', active: pathname === '/bugs' && assignee === 'me' },
    { href: '/connect', label: 'Connect Claude', active: pathname === '/connect' },
  ];
  return (
    <nav className="hidden gap-4 text-sm sm:flex">
      {links.map((l) => (
        <Link key={l.href} href={l.href}
          className={l.active ? 'font-semibold text-fg' : 'text-muted hover:text-fg'}>
          {l.label}
        </Link>
      ))}
    </nav>
  );
}

export function ProjectLink({ id, name, openCount }: { id: number; name: string; openCount: number }) {
  const pathname = usePathname();
  const active = pathname === `/projects/${id}`;
  return (
    <Link href={`/projects/${id}`}
      className={`flex items-center justify-between gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-hover ${active ? 'bg-hover font-semibold' : ''}`}>
      <span className="truncate">{name}</span>
      <span className="text-xs text-muted" title="Open issues">{openCount}</span>
    </Link>
  );
}

export function SignOutButton() {
  return (
    <button type="button" className="btn btn-sm" onClick={async () => {
      try {
        const r = await api<{ redirect?: string }>('POST', '/auth/logout');
        window.location.href = r?.redirect || `${BASE_PATH}/`;
      } catch (err) {
        window.alert((err as Error).message);
      }
    }}>
      Sign out
    </button>
  );
}
