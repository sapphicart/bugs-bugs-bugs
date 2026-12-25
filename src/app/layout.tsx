import type { Metadata } from 'next';
import { Suspense } from 'react';
import Link from 'next/link';
import './globals.css';
import { config } from '@/lib/config';
import { FONT_FACE_CSS } from '@/lib/fonts';
import { getUser } from '@/lib/session';
import { listProjects, sidebarStats } from '@/lib/service';
import { NavLinks, ProjectLink, SignOutButton } from '@/components/Nav';
import { NewProjectButton } from '@/components/ProjectButtons';
import { SignInRedirect } from '@/components/SignInRedirect';
import { Sidebar, SidebarProvider, SidebarToggle } from '@/components/Sidebar';
import { PRIORITY_LABEL, TYPES, TYPE_LABEL, type Priority } from '@/lib/constants';

const PRIORITY_CARDS: [Priority, string][] = [
  ['critical', 'bg-red-100 dark:bg-red-950'],
  ['high', 'bg-blue-100 dark:bg-blue-950'],
  ['medium', 'bg-fuchsia-100 dark:bg-fuchsia-950'],
  ['low', 'bg-orange-100 dark:bg-orange-950'],
];
const pad = (n: number) => String(n).padStart(2, '0');

export const metadata: Metadata = {
  title: 'Bug tracker',
  description: 'Projects, bugs and other issues',
  icons: { icon: "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Ccircle cx='8' cy='8' r='7' fill='%234f46e5'/%3E%3C/svg%3E" },
};

export default async function RootLayout({ children }: LayoutProps<'/'>) {
  const user = await getUser();
  return (
    <html lang="en" className="h-full antialiased">
      <head><style dangerouslySetInnerHTML={{ __html: FONT_FACE_CSS }} /></head>
      <body className="min-h-full font-sans">
        {user ? <Shell userName={user.display_name || user.username}>{children}</Shell> : <SignedOut />}
      </body>
    </html>
  );
}

function SignedOut() {
  if (config().authMode === 'oidc') return <SignInRedirect />;
  return (
    <main className="mx-auto max-w-lg p-10">
      <h1 className="text-2xl font-bold">Not signed in</h1>
      <p className="mt-2 text-muted">
        This app needs an authentik sign-in. Open it through its public address and sign in there.
      </p>
    </main>
  );
}

async function Shell({ userName, children }: { userName: string; children: React.ReactNode }) {
  const [projects, stats] = await Promise.all([listProjects(), sidebarStats()]);
  const showSignOut = config().authMode !== 'dev';
  return (
    <SidebarProvider>
      <div className="flex min-h-screen flex-col">
        <header className="sticky top-0 z-10 flex h-14 items-center gap-6 border-b border-line bg-surface/90 px-5 backdrop-blur">
          <SidebarToggle />
          <Link href="/" className="font-heading font-bold">s1dlabs bug tracker</Link>
          <Suspense fallback={<nav className="hidden sm:flex" />}><NavLinks /></Suspense>
          <div className="ml-auto flex items-center gap-3 text-sm text-muted">
            <span>{userName}</span>
            {showSignOut && <SignOutButton />}
          </div>
        </header>
        <div className="flex flex-1 flex-col md:flex-row">
          <Sidebar>
            <Link href="/" className="mb-4 block border-b border-line pb-4 font-heading text-2xl font-bold leading-tight">
              Bug Tracking<br />System
            </Link>

            <dl className="space-y-2 border-b border-line py-4 text-sm font-semibold">
              {([['Total issues', stats.total], ['Pending', stats.pending], ['Resolved', stats.resolved]] as const).map(([label, n]) => (
                <div key={label} className="flex justify-between">
                  <dt>{label}</dt>
                  <dd className="tabular-nums">{pad(n)}</dd>
                </div>
              ))}
            </dl>

            <h2 className="mb-2 mt-4 text-sm font-semibold">Priority</h2>
            <div className="grid grid-cols-2 gap-2">
              {PRIORITY_CARDS.map(([p, color]) => (
                <Link key={p} href={`/bugs?priority=${p}&status=open,in_progress`} className={`rounded-xl p-3 hover:opacity-80 ${color}`}>
                  <div className="text-xs">{PRIORITY_LABEL[p]}</div>
                  <div className="mt-1 text-2xl font-bold tabular-nums">{pad(stats.priority[p])}</div>
                </Link>
              ))}
            </div>

            <div className="mb-2 mt-5 flex items-center justify-between">
              <h2 className="text-sm font-semibold">Projects</h2>
              <NewProjectButton label="+ Add" className="px-2 text-sm text-muted hover:text-fg" />
            </div>
            {projects.length ? (
              <nav className="flex flex-col gap-0.5">
                {projects.map((p) => <ProjectLink key={p.id} id={p.id} name={p.name} openCount={p.open_count} />)}
              </nav>
            ) : (
              <p className="text-sm text-muted">No projects yet. Create one to start.</p>
            )}

            <h2 className="mb-2 mt-5 text-sm font-semibold">Category</h2>
            <nav className="flex flex-col gap-0.5">
              {TYPES.map((t) => (
                <Link key={t} href={`/bugs?type=${t}&status=open,in_progress`}
                  className="flex justify-between rounded-md px-2 py-1 text-sm text-muted hover:bg-hover">
                  <span>{TYPE_LABEL[t]}</span>
                  <span className="tabular-nums">{pad(stats.type[t])}</span>
                </Link>
              ))}
            </nav>
          </Sidebar>
          <main className="w-full min-w-0 max-w-6xl flex-1 p-5 md:p-8">{children}</main>
        </div>
      </div>
    </SidebarProvider>
  );
}