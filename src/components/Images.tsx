import { BASE_PATH } from '@/lib/constants';

export const imageSrc = (id: number) => `${BASE_PATH}/api/images/${id}`;

// The images of a description or a comment. A click opens the full image in a new tab.
export function ImageGallery({ ids }: { ids: number[] }) {
  if (!ids.length) return null;
  return (
    <ul className="flex flex-wrap gap-3">
      {ids.map((id, i) => (
        <li key={id} className="max-w-full">
          <a href={imageSrc(id)} target="_blank" rel="noopener"
            className="block overflow-hidden rounded-lg border border-line bg-surface hover:border-brand-magenta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-pink dark:hover:border-brand-salmon">
            {/* next/image fetches on the server without the user's sign-in, so it cannot load these. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={imageSrc(id)} alt={`Image ${i + 1} of ${ids.length}, opens in full size`} loading="lazy"
              className="h-48 min-w-16 max-w-full object-contain" />
          </a>
        </li>
      ))}
    </ul>
  );
}
