import { memo, useEffect, useMemo, useState } from 'react';
import { CONFIG_JSON5_HINT, parseConfigJson } from '../common/configJson.js';
import { Dialog } from '../common/Dialog';
import { Json5Editor } from '../common/editorParts';
import { Select } from '../common/Select';
import { isPlainObject } from '../../dashboardShared';
import { CONFIG_TARGETS, getTargetItemLabel, getTargetItems } from '../config/configTargets';
import { SniffingFields } from '../inbounds/SniffingFields';
import { OutboundVisualEditor } from '../nodes/OutboundVisualEditor';
import { tcpDialError } from '../nodes/outboundVisualHelpers';
import { RuleVisualEditor } from '../rules/RuleVisualEditor.jsx';
import { SubscriptionVisualEditor } from '../subscriptions/SubscriptionVisualEditor.jsx';

const VISUAL_RULE_TARGETS = ['rule', 'firewallRule', 'balancer'];

const readEntry = (text) => {
  try {
    const value = parseConfigJson(text);
    if (!isPlainObject(value)) return { value: null, error: 'Configuration must be a JSON object.' };
    return { value, error: '' };
  } catch (error) {
    return { value: null, error: `Invalid JSON5: ${error.message}` };
  }
};

const toOptions = (items, kind) => (items || [])
  .map((item) => String(item?.tag || '').trim())
  .filter(Boolean)
  .map((tag) => ({ value: tag, label: tag, kind }));

function EntryFields({ target, itemKey, entry, editor, sections, runtimeOutbounds, uiLanguage, onValidationChange }) {
  const { text, saving, changeText } = editor;
  if (VISUAL_RULE_TARGETS.includes(target) && entry.value) {
    return (
      <RuleVisualEditor
        key={itemKey}
        uiLanguage={uiLanguage}
        target={target}
        value={entry.value}
        sourceText={text}
        disabled={saving}
        onChange={changeText}
        onValidationChange={onValidationChange}
        selectorOptions={target === 'balancer' ? [
          ...toOptions(getTargetItems(sections, 'outbound'), 'outbound'),
          ...toOptions(runtimeOutbounds, 'runtime outbound'),
          ...toOptions(getTargetItems(sections, 'balancer'), 'balancer')
        ] : []}
      />
    );
  }
  if (target === 'outbound') {
    return <OutboundVisualEditor uiLanguage={uiLanguage} value={text} disabled={saving} onChange={changeText} />;
  }
  if (target === 'subscription' || target === 'subscriptionDatabase') {
    return <SubscriptionVisualEditor target={target} value={text} disabled={saving} onChange={changeText} />;
  }
  return (
    <Json5Editor
      value={text}
      minHeight="300px"
      onChange={changeText}
      label="Edit JSON5"
      error={VISUAL_RULE_TARGETS.includes(target) ? `${entry.error} Fix it here to return to the visual editor.` : ''}
    />
  );
}

/** Adds or edits one entry of the config, whatever its kind. */
export const ItemEditorDialog = memo(function ItemEditorDialog({ editor, sections, runtimeOutbounds, uiLanguage }) {
  const { visible, closing, data, text, status, saving, insertAfter, setInsertAfter, changeText, formatText, save, close } = editor;
  const zh = uiLanguage === 'zh';
  const target = data?.target;
  const itemKey = data ? `${target}:${data.mode}:${data.index}` : '';
  const [fieldError, setFieldError] = useState('');
  useEffect(() => setFieldError(''), [itemKey]);
  const entry = useMemo(() => readEntry(text), [text]);
  if (!visible || !target) return null;

  const { title } = CONFIG_TARGETS[target];
  const editing = data.mode === 'edit';
  const dialError = target === 'outbound' ? tcpDialError(entry.value, zh) : '';
  let description = editing
    ? `Update this ${title} and choose where to place it. JSON5 remains available under Advanced.`
    : 'Complete the visual form, then choose where to insert it. JSON5 remains available under Advanced.';
  if (target === 'dynamicRule') {
    description = 'What triggers it, the rule it switches on and for how long. "current-source-ip" and the like in the rule stand for the values of the triggering connection.';
  }
  if (target === 'inbound') {
    description = zh ? '嗅探设置与下方 JSON5 同步。' : 'Sniffing settings stay in sync with the JSON5 below.';
  }

  return (
    <Dialog
      size="large"
      title={editing ? `Edit ${title} #${data.index + 1}` : `Insert new ${title}`}
      description={description}
      closing={closing}
      closeDisabled={saving}
      onClose={close}
      status={dialError || status}
      actions={(
        <>
          <button className="ghost" type="button" onClick={formatText} disabled={saving}>Format</button>
          <button className="ghost" type="button" onClick={close} disabled={saving}>Cancel</button>
          <button className="primary" type="button" onClick={save} disabled={saving || Boolean(fieldError || dialError)}>
            {saving ? 'Saving...' : 'Save'}
          </button>
        </>
      )}
    >
      <label className="form-field">
        <span className="form-field-label">Position</span>
        <Select
          value={insertAfter}
          onChange={setInsertAfter}
          options={[
            { value: -1, label: 'Top' },
            ...getTargetItems(sections, target).map((item, index) => ({
              value: index,
              label: `After ${getTargetItemLabel(target, item, index)}`
            }))
          ]}
        />
      </label>
      <p className="form-note">{CONFIG_JSON5_HINT}</p>
      {target === 'inbound' && entry.value ? (
        <SniffingFields inbound={entry.value} onChange={changeText} disabled={saving} uiLanguage={uiLanguage} />
      ) : null}
      <EntryFields
        target={target}
        itemKey={itemKey}
        entry={entry}
        editor={editor}
        sections={sections}
        runtimeOutbounds={runtimeOutbounds}
        uiLanguage={uiLanguage}
        onValidationChange={setFieldError}
      />
    </Dialog>
  );
});
