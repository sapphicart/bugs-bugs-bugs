'use client';

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="py-10">
      <h1 className="text-2xl font-bold">Something went wrong</h1>
      <p className="mt-2 text-muted">{error.digest ? `Error reference: ${error.digest}` : error.message}</p>
      <button type="button" className="btn mt-4" onClick={reset}>Try again</button>
    </div>
  );
}
