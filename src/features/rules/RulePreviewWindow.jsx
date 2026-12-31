import { useEffect, useRef, useState } from 'react';
import { withAccessKey } from '../../dashboardShared';
import { Dialog } from '../common/Dialog';
import { queryRulePreview, rulePreviewSummary } from './rulePreviewApi';

/** Asks the server which routing rules a domain or an address would match. */
export function RulePreviewWindow({ onClose, onSelectRule, apiBase }) {
  const [target, setTarget] = useState('');
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [showUnmatched, setShowUnmatched] = useState(false);
  const inputRef = useRef(null);
  const requestRef = useRef(null);

  useEffect(() => () => requestRef.current?.abort(), []);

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

  return (
    <Dialog title="IP / Domain lookup" dismissible onClose={onClose}>
      <form onSubmit={runQuery} className="form-inline">
        <input autoFocus aria-label="Domain or IP address" ref={inputRef} value={target} maxLength={1024}
          onChange={event => setTarget(event.target.value)} placeholder="example.com / 1.1.1.1 / 2001:db8::1"
          autoComplete="off" autoCapitalize="none" spellCheck={false} />
        <button type="submit" className="primary" disabled={busy || !target.trim()}>{busy ? 'Querying…' : 'Query'}</button>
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
            No matching rules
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
    </Dialog>
  );
}
