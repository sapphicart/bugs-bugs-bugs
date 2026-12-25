import 'server-only';
import { cache } from 'react';
import { cookies, headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { userFrom } from './auth';
import { HttpError } from './service';

// The signed-in user of the current request (one lookup per request, shared by layout and page).
export const getUser = cache(async () => userFrom(await headers(), await cookies()));

// Turns a 404 HttpError from the data layer into the Next.js not-found page.
export async function orNotFound<T>(p: Promise<T>): Promise<T> {
  try {
    return await p;
  } catch (err) {
    if (err instanceof HttpError && err.status === 404) notFound();
    throw err;
  }
}

export type SearchParams = Record<string, string | string[] | undefined>;
