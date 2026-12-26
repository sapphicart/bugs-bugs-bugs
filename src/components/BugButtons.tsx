'use client';
import { useState, type SubmitEvent } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/client-api';
import { PRIORITIES, PRIORITY_LABEL, TYPES, TYPE_LABEL } from '@/lib/constants';
import { AssigneeOptions, type UserOption } from './AssigneeOptions';
import { ImageField, useImages } from './ImageField';
import { Field, FormError, Modal } from './Modal';

interface ProjectOption { id: number; name: string }

export function NewBugButton({ projectId, projects, users, meId, allowImages }: {
  projectId?: number; projects?: ProjectOption[]; users: UserOption[]; meId: number; allowImages: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const images = useImages(allowImages);
  const router = useRouter();
  const noProjects = !projectId && (!projects || projects.length === 0);

  async function submit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const pid = projectId ?? Number(fd.get('project'));
    setBusy(true);
    setError(null);
    try {
      const bug = await api<{ id: number }>('POST', `/api/projects/${pid}/bugs`, {
        title: fd.get('title'),
        description: fd.get('description'),
        type: fd.get('type'),
        priority: fd.get('priority'),
        assignee_id: fd.get('assignee') ? Number(fd.get('assignee')) : null,
        image_ids: images.ids,
      });
      images.reset();
      setOpen(false);
      router.push(`/bugs/${bug.id}`);
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button type="button" className="btn btn-primary" disabled={noProjects}
        title={noProjects ? 'Create a project first' : undefined}
        onClick={() => { setError(null); setOpen(true); }}>
        + Create issue
      </button>
      <Modal open={open} onClose={() => { images.cancel(); setOpen(false); }} title="Create issue">
        <form onSubmit={submit} {...images.formProps} className="flex flex-col gap-3">
          {!projectId && (
            <Field label="Project">
              <select name="project" required className="field">
                {projects?.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </Field>
          )}
          <Field label="Title">
            <input name="title" required maxLength={200} className="field" autoFocus />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Type">
              <select name="type" defaultValue="bug" className="field">
                {TYPES.map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}
              </select>
            </Field>
            <Field label="Priority">
              <select name="priority" defaultValue="medium" className="field">
                {PRIORITIES.map((p) => <option key={p} value={p}>{PRIORITY_LABEL[p]}</option>)}
              </select>
            </Field>
          </div>
          <Field label="Description">
            <textarea name="description" maxLength={20000} rows={5} className="field"
              placeholder="Steps to reproduce, expected result, actual result" />
          </Field>
          <ImageField images={images} />
          <Field label="Assignee">
            <select name="assignee" defaultValue="" className="field">
              <AssigneeOptions users={users} meId={meId} />
            </select>
          </Field>
          <FormError message={error} />
          <div className="flex justify-end gap-2">
            <button type="button" className="btn" onClick={() => setOpen(false)} disabled={busy}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={busy || images.uploading}>Create</button>
          </div>
        </form>
      </Modal>
    </>
  );
}

export function EditBugButton({ bug, allowImages }: {
  bug: { id: number; title: string; description: string; images: number[] }; allowImages: boolean;
}) {
  const images = useImages(allowImages, bug.images);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  async function submit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    setBusy(true);
    setError(null);
    try {
      await api('PATCH', `/api/bugs/${bug.id}`, {
        title: fd.get('title'),
        description: fd.get('description'),
        add_image_ids: images.addedIds,
        remove_image_ids: images.removedIds,
      });
      images.reset();
      setOpen(false);
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <button type="button" className="btn" onClick={() => { setError(null); images.reset(bug.images); setOpen(true); }}>Edit</button>
      <Modal open={open} onClose={() => { images.cancel(); setOpen(false); }} title={`Edit #${bug.id}`}>
        <form onSubmit={submit} {...images.formProps} className="flex flex-col gap-3">
          <Field label="Title">
            <input name="title" required maxLength={200} defaultValue={bug.title} className="field" autoFocus />
          </Field>
          <Field label="Description">
            <textarea name="description" maxLength={20000} rows={8} defaultValue={bug.description} className="field" />
          </Field>
          <ImageField images={images} />
          <FormError message={error} />
          <div className="flex justify-end gap-2">
            <button type="button" className="btn" onClick={() => setOpen(false)} disabled={busy}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={busy || images.uploading}>Save</button>
          </div>
        </form>
      </Modal>
    </>
  );
}
