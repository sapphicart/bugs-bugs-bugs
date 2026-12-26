'use client';
import { useRef, useState, type ClipboardEvent, type DragEvent } from 'react';
import { api } from '@/lib/client-api';
import { IMAGE_TYPES, MAX_IMAGES, MAX_IMAGE_BYTES } from '@/lib/constants';
import { imageSrc } from './Images';

interface Item { key: string; id: number | null; saved: boolean } // id null: upload in progress

const savedItem = (id: number): Item => ({ key: `saved-${id}`, id, saved: true });
let nextKey = 0;

// The images in a form. Files upload as soon as the user adds them; the form then sends only their ids.
// saved: images that are already on the issue (edit form).
export function useImages(enabled: boolean, saved: number[] = []) {
  const [items, setItems] = useState<Item[]>(() => saved.map(savedItem));
  const [error, setError] = useState<string | null>(null);

  async function upload(key: string, file: File) {
    try {
      const { id } = await api<{ id: number }>('POST', '/api/images', file);
      setItems((all) => all.map((x) => (x.key === key ? { ...x, id } : x)));
    } catch (err) {
      setItems((all) => all.filter((x) => x.key !== key));
      setError(`${file.name}: ${(err as Error).message}`);
    }
  }

  function add(files: File[]) {
    setError(null);
    const good: File[] = [];
    for (const f of files) {
      if (!(IMAGE_TYPES as readonly string[]).includes(f.type)) setError(`${f.name}: only PNG, JPEG, GIF and WebP images are allowed`);
      else if (f.size > MAX_IMAGE_BYTES) setError(`${f.name}: larger than ${MAX_IMAGE_BYTES / 1024 / 1024} MB`);
      else if (items.length + good.length >= MAX_IMAGES) setError(`At most ${MAX_IMAGES} images are allowed`);
      else good.push(f);
    }
    const added = good.map((file) => ({ file, key: `new-${nextKey++}` }));
    setItems((all) => [...all, ...added.map(({ key }) => ({ key, id: null, saved: false }))]);
    for (const { key, file } of added) void upload(key, file);
  }

  // Deletes an upload that no issue or comment uses. If this fails, the server removes it later.
  const discard = (item: Item) => {
    if (item.id && !item.saved) api('DELETE', `/api/images/${item.id}`).catch(() => {});
  };

  const ids = items.flatMap((x) => (x.id ? [x.id] : []));
  return {
    enabled, items, error, add, ids,
    uploading: items.some((x) => x.id === null),
    addedIds: items.flatMap((x) => (x.id && !x.saved ? [x.id] : [])),
    removedIds: saved.filter((id) => !ids.includes(id)),
    remove(item: Item) {
      setItems((all) => all.filter((x) => x.key !== item.key));
      discard(item);
    },
    // After a save: the uploads now belong to the issue or comment.
    reset(to: number[] = []) {
      setItems(to.map(savedItem));
      setError(null);
    },
    // The user closed the form without a save.
    cancel() {
      items.forEach(discard);
      setItems([]);
      setError(null);
    },
    // For the <form>: paste a screenshot or drop files anywhere in it.
    formProps: enabled ? {
      onPaste(e: ClipboardEvent) {
        const files = [...e.clipboardData.files];
        // Office programs also put a picture of the text on the clipboard: then the text is what the user wants.
        if (!files.length || e.clipboardData.types.includes('text/plain')) return;
        e.preventDefault();
        add(files);
      },
      onDragOver(e: DragEvent) {
        if (e.dataTransfer.types.includes('Files')) e.preventDefault();
      },
      onDrop(e: DragEvent) {
        if (!e.dataTransfer.files.length) return;
        e.preventDefault();
        add([...e.dataTransfer.files]);
      },
    } : {},
  };
}

export function ImageField({ images }: { images: ReturnType<typeof useImages> }) {
  const input = useRef<HTMLInputElement>(null);
  if (!images.enabled && !images.items.length) return null;
  return (
    <div className="flex flex-col gap-2 text-sm text-muted">
      {images.items.length > 0 && (
        <ul className="flex flex-wrap gap-2" aria-label="Images">
          {images.items.map((item, i) => (
            <li key={item.key} className="relative size-20 overflow-hidden rounded-md border border-line bg-page">
              {item.id ? (
                <>
                  {/* eslint-disable-next-line @next/next/no-img-element -- see Images.tsx */}
                  <img src={imageSrc(item.id)} alt={`Image ${i + 1}`} className="size-full object-cover" />
                  <button type="button" aria-label={`Remove image ${i + 1}`} title="Remove" onClick={() => images.remove(item)}
                    className="absolute right-1 top-1 flex size-6 items-center justify-center rounded-full bg-brand-ink text-base leading-none text-white hover:bg-brand-magenta focus-visible:outline-2 focus-visible:outline-brand-pink">
                    ×
                  </button>
                </>
              ) : <span role="status" className="flex size-full items-center justify-center text-xs">Uploading…</span>}
            </li>
          ))}
        </ul>
      )}
      {images.enabled && (
        <div className="flex flex-wrap items-center gap-2">
          <input ref={input} type="file" accept={IMAGE_TYPES.join(',')} multiple hidden aria-label="Image files"
            onChange={(e) => { images.add([...(e.target.files ?? [])]); e.target.value = ''; }} />
          <button type="button" className="btn btn-sm" disabled={images.items.length >= MAX_IMAGES}
            onClick={() => input.current?.click()}>
            Add images
          </button>
          <span className="text-xs">or paste or drop them here</span>
        </div>
      )}
      {images.error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{images.error}</p>}
    </div>
  );
}
