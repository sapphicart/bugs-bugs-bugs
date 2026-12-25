'use client';
import { useEffect } from 'react';
import { BASE_PATH } from '@/lib/constants';

// OIDC mode, not signed in: go to the sign-in route and come back to this page afterwards.
export function SignInRedirect() {
  useEffect(() => {
    const here = window.location.pathname.slice(BASE_PATH.length) + window.location.search;
    window.location.replace(`${BASE_PATH}/auth/login?return_to=${encodeURIComponent(here || '/')}`);
  }, []);
  return <p className="p-8 text-muted">Redirecting to sign-in…</p>;
}
