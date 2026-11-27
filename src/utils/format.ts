export function formatINR(amount: number | null | undefined): string {
  if (amount === null || amount === undefined || Number.isNaN(amount)) return '—';
  return `₹${Math.round(amount).toLocaleString('en-IN')}`;
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return 'Not supplied';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function getStatusTextClass(status: string): string {
  const s = status.toLowerCase();
  if (
    s.includes('approved') ||
    s.includes('covered') && !s.includes('not covered') && !s.includes('conditionally') ||
    s.includes('ready for review') ||
    s.includes('ready for reviewer')
  ) {
    return 'text-teal-700';
  }
  if (s.includes('awaiting') || s.includes('conditionally') || s.includes('additional') || s.includes('medium')) {
    return 'text-amber-700';
  }
  if (
    s.includes('rejected') ||
    s.includes('critical') ||
    s.includes('manual investigation') ||
    s.includes('manual review') ||
    s.includes('not covered') ||
    s.includes('high')
  ) {
    return 'text-red-700';
  }
  return 'text-slate-700';
}
