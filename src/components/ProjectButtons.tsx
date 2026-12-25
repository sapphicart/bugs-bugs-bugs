'use client';
import { useState, type SubmitEvent } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/client-api';
import { Field, FormError, Modal } from './Modal';

interface ProjectLike { id: number; name: string; description: string }

function ProjectForm({ initial, onDone, onCancel, submitLabel }: {
  initial?: ProjectLike; onDone: (p: ProjectLike) => void; onCancel: () => void; submitLabel: string;
}) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function submit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    setBusy(true);
    setError(null);
    try {
      const body = { name: fd.get('name'), description: fd.get('description') };
      const p = initial
        ? await api<ProjectLike>('PATCH', `/api/projects/${initial.id}`, body)
        : await api<ProjectLike>('POST', '/api/projects', body);
      onDone(p);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit} className="flex flex-col gap-3">
      <Field label="Name">
        <input name="name" required maxLength={100} defaultValue={initial?.name} className="field" autoFocus />
      </Field>
      <Field label="Description">
        <textarea name="description" maxLength={5000} rows={4} defaultValue={initial?.description} className="field" />
      </Field>
      <FormError message={error} />
      <div className="flex justify-end gap-2">
        <button type="button" className="btn" onClick={onCancel} disabled={busy}>Cancel</button>
        <button type="submit" className="btn btn-primary" disabled={busy}>{submitLabel}</button>
      </div>
    </form>
  );
}

export function NewProjectButton({ className, label = '+ Add' }: { className?: string; label?: string }) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  return (
    <>
      <button type="button" className={className ?? 'btn btn-primary btn-sm'} onClick={() => setOpen(true)} aria-label="New project">{label}</button>
      <Modal open={open} onClose={() => setOpen(false)} title="New project">
        <ProjectForm submitLabel="Create project" onCancel={() => setOpen(false)} onDone={(p) => {
          setOpen(false);
          router.push(`/projects/${p.id}`);
          router.refresh();
        }} />
      </Modal>
    </>
  );
}

export function EditProjectButton({ project }: { project: ProjectLike }) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  return (
    <>
      <button type="button" className="btn" onClick={() => setOpen(true)}>Edit</button>
      <Modal open={open} onClose={() => setOpen(false)} title="Edit project">
        <ProjectForm initial={project} submitLabel="Save" onCancel={() => setOpen(false)} onDone={() => {
          setOpen(false);
          router.refresh();
        }} />
      </Modal>
    </>
  );
}
