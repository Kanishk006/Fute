// Display helpers shared by every page, so dates, versions and labels are
// formatted the same way everywhere.

export const formatDateTime = (iso) =>
  iso ? new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '';

export const formatDate = (iso) => (iso ? new Date(iso).toLocaleDateString(undefined, { dateStyle: 'medium' }) : '');

// "just now", "5 min ago", "3 h ago", "2 days ago", then the date.
export function formatRelative(iso) {
  if (!iso) return '';
  const seconds = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (seconds < 45) return 'just now';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  if (days < 7) return `${days} day${days === 1 ? '' : 's'} ago`;
  return formatDate(iso);
}

export const formatVersion = (v) => (v === null || v === undefined ? '—' : `v${v}`);

export function formatFileSize(bytes) {
  if (bytes === null || bytes === undefined) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const formatNumber = (n) => (typeof n === 'number' ? n.toLocaleString() : '');

export function initials(name = '') {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? parts.at(-1)[0] : '')).toUpperCase() || '?';
}

export const ROLE_LABELS = { designer: 'Designer', reviewer: 'Reviewer', marketing: 'Marketing', admin: 'Admin' };
export const roleLabel = (role) => ROLE_LABELS[role] ?? role;

export const DEPARTMENTS = ['Design', 'Marketing', 'Sales', 'Construction', 'Finance', 'Operations'];
export const departmentLabel = (department) => department ?? 'Unassigned';

export const pluralise = (count, word, plural = `${word}s`) => `${count} ${count === 1 ? word : plural}`;
