import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="py-10">
      <h1 className="text-2xl font-bold">Not found</h1>
      <p className="mt-2 text-muted">This page or item does not exist.</p>
      <Link href="/" className="mt-4 inline-block text-brand-magenta hover:underline dark:text-brand-salmon">Back to the dashboard</Link>
    </div>
  );
}
