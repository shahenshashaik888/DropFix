export function formatCurrency(num) {
  return `₹${Number(num || 0).toLocaleString('en-IN')}`;
}

export function formatDuration(secs) {
  const s = Number(secs || 0);
  if (s <= 0) return '—';
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${s % 60}s`;
  const h = Math.floor(m / 60);
  return `${h}h ${m % 60}m`;
}

export function formatDateTime(iso) {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export function formatTime(iso) {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

export function langLabel(code) {
  const map = { en: 'English', hi: 'Hindi', hinglish: 'Hinglish', ta: 'Tamil' };
  return map[code] || code || 'English';
}
