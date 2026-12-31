/**
 * A saved metrics panel as the server switch shows it: the host by itself, so
 * it can be read at a glance, and the rest of what is saved on a second line.
 */
export const describeMetricsPanel = (entry) => {
  const base = String(entry?.base || '').trim();
  if (!base) return { label: '', detail: '' };
  let label = base;
  let scheme = '';
  try {
    const url = new URL(base);
    label = `${url.host}${url.pathname.replace(/\/+$/, '')}`;
    scheme = url.protocol.replace(/:$/, '');
  } catch {
    // Not an absolute address: shown as it was entered.
  }
  return {
    label,
    detail: [scheme, `${entry?.connRefreshInterval || 1}s`, entry?.key ? 'key on' : 'no key'].filter(Boolean).join(' · ')
  };
};
