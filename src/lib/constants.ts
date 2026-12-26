// Allowed values. Keep in sync with the CHECK constraints in db/schema.sql.
// This file has no server-only code, so client components can import it.

export const STATUSES = ['open', 'in_progress', 'resolved', 'closed'] as const;
export const PRIORITIES = ['low', 'medium', 'high', 'critical'] as const;
export const TYPES = ['bug', 'design', 'feature', 'improvement', 'docs', 'task'] as const;

export type Status = (typeof STATUSES)[number];
export type Priority = (typeof PRIORITIES)[number];
export type BugType = (typeof TYPES)[number];

export const STATUS_LABEL: Record<Status, string> = {
  open: 'Open',
  in_progress: 'In progress',
  resolved: 'Resolved',
  closed: 'Closed',
};
export const PRIORITY_LABEL: Record<Priority, string> = {
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  critical: 'Critical',
};
export const TYPE_LABEL: Record<BugType, string> = {
  bug: 'Bug',
  design: 'Design',
  feature: 'Feature',
  improvement: 'Improvement',
  docs: 'Docs',
  task: 'Task',
};

// Images on descriptions and comments. Keep IMAGE_TYPES in sync with db/schema.sql.
export const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'] as const;
export type ImageType = (typeof IMAGE_TYPES)[number];
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
export const MAX_IMAGES = 10; // on one description or comment

// Header that every state-changing request must carry (CSRF protection).
export const CSRF_HEADER = 'x-requested-with';
export const CSRF_VALUE = 'bugtracker';

// Base path (e.g. /absproxy/3001 behind code-server). Set at build/dev time in next.config.ts.
export const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH || '';
