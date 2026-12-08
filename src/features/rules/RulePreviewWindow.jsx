import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { withAccessKey } from '../../dashboardShared';
import { queryRulePreview, rulePreviewSummary } from './rulePreviewApi';
import './rulePreview.css';

export function RulePreviewWindow({ open, onClose, apiBase }) {
  const [target, setTarget] = useState('');
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const [position, setPosition] = useState(null);
  const windowRef = useRef(null);
  const inputRef = useRef(null);
  const dragRef = useRef(null);
  const requestRef = useRef(null);

  useEffect(() => {
    requestRef.current?.abort();
    setResult(null);
    setError('');
    setBusy(false);
    return () => requestRef.current?.abort();
  }, [apiBase, open]);

  useEffect(() => {
    if (open) setMinimized(false);
  }, [open]);

  useEffect(() => {
    if (open && !minimized) inputRef.current?.focus();
  }, [open, minimized]);

  useEffect(() => {
    if (!open) return undefined;
    const clamp = () => {
      const rect = windowRef.current?.getBoundingClientRect();
      if (!rect) return;
      setPosition(previous => previous ? {
        x: Math.max(8, Math.min(previous.x, window.innerWidth - rect.width - 8)),
        y: Math.max(8, Math.min(previous.y, window.innerHeight - rect.height - 8))
      } : null);
    };
    clamp();
    window.addEventListener('resize', clamp);
    return () => window.removeEventListener('resize', clamp);
  }, [open, minimized, result, error]);

  const runQuery = async event => {
    event.preventDefault();
    const value = target.trim();
    if (!value) {
      setError('Enter a domain or IP address.');
      inputRef.current?.focus();
      return;
    }
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    setBusy(true);
    setError('');
    setResult(null);
    try {
      const url = `${apiBase}/rules/preview?${new URLSearchParams({ target: value })}`;
      const data = await queryRulePreview(url, withAccessKey({ signal: controller.signal }, url));
      if (!controller.signal.aborted) setResult(data);
    } catch (err) {
      if (!controller.signal.aborted) setError(err.message || 'Rule preview failed.');
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  };

  const startDrag = event => {
    if (event.button !== 0 || event.target.closest('button')) return;
    const rect = windowRef.current.getBoundingClientRect();
    dragRef.current = { x: event.clientX - rect.left, y: event.clientY - rect.top };
    event.currentTarget.setPointerCapture(event.pointerId);
    event.preventDefault();
  };
  const moveDrag = event => {
    if (!dragRef.current) return;
    const rect = windowRef.current.getBoundingClientRect();
    setPosition({
      x: Math.max(8, Math.min(event.clientX - dragRef.current.x, window.innerWidth - rect.width - 8)),
      y: Math.max(8, Math.min(event.clientY - dragRef.current.y, window.innerHeight - rect.height - 8))
    });
  };

  if (!open) return null;

  return createPortal(
    <section ref={windowRef} className={`rule-preview-window${minimized ? ' is-minimized' : ''}`}
      role="dialog" aria-label="IP / Domain lookup" aria-describedby={minimized ? undefined : 'rule-preview-help'}
      style={position ? { left: position.x, top: position.y, right: 'auto', bottom: 'auto' } : undefined}
      onKeyDown={event => {
        if (event.key === 'Escape') { event.stopPropagation(); onClose(); }
      }}>
      <header className="rule-preview-titlebar" onPointerDown={startDrag} onPointerMove={moveDrag}
        onPointerUp={() => { dragRef.current = null; }} onPointerCancel={() => { dragRef.current = null; }}
        onLostPointerCapture={() => { dragRef.current = null; }}>
        <div><strong>IP / Domain lookup</strong><span className="rule-preview-subtitle">Database lookup</span></div>
        <div className="rule-preview-controls">
          <button type="button" className="ghost small" aria-label={minimized ? 'Restore IP / Domain lookup' : 'Minimize IP / Domain lookup'}
            onClick={() => setMinimized(value => !value)}>{minimized ? '▢' : '−'}</button>
          <button type="button" className="ghost small" aria-label="Close IP / Domain lookup" onClick={onClose}>×</button>
        </div>
      </header>
      {!minimized && <div className="rule-preview-body">
        <p id="rule-preview-help" className="rule-preview-help">Look up a domain or IP across the databases referenced by active routing rules.</p>
        <form onSubmit={runQuery} className="rule-preview-form">
          <label htmlFor="rule-preview-target">Domain / IP address</label>
          <div className="rule-preview-input-row">
            <input id="rule-preview-target" ref={inputRef} value={target} maxLength={1024}
              onChange={event => setTarget(event.target.value)} placeholder="example.com / 1.1.1.1 / 2001:db8::1"
              autoComplete="off" autoCapitalize="none" spellCheck={false} />
            <button type="submit" className="primary small" disabled={busy || !target.trim()}>{busy ? 'Querying…' : 'Query'}</button>
          </div>
        </form>
        {error && <p className="rule-preview-error" role="alert">{error}</p>}
        <div className="rule-preview-results" aria-live="polite" aria-busy={busy}>
          {busy && <p className="rule-preview-help">Checking referenced databases…</p>}
          {result && <>
            <div className="rule-preview-summary"><strong className="mono">{result.target}</strong>
              <p>{rulePreviewSummary(result)}</p></div>
            {result.databases.map(db => <article key={`${db.type}:${db.file}`} className="rule-preview-database">
              <div className="rule-preview-database-head"><strong className="mono">{db.file}</strong>
                <span className={`rule-preview-badge${db.error ? ' has-error' : db.categories.length ? ' is-match' : ''}`}>
                  {db.error ? 'Unavailable' : db.categories.length ? 'Matched' : 'No match'}
                </span></div>
              <p className="rule-preview-help">{db.type === 'geoip' ? 'GeoIP' : 'GeoSite'}
                {db.version && <span title={db.version}> · {db.version.slice(0, 12)}</span>}</p>
              {db.error ? <p className="rule-preview-error">{db.error}</p> : <>
                <div className="rule-preview-categories">{db.categories.length ? db.categories.map(category =>
                  <span className="candidate-tag mono" key={category}>{category}</span>
                ) : <span className="rule-preview-help">No database categories matched.</span>}</div>
                <details className="rule-preview-references" open>
                  <summary>Rule references ({db.references.length})</summary>
                  {db.references.map((ref, n) => <div className="rule-preview-reference" key={n}>
                    <div><strong>#{ref.ruleIndex} {ref.ruleTag || '(no ruleTag)'}</strong>
                      <code>{ref.field}: {ref.reverse ? '!' : ''}{ref.code}</code></div>
                    <span className={ref.error ? 'rule-preview-error' : ref.matches ? 'rule-preview-condition-match' : 'rule-preview-help'}>
                      {ref.error || (ref.matches ? 'Condition matches' : ref.reverse && ref.member ? 'Excluded' : 'No match')}
                    </span>
                  </div>)}
                </details>
              </>}
            </article>)}
          </>}
        </div>
        <p className="rule-preview-footnote">Database conditions only. Other rule conditions and rule order determine routing. Unsaved edits are not included.</p>
      </div>}
    </section>, document.body
  );
}
