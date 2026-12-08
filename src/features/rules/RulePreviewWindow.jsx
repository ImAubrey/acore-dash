import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { withAccessKey } from '../../dashboardShared';
import { queryRulePreview, rulePreviewSummary } from './rulePreviewApi';
import './rulePreview.css';

export function RulePreviewWindow({ open, onClose, onSelectRule, apiBase }) {
  const [target, setTarget] = useState('');
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [showUnmatched, setShowUnmatched] = useState(false);
  const windowRef = useRef(null);
  const inputRef = useRef(null);
  const requestRef = useRef(null);

  useEffect(() => {
    requestRef.current?.abort();
    setResult(null);
    setError('');
    setBusy(false);
    setShowUnmatched(false);
    return () => requestRef.current?.abort();
  }, [apiBase, open]);

  useEffect(() => {
    if (!open) return undefined;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    inputRef.current?.focus();
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [open]);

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

  const visibleDatabases = (result?.databases || []).map(db => ({
    ...db,
    references: showUnmatched ? db.references : db.references.filter(ref => ref.matches && !ref.error),
    totalReferences: db.references.length
  })).filter(db => showUnmatched || db.error || db.references.length > 0);
  const referenceErrors = (result?.databases || []).reduce(
    (count, db) => count + db.references.filter(ref => ref.error).length, 0
  );

  if (!open) return null;

  return createPortal(
    <div
      className="modal-backdrop rule-preview-backdrop"
      onMouseDown={event => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section ref={windowRef} className="rule-preview-window"
        role="dialog" aria-modal="true" aria-label="IP / Domain lookup" aria-describedby="rule-preview-help"
        onKeyDown={event => {
          if (event.key === 'Escape') {
            event.stopPropagation();
            onClose();
          }
          if (event.key === 'Tab') {
            const controls = Array.from(windowRef.current.querySelectorAll('button:not(:disabled), input:not(:disabled), summary'))
              .filter(element => element.getClientRects().length > 0);
            const first = controls[0];
            const last = controls[controls.length - 1];
            if (event.shiftKey && document.activeElement === first) {
              event.preventDefault();
              last?.focus();
            } else if (!event.shiftKey && document.activeElement === last) {
              event.preventDefault();
              first?.focus();
            }
          }
        }}>
        <header className="rule-preview-titlebar">
          <div><strong>IP / Domain lookup</strong><span className="rule-preview-subtitle">Database lookup</span></div>
          <div className="rule-preview-controls">
            <button type="button" className="ghost small" aria-label="Close IP / Domain lookup" onClick={onClose}>×</button>
          </div>
        </header>
        <div className="rule-preview-body">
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
                <p>{rulePreviewSummary(result)}</p>
                <label className="rule-preview-filter">
                  <input type="checkbox" checked={showUnmatched} onChange={event => setShowUnmatched(event.target.checked)} />
                  Show unmatched rules
                </label>
                {referenceErrors > 0 && <p className="rule-preview-error">
                  {referenceErrors} rule reference(s) could not be checked. Show unmatched rules to see the errors.
                </p>}
              </div>
              {!visibleDatabases.length && result.databases.length > 0 && <p className="rule-preview-help">
                No matching rule references. Enable “Show unmatched rules” to inspect all conditions.
              </p>}
              {visibleDatabases.map(db => <article key={`${db.type}:${db.file}`} className="rule-preview-database">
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
                    <summary>Rule references ({db.references.length} of {db.totalReferences})</summary>
                    {db.references.map((ref, n) => <button type="button" className="rule-preview-reference" key={n}
                      title={`Locate routing rule ${ref.ruleIndex}`}
                      onClick={() => {
                        if (!onSelectRule(ref)) {
                          setError('This rule is no longer in the displayed configuration. Reload the rules and run the query again.');
                        }
                      }}>
                      <span className="rule-preview-reference-label"><strong>#{ref.ruleIndex} {ref.ruleTag || '(no ruleTag)'}</strong>
                        <code>{ref.field}: {ref.reverse ? '!' : ''}{ref.code}</code></span>
                      <span className={ref.error ? 'rule-preview-error' : ref.matches ? 'rule-preview-condition-match' : 'rule-preview-help'}>
                        {ref.error || (ref.matches ? 'Condition matches' : ref.reverse && ref.member ? 'Excluded' : 'No match')}
                      </span>
                    </button>)}
                  </details>
                </>}
              </article>)}
            </>}
          </div>
          <p className="rule-preview-footnote">Database conditions only. Other rule conditions and rule order determine routing. Unsaved edits are not included.</p>
        </div>
      </section>
    </div>, document.body
  );
}
