export function formatSize(bytes) {
  if (bytes === null || bytes === undefined || Number.isNaN(Number(bytes))) {
    return '—';
  }
  const value = Number(bytes);
  if (value <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];
  const index = Math.min(Math.floor(Math.log(value) / Math.log(1024)), units.length - 1);
  const scaled = value / 1024 ** index;
  return `${scaled >= 100 || index === 0 ? Math.round(scaled) : scaled.toFixed(1)} ${units[index]}`;
}

export function formatSpeed(bytesPerSecond) {
  if (!bytesPerSecond || !Number.isFinite(bytesPerSecond)) return '—';
  return `${formatSize(bytesPerSecond)}/s`;
}

export function formatEta(seconds) {
  if (!seconds || !Number.isFinite(seconds) || seconds <= 0) return '—';
  if (seconds < 60) return `${Math.ceil(seconds)}s`;
  const total = Math.round(seconds);
  return `${Math.floor(total / 60)}m ${total % 60}s`;
}

export function maskPhone(phone) {
  if (!phone) return '';
  if (phone.includes('*')) return phone;
  const cleaned = phone.replace(/[^\d+]/g, '');
  const last4 = cleaned.slice(-4);
  const prefix = cleaned.startsWith('+') ? '+' : '';
  return `${prefix}**${last4}`;
}
