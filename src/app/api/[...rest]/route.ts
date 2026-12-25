import { json } from '@/lib/http';

// Unknown API paths answer with JSON, not with the HTML not-found page.
const notFound = async () => json({ error: 'API route not found' }, 404);
export { notFound as GET, notFound as POST, notFound as PATCH, notFound as PUT, notFound as DELETE };
