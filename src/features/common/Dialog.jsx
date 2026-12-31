import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { joinClassNames } from './classNames.js';
import { usePageActive } from './pageActive';
import { ScrollArea } from './ScrollArea';

const FOCUSABLE = 'button, input, select, textarea, summary, a[href], [contenteditable="true"]';

const getFocusable = (root) => Array.from(root.querySelectorAll(FOCUSABLE))
  .filter((element) => !element.disabled && element.getClientRects().length > 0);

/**
 * The one dialog of the console: head, scrolling body, foot. `actions` are the
 * buttons of the foot, `status` the text beside them. `dismissible` dialogs
 * also close on Escape and on a click outside; leave it off where that would
 * lose what was typed. A dialog of a page is out of sight with its page.
 */
export function Dialog({
  title,
  description,
  size = '',
  nested = false,
  closing = false,
  dismissible = false,
  closeDisabled = false,
  onClose,
  status,
  actions,
  children
}) {
  const active = usePageActive();
  const titleId = useId();
  const panelRef = useRef(null);
  const visible = active && typeof document !== 'undefined';
  // Read while rendering: a field with autoFocus takes the focus before effects run.
  const [opener] = useState(() => (typeof document === 'undefined' ? null : document.activeElement));

  useEffect(() => {
    if (!visible) return undefined;
    if (!panelRef.current?.contains(document.activeElement)) panelRef.current?.focus({ preventScroll: true });
    return () => {
      if (opener?.isConnected) opener.focus?.({ preventScroll: true });
    };
  }, [visible, opener]);

  if (!visible) return null;

  const dismiss = () => {
    if (dismissible && !closeDisabled) onClose();
  };

  const onKeyDown = (event) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      if (!event.defaultPrevented) dismiss();
      return;
    }
    if (event.key !== 'Tab' || event.defaultPrevented) return;
    event.stopPropagation();
    const items = getFocusable(panelRef.current);
    const edge = event.shiftKey ? items[0] : items[items.length - 1];
    const outside = document.activeElement === panelRef.current && event.shiftKey;
    if (!items.length || (document.activeElement !== edge && !outside)) return;
    event.preventDefault();
    (event.shiftKey ? items[items.length - 1] : items[0]).focus();
  };

  const state = closing ? 'closing' : 'open';
  return createPortal(
    <div
      className={joinClassNames('modal-backdrop', nested ? 'is-nested' : '')}
      data-state={state}
      onMouseDown={(event) => {
        event.stopPropagation();
        if (event.target === event.currentTarget) dismiss();
      }}
      onKeyDown={onKeyDown}
    >
      <section
        ref={panelRef}
        className={joinClassNames('modal', size ? `modal-${size}` : '')}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
      >
        <header className="modal-header">
          <div>
            <h3 id={titleId}>{title}</h3>
            {description ? <p className="group-meta">{description}</p> : null}
          </div>
          <button className="ghost" type="button" onClick={onClose} disabled={closeDisabled}>Close</button>
        </header>
        <ScrollArea className="modal-body" contentClassName="modal-body-content" ariaLabel={typeof title === 'string' ? title : 'Dialog'}>
          {children}
        </ScrollArea>
        {actions ? (
          <footer className="modal-footer">
            <span className="status" role="status">{status}</span>
            <div className="modal-actions">{actions}</div>
          </footer>
        ) : null}
      </section>
    </div>,
    document.body
  );
}
