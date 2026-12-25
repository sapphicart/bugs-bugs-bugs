'use client';
import { createContext, useContext, useState, useSyncExternalStore, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { FiMenu } from 'react-icons/fi';

const WIDE = '(min-width: 48rem)'; // same as Tailwind's md

function subscribe(onChange: () => void) {
  const mq = window.matchMedia(WIDE);
  mq.addEventListener('change', onChange);
  return () => mq.removeEventListener('change', onChange);
}

// Small and big screens are tracked separately, so each gets its own starting state.
const SidebarContext = createContext({ narrowOpen: false, wideOpen: true, expanded: false, toggle: () => {} });

export function SidebarProvider({ children }: { children: ReactNode }) {
  const [narrowOpen, setNarrowOpen] = useState(false);
  const [wideOpen, setWideOpen] = useState(true);
  const isWide = useSyncExternalStore(subscribe, () => window.matchMedia(WIDE).matches, () => false);
  const pathname = usePathname();
  const [seenPath, setSeenPath] = useState(pathname);
  if (seenPath !== pathname) { setSeenPath(pathname); setNarrowOpen(false); }

  const expanded = isWide ? wideOpen : narrowOpen;
  const toggle = () => (isWide ? setWideOpen((o) => !o) : setNarrowOpen((o) => !o));

  return (
    <SidebarContext.Provider value={{ narrowOpen, wideOpen, expanded, toggle }}>
      {/* On small screens, any link click closes the sidebar */}
      <div className="contents" onClick={(e) => { if ((e.target as Element).closest('a')) setNarrowOpen(false); }}>
        {children}
      </div>
    </SidebarContext.Provider>
  );
}

export function SidebarToggle() {
  const { expanded, toggle } = useContext(SidebarContext);
  return (
    <button type="button" className="-mr-3 rounded-md p-2 hover:bg-hover" onClick={toggle}
      aria-label="Toggle sidebar" aria-expanded={expanded} aria-controls="sidebar">
      <FiMenu aria-hidden className="size-5" />
    </button>
  );
}

export function Sidebar({ children }: { children: ReactNode }) {
  const { narrowOpen, wideOpen } = useContext(SidebarContext);
  return (
    <aside id="sidebar"
      className={`${narrowOpen ? 'block' : 'hidden'} ${wideOpen ? 'md:block' : 'md:hidden'} fixed inset-x-0 bottom-0 top-14 z-20 overflow-y-auto bg-surface p-4 md:sticky md:bottom-auto md:h-[calc(100dvh-3.5rem)] md:w-64 md:shrink-0 md:self-start md:border-r md:border-line`}>
      {children}
    </aside>
  );
}