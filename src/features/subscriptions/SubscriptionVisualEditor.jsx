import { useCallback, useEffect, useMemo, useState } from 'react';
import { getEditorModePreference, setEditorModePreference } from '../../dashboardShared';
import { EditorToolbar, Json5Editor } from '../common/editorParts';
import { EmptyState } from '../common/panelPrimitives';
import { Select } from '../common/Select';
import {
  DATABASE_SOURCE_TYPES,
  DATABASE_TYPES,
  SUBSCRIPTION_FORMATS,
  formatSubscriptionValue,
  parseSubscriptionValue,
  updateSubscriptionField
} from './subscriptionVisualHelpers';

function TextField({ label, field, entry, commit, disabled, secret = false, placeholder = '' }) {
  const [visible, setVisible] = useState(false);
  const value = entry?.[field] == null ? '' : String(entry[field]);
  return (
    <div className="form-field">
      <div className="form-field-label"><label htmlFor={`subscription-${field}`}>{label}</label></div>
      <div className="form-inline">
        <input
          id={`subscription-${field}`}
          type={secret && !visible ? 'password' : 'text'}
          value={value}
          placeholder={placeholder}
          disabled={disabled}
          autoComplete={secret ? 'new-password' : undefined}
          spellCheck={secret ? false : undefined}
          onChange={(event) => commit(updateSubscriptionField(entry, field, event.target.value))}
        />
        {secret ? <button className="ghost" type="button" onClick={() => setVisible(!visible)} disabled={disabled}>{visible ? 'Hide' : 'Reveal'}</button> : null}
      </div>
    </div>
  );
}

function SelectField({ label, field, entry, options, commit, disabled }) {
  const current = entry?.[field] == null ? '' : String(entry[field]);
  const values = options.includes(current) || !current ? options : [...options, current];
  return (
    <div className="form-field">
      <div className="form-field-label"><label htmlFor={`subscription-${field}`}>{label}</label></div>
      <Select
        id={`subscription-${field}`}
        value={current}
        disabled={disabled}
        onChange={(next) => commit(updateSubscriptionField(entry, field, next))}
        options={[{ value: '', label: 'Not set' }, ...values.map((option) => ({ value: option, label: option }))]}
      />
    </div>
  );
}

export function SubscriptionVisualEditor({ target, value, onChange, disabled = false }) {
  const [mode, setMode] = useState(() => getEditorModePreference('subscription', 'advanced'));
  const parsed = useMemo(() => parseSubscriptionValue(value), [value]);
  const entry = parsed.entry;
  const isDatabase = target === 'subscriptionDatabase';
  const observatory = entry?.observatory;
  const observatoryObject = observatory && typeof observatory === 'object' ? observatory : null;
  const observatoryEnabled = observatory === true || Boolean(observatoryObject && observatoryObject.enabled !== false);
  useEffect(() => {
    if (parsed.error) {
      setEditorModePreference('subscription', 'advanced');
      setMode('advanced');
    }
  }, [parsed.error]);
  const commit = useCallback((next) => {
    if (!disabled && typeof onChange === 'function') onChange(formatSubscriptionValue(next));
  }, [disabled, onChange]);

  const visual = !entry ? (
    <EmptyState message="Fix the JSON error in Advanced mode first." />
  ) : isDatabase ? (
    <div className="form-stack">
      <fieldset className="form-group"><legend>Database source</legend><div className="form-grid">
        <SelectField label="Database type" field="type" entry={entry} options={DATABASE_TYPES} commit={commit} disabled={disabled} />
        <TextField label="Source URL or local path" field="url" entry={entry} commit={commit} disabled={disabled} secret placeholder="https://example.com/geosite.dat" />
        <TextField label="Output file" field="file" entry={entry} commit={commit} disabled={disabled} placeholder="Optional resource file name" />
        {String(entry.type || '').toLowerCase() === 'ja4' ? <SelectField label="JA4 source type" field="sourceType" entry={{ ...entry, sourceType: entry.sourceType ?? entry.format }} options={DATABASE_SOURCE_TYPES} commit={commit} disabled={disabled} /> : null}
      </div></fieldset>
      <Schedule entry={entry} commit={commit} disabled={disabled} />
    </div>
  ) : (
    <div className="form-stack">
      <fieldset className="form-group"><legend>Subscription source</legend><div className="form-grid">
        <TextField label="Name" field="name" entry={entry} commit={commit} disabled={disabled} placeholder="Optional display name" />
        <TextField label="Source URL or local path" field="url" entry={entry} commit={commit} disabled={disabled} secret placeholder="https://example.com/sub" />
        <SelectField label="Content format" field="format" entry={entry} options={SUBSCRIPTION_FORMATS} commit={commit} disabled={disabled} />
        <TextField label="Tag prefix" field="tagPrefix" entry={entry} commit={commit} disabled={disabled} placeholder="e.g. provider-" />
        <SelectField label="Insert position" field="insert" entry={entry} options={['head', 'tail']} commit={commit} disabled={disabled} />
      </div></fieldset>
      <fieldset className="form-group"><legend>Observatory</legend><div className="form-grid">
        <label className="form-check"><input type="checkbox" checked={observatoryEnabled} disabled={disabled} onChange={(event) => commit(updateSubscriptionField(entry, 'observatory', observatoryObject ? { ...observatoryObject, enabled: event.target.checked } : event.target.checked, { trim: false }))} /><span>Include refreshed nodes in observatory</span></label>
        {observatoryObject ? <TextField label="Probe URL" field="testUrl" entry={{ ...observatoryObject, testUrl: observatoryObject.testUrl ?? observatoryObject.testURL ?? observatoryObject.probeURL }} commit={(next) => commit({ ...entry, observatory: next })} disabled={disabled} secret placeholder="Optional test URL" /> : null}
      </div></fieldset>
      <Schedule entry={entry} commit={commit} disabled={disabled} />
    </div>
  );
  return (
    <div className="form-stack">
      <EditorToolbar
        kind="subscription"
        mode={mode}
        description="Fields without a control here are kept. Advanced JSON5 edits them."
        formDisabled={Boolean(parsed.error)}
        onChange={setMode}
      />
      {mode === 'visual' ? visual : (
        <Json5Editor
          value={typeof value === 'string' ? value : parsed.text}
          disabled={disabled}
          label="Advanced subscription JSON5"
          error={parsed.error}
          onChange={(next) => {
            if (!disabled) onChange?.(next);
          }}
        />
      )}
    </div>
  );
}

function Schedule({ entry, commit, disabled }) {
  const cron = String(entry?.cron || entry?.crontab || '');
  return <fieldset className="form-group"><legend>Refresh schedule</legend><div className="form-grid">
    <TextField label="Interval" field="interval" entry={entry} commit={(next) => { if (!next.interval) { commit(next); return; } const { cron: _cron, crontab: _crontab, ...rest } = next; commit(rest); }} disabled={disabled} placeholder="e.g. 1h" />
    <TextField label="Cron" field="cron" entry={{ ...entry, cron }} commit={(next) => { const { crontab: _crontab, ...withoutAlias } = next; if (!withoutAlias.cron) { commit(withoutAlias); return; } const { interval: _interval, ...rest } = withoutAlias; commit(rest); }} disabled={disabled} placeholder="e.g. 0 3 * * *" />
    <label className="form-check"><input type="checkbox" checked={entry?.enabled !== false} disabled={disabled} onChange={(event) => commit(updateSubscriptionField(entry, 'enabled', event.target.checked ? undefined : false, { trim: false }))} /><span>Enabled</span></label>
  </div><p className="form-note">Use either interval or cron.</p></fieldset>;
}
