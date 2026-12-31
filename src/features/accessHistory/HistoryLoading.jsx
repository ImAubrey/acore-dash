import { useEffect, useState } from 'react';

// Bar widths per placeholder row, so the skeleton reads as varied data rather than a grid of blocks.
const DOMAIN_WIDTHS = ['72%', '48%', '86%', '60%', '78%', '42%', '66%', '54%'];

// An answer that comes sooner than this is shown without a skeleton before it.
const QUIET_LOAD_MS = 300;

// Skeleton rows with a shimmer, shown while access history is being fetched.
export function HistoryLoading({ label, rows = 8 }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setSlow(true), QUIET_LOAD_MS);
    return () => window.clearTimeout(timer);
  }, []);
  if (!slow) return null;
  return (
    <div className="history-loading" role="status" aria-label={label}>
      {Array.from({ length: rows }, (_, index) => (
        <div
          className="history-loading-row"
          key={index}
          style={{ '--row': index }}
          aria-hidden="true"
        >
          <span className="history-loading-bar is-time" />
          <span
            className="history-loading-bar is-domain"
            style={{ width: DOMAIN_WIDTHS[index % DOMAIN_WIDTHS.length] }}
          />
          <span className="history-loading-bar is-source" />
          <span className="history-loading-bar is-tag" />
          <span className="history-loading-bar is-tag" />
          <span className="history-loading-bar is-count" />
        </div>
      ))}
    </div>
  );
}
