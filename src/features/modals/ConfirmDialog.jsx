import { Dialog } from '../common/Dialog';

/** Asks before something is removed or interrupted. */
export function ConfirmDialog({ title, message, confirmLabel, state }) {
  if (!state.visible) return null;
  return (
    <Dialog
      size="small"
      title={title}
      closing={state.closing}
      dismissible
      onClose={state.close}
      actions={(
        <>
          <button className="ghost" type="button" onClick={state.close}>Cancel</button>
          <button className="danger" type="button" onClick={state.confirm} disabled={state.busy}>{confirmLabel}</button>
        </>
      )}
    >
      <p>{message}</p>
    </Dialog>
  );
}
