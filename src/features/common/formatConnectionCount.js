export function formatConnectionCount(value) {
  const count = Number(value);
  if (!Number.isFinite(count) || count < 0) return '0';
  return count >= 1000 ? `${(count / 1000).toFixed(1)}k` : String(Math.trunc(count));
}
