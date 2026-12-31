/** State of the live stream. A click pauses or resumes it. */
export function StreamPill({ status, onToggle }) {
  return (
    <button
      type="button"
      className={`pill live-pill-fixed ${status}`}
      onClick={onToggle}
      title={status === 'paused' ? 'Resume live updates' : 'Pause live updates'}
    >
      {status}
    </button>
  );
}
