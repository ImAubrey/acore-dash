import { CONFIG_JSON5_EXTENSIONS } from '../common/configJsonEditor.js';
import { useProtocolDefinitions } from './ProtocolDefinitionsContext';
import { protocolOptions } from './protocolDefinitions';
import { useEffect, useId, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import CodeMirror from '@uiw/react-codemirror';
import { githubLight } from '@uiw/codemirror-theme-github';
import {
  FIREWALL_ACTIONS,
  attrsToVisualText,
  asRuleRecord,
  formatRuleEditorJson,
  getDestinationTag,
  getDestinationVlessRoute,
  isRecord,
  moveRuleListItem,
  normalizeBalancerSelectors,
  normalizeRuleListValue,
  normalizeFirewallAction,
  parseRuleEditorJson,
  patchRuleDestination,
  patchRuleNested,
  patchRuleText,
  patchRuleValue,
  getRuleTCPConcurrentChoice,
  patchRuleTCPConcurrent,
  TCP_CONCURRENT_INHERIT,
  setBalancerFallbackTag,
  setBalancerSelectorSelected,
  validateRuleEditorValue,
  valueToText,
  visualTextToAttrs
} from './ruleVisualEditor';
import { normalizeBandwidthDirection, normalizeBandwidthEffect, normalizeTriggerKey, normalizeTriggerMetric } from './dynamicRules';
import { ScrollArea } from '../common/ScrollArea';
import { TrashIcon } from '../connections/actionIcons';
import { getEditorModePreference, setEditorModePreference } from '../../dashboardShared';

const JSON_EDITOR_EXTENSIONS = CONFIG_JSON5_EXTENSIONS;
const NETWORK_OPTIONS = [
  { value: 'tcp', label: 'TCP' },
  { value: 'udp', label: 'UDP' },
  { value: 'icmp', label: 'ICMP' },
  { value: 'tcp,udp', label: 'TCP + UDP' },
  { value: 'tcp,icmp', label: 'TCP + ICMP' },
  { value: 'udp,icmp', label: 'UDP + ICMP' },
  { value: 'tcp,udp,icmp', label: 'TCP + UDP + ICMP' }
];
const PROTOCOL_OPTIONS = [
  'http', 'http1', 'http2', 'tls', 'quic', 'dns', 'dot', 'ssh',
  'socks4', 'socks5', 'rdp', 'mqtt', 'postgres', 'bittorrent', 'stun',
  'turn', 'wireguard', 'zerotier', 'ntp', 'ikev2', 'dtls', 'trojan',
  'utp', 'mtproto', 'fakedns', 'alpn', 'alpn:h2', 'flow:trojan-tls-in-tls',
  'flow:shadowsocks'
].map((value) => ({ value, label: value })).concat([
  { value: 'ech:present', label: 'ech:present (ECH extension; may be GREASE)' },
  { value: '!ech:present', label: '!ech:present (No observed valid ECH extension)' },
  { value: 'ech', label: 'ech (Legacy alias for ech:present; unconfirmed)' },
  { value: 'unknown', label: 'unknown (Empty protocol at evaluation)' },
  { value: '!unknown', label: '!unknown (Non-empty protocol)' }
]);
const MATCH_FIELD_DEFINITIONS = [
  { key: 'source', label: 'Source (alias)', kind: 'array' },
  { key: 'sourceIP', label: 'Source IP', kind: 'array' },
  { key: 'ip', label: 'Destination IP', kind: 'array' },
  { key: 'domain', label: 'Domain', kind: 'array' },
  { key: 'network', label: 'Network', kind: 'select', options: NETWORK_OPTIONS },
  { key: 'ttl', label: 'TTL / Hop Limit', kind: 'text', placeholder: '64 or 1-64' },
  { key: 'port', label: 'Port', kind: 'text', placeholder: '53,443,1000-2000' },
  { key: 'sourcePort', label: 'Source port', kind: 'text', placeholder: '53,443,1000-2000' },
  { key: 'localIP', label: 'Local IP', kind: 'array' },
  { key: 'localPort', label: 'Local port', kind: 'text', placeholder: '53,443,1000-2000' },
  { key: 'vlessRoute', label: 'VLESS route match', kind: 'text', placeholder: '1-128' },
  { key: 'protocol', label: 'Protocol', kind: 'choices', options: PROTOCOL_OPTIONS },
  { key: 'inboundTag', label: 'Inbound tag', kind: 'array' },
  { key: 'user', label: 'User', kind: 'array' },
  { key: 'process', label: 'Process', kind: 'array' },
  { key: 'requireRuleTag', label: 'Required rule tag', kind: 'array' },
  { key: 'attrs', label: 'HTTP attributes', kind: 'attrs' }
];
const TRIGGER_KEY_OPTIONS = [
  { value: 'ruleWide', label: 'Whole rule (legacy)' },
  { value: 'srcIp', label: 'Source IP' },
  { value: 'srcPort', label: 'Source port' },
  { value: 'srcIpSrcPort', label: 'Source IP + source port' },
  { value: 'dstIp', label: 'Destination IP' },
  { value: 'srcIpDstIp', label: 'Source IP + destination IP' },
  { value: 'srcPortDstIp', label: 'Source port + destination IP' },
  { value: 'srcIpSrcPortDstIp', label: 'Source IP + source port + destination IP' },
  { value: 'dstPort', label: 'Destination port' },
  { value: 'srcIpDstPort', label: 'Source IP + destination port' },
  { value: 'srcPortDstPort', label: 'Source port + destination port' },
  { value: 'srcIpSrcPortDstPort', label: 'Source IP + source port + destination port' },
  { value: 'dstIpDstPort', label: 'Destination IP + destination port' },
  { value: 'srcIpDstIpDstPort', label: 'Source IP + destination IP + destination port' },
  { value: 'srcPortDstIpDstPort', label: 'Source port + destination IP + destination port' },
  { value: 'srcIpSrcPortDstIpDstPort', label: 'Full four-tuple' }
];
const FLOW_TRIGGER_KEY_OPTION = { value: 'flow', label: 'Per flow' };

function TextField({ label, value, onChange, disabled, placeholder = '' }) {
  return (
    <label className="rule-visual-field">
      <span>{label}</span>
      <input value={value} placeholder={placeholder} disabled={disabled} onChange={(event) => onChange(event.target.value)} />
    </label>
  );
}

function NumberField({ label, value, onChange, disabled, min = 0 }) {
  return (
    <label className="rule-visual-field">
      <span>{label}</span>
      <input type="number" min={min} value={value ?? ''} disabled={disabled} onChange={(event) => onChange(event.target.value === '' ? undefined : Number(event.target.value))} />
    </label>
  );
}

function ArrayListField({ label, value, onChange, disabled }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState([]);
  const titleId = useId();
  const items = normalizeRuleListValue(value);

  const openEditor = () => {
    setDraft(items.length ? items : ['']);
    setOpen(true);
  };
  const closeEditor = () => setOpen(false);
  const updateItem = (index, nextValue) => {
    setDraft((current) => current.map((item, itemIndex) => itemIndex === index ? nextValue : item));
  };
  const removeItem = (index) => {
    setDraft((current) => current.length <= 1 ? [''] : current.filter((_, itemIndex) => itemIndex !== index));
  };
  const moveItem = (index, offset) => {
    setDraft((current) => moveRuleListItem(current, index, index + offset));
  };
  const saveEditor = () => {
    onChange(normalizeRuleListValue(draft));
    setOpen(false);
  };

  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (event) => {
      if (event.key === 'Escape' && !disabled) closeEditor();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [disabled, open]);

  const modal = open && typeof document !== 'undefined' ? createPortal(
    <div
      className="modal-backdrop rule-list-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !disabled) closeEditor();
      }}
    >
      <div className="modal rule-list-modal">
        <div className="modal-header modal-fixed-header">
          <div>
            <h3 id={titleId}>{label}</h3>
            <p className="group-meta">Edit one list item per row. Changes apply only after Save.</p>
          </div>
          <button className="ghost small" type="button" onClick={closeEditor} disabled={disabled}>Close</button>
        </div>
        <ScrollArea className="modal-body-scroll rule-list-modal-scroll" contentClassName="modal-body-content rule-list-modal-content" ariaLabel={`${label} list editor`}>
          <div className="rule-list-modal-rows">
            {draft.map((item, index) => (
              <div className="rule-list-modal-row" key={index}>
                <span className="rule-list-modal-index">{index + 1}</span>
                <input
                  autoFocus={index === 0}
                  value={item}
                  disabled={disabled}
                  aria-label={`${label} item ${index + 1}`}
                  onChange={(event) => updateItem(index, event.target.value)}
                />
                <button className="ghost small" type="button" disabled={disabled || index === 0} onClick={() => moveItem(index, -1)} aria-label={`Move ${label} item ${index + 1} up`}>↑</button>
                <button className="ghost small" type="button" disabled={disabled || index === draft.length - 1} onClick={() => moveItem(index, 1)} aria-label={`Move ${label} item ${index + 1} down`}>↓</button>
                <button
                  className="action-icon-button action-icon-danger"
                  type="button"
                  title="Delete"
                  aria-label={`Delete ${label} item ${index + 1}`}
                  disabled={disabled}
                  onClick={() => removeItem(index)}
                >
                  <TrashIcon />
                </button>
              </div>
            ))}
          </div>
          <button className="ghost small rule-list-modal-add" type="button" disabled={disabled} onClick={() => setDraft((current) => [...current, ''])}>Add item</button>
        </ScrollArea>
        <div className="modal-fixed-footer rule-list-modal-footer">
          <span className="group-meta">{normalizeRuleListValue(draft).length} valid items</span>
          <div className="confirm-actions">
            <button className="ghost small" type="button" onClick={closeEditor} disabled={disabled}>Cancel</button>
            <button className="primary small" type="button" onClick={saveEditor} disabled={disabled}>Save list</button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  ) : null;

  return (
    <div className="rule-visual-field rule-visual-array-field">
      <span>{label}</span>
      <button className="rule-visual-array-trigger" type="button" disabled={disabled} onClick={openEditor}>
        <strong>{items.length ? `${items.length} items` : 'Not set'}</strong>
        <small>{items.length ? items.slice(0, 2).join(' · ') : 'Open list editor'}</small>
      </button>
      {modal}
    </div>
  );
}

function DurationField({ label, value, secondsField, minutesField, onChange, disabled, required = false }) {
  const detectedUnit = value[minutesField] !== undefined && value[secondsField] === undefined
    ? 'minutes'
    : 'seconds';
  const [unit, setUnit] = useState(detectedUnit);
  useEffect(() => {
    if (value[secondsField] !== undefined || value[minutesField] !== undefined) setUnit(detectedUnit);
  }, [detectedUnit, minutesField, secondsField, value]);
  const activeField = unit === 'minutes' ? minutesField : secondsField;
  const counterpart = unit === 'minutes' ? secondsField : minutesField;
  const amount = value[activeField] ?? '';

  return (
    <label className="rule-visual-field rule-visual-duration">
      <span>{label}</span>
      <div className="rule-visual-duration-control">
        <input
          type="number"
          min={1}
          value={amount}
          required={required}
          disabled={disabled}
          placeholder={required ? 'Required' : 'Optional'}
          onChange={(event) => onChange(activeField, counterpart, event.target.value === '' ? undefined : Number(event.target.value))}
        />
        <select
          value={unit}
          disabled={disabled}
          aria-label={`${label} unit`}
          onChange={(event) => {
            const nextUnit = event.target.value;
            setUnit(nextUnit);
            if (amount !== '') {
              const nextField = nextUnit === 'minutes' ? minutesField : secondsField;
              const oldField = nextUnit === 'minutes' ? secondsField : minutesField;
              onChange(nextField, oldField, Number(amount));
            }
          }}
        >
          <option value="seconds">Seconds</option>
          <option value="minutes">Minutes</option>
        </select>
      </div>
    </label>
  );
}

function SelectField({ label, value, onChange, disabled, options }) {
  return (
    <label className="rule-visual-field">
      <span>{label}</span>
      <select value={value ?? ''} disabled={disabled} onChange={(event) => onChange(event.target.value)}>
        {options.map((option) => (
          <option key={option.value} value={option.value}>{option.label}</option>
        ))}
      </select>
    </label>
  );
}

function ChoiceListField({ label, value, onChange, disabled, options }) {
  const selected = normalizeRuleListValue(value);
  const known = new Set(options.map((option) => option.value));
  const allOptions = [
    ...options,
    ...selected
      .filter((item) => !known.has(item))
      .map((item) => ({ value: item, label: `${item} (custom)` }))
  ];
  return (
    <div className="rule-visual-field rule-visual-choice-field">
      <span>{label}</span>
      <div className="rule-visual-choice-list">
        {allOptions.map((option) => (
          <label className="rule-visual-choice" key={option.value}>
            <input
              type="checkbox"
              checked={selected.includes(option.value)}
              disabled={disabled}
              onChange={(event) => {
                const next = event.target.checked
                  ? [...selected, option.value]
                  : selected.filter((item) => item !== option.value);
                onChange(next);
              }}
            />
            <span>{option.label}</span>
          </label>
        ))}
      </div>
    </div>
  );
}

function isVisualFieldSet(value, key) {
  if (!Object.prototype.hasOwnProperty.call(value, key)) return false;
  if (key === 'attrs') return isRecord(value[key]) && Object.keys(value[key]).length > 0;
  if (Array.isArray(value[key])) return normalizeRuleListValue(value[key]).length > 0;
  return value[key] !== undefined && value[key] !== null && String(value[key]).trim() !== '';
}

function MatchFields({ value, onChange, disabled }) {
  const [addedFields, setAddedFields] = useState(() => new Set());
  const [addOpen, setAddOpen] = useState(false);
  const protocols = useProtocolDefinitions();
  const matchFieldDefinitions = MATCH_FIELD_DEFINITIONS.map(field => (
    field.key === 'protocol' ? { ...field, options: protocolOptions(protocols?.snapshot, PROTOCOL_OPTIONS) } : field
  ));
  const activeDefinitions = matchFieldDefinitions.filter(
    (definition) => isVisualFieldSet(value, definition.key) || addedFields.has(definition.key)
  );
  const availableDefinitions = matchFieldDefinitions.filter(
    (definition) => !activeDefinitions.some((active) => active.key === definition.key)
  );
  const updateField = (definition, nextValue) => {
    const hasValue = definition.kind === 'attrs'
      ? isRecord(nextValue) && Object.keys(nextValue).length > 0
      : Array.isArray(nextValue)
        ? nextValue.length > 0
        : nextValue !== undefined && nextValue !== null && String(nextValue).trim() !== '';
    setAddedFields((current) => {
      const next = new Set(current);
      if (hasValue) next.delete(definition.key);
      else next.add(definition.key);
      return next;
    });
    onChange(patchRuleValue(value, definition.key, hasValue ? nextValue : undefined));
  };
  const removeField = (definition) => {
    setAddedFields((current) => {
      const next = new Set(current);
      next.delete(definition.key);
      return next;
    });
    onChange(patchRuleValue(value, definition.key, undefined));
  };
  const addField = (key) => {
    const definition = matchFieldDefinitions.find((item) => item.key === key);
    if (!definition) return;
    setAddedFields((current) => new Set([...current, key]));
    setAddOpen(false);
    if (definition.kind === 'select') onChange(patchRuleValue(value, key, definition.options[0].value));
    else if (definition.kind === 'choices') onChange(patchRuleValue(value, key, [definition.options[0].value]));
  };

  return (
    <div className="rule-visual-fields rule-visual-match-fields">
      {activeDefinitions.map((definition) => {
        const field = definition.key;
        const remove = () => removeField(definition);
        return (
          <div className="rule-visual-optional-field" key={field}>
            {definition.kind === 'array' ? (
              <ArrayListField label={definition.label} value={value[field]} disabled={disabled} onChange={(items) => updateField(definition, items)} />
            ) : definition.kind === 'select' ? (
              <SelectField label={definition.label} value={valueToText(value[field])} disabled={disabled} onChange={(item) => updateField(definition, item)} options={definition.options} />
            ) : definition.kind === 'choices' ? (
              <ChoiceListField label={definition.label} value={value[field]} disabled={disabled} onChange={(items) => updateField(definition, items)} options={definition.options} />
            ) : definition.kind === 'attrs' ? (
              <label className="rule-visual-field rule-visual-attrs-field">
                <span>{definition.label}</span>
                <textarea value={attrsToVisualText(value.attrs)} placeholder={':method=GET\nja4=threat:malware'} disabled={disabled} rows={3} onChange={(event) => updateField(definition, visualTextToAttrs(event.target.value))} />
                <small>One key=value pair per line.</small>
              </label>
            ) : (
              <TextField label={definition.label} value={valueToText(value[field])} placeholder={definition.placeholder} disabled={disabled} onChange={(text) => updateField(definition, text)} />
            )}
            <button type="button" className="rule-visual-remove-field" aria-label={`Remove ${definition.label}`} title={`Remove ${definition.label}`} disabled={disabled} onClick={remove}>×</button>
          </div>
        );
      })}
      {availableDefinitions.length ? (
        <div className="rule-visual-add-field">
          <button
            type="button"
            className="rule-visual-add-button"
            aria-label="Add match field"
            title="Add match field"
            disabled={disabled}
            onClick={() => setAddOpen((current) => !current)}
          >+</button>
          {addOpen ? (
            <select autoFocus aria-label="Choose match field" disabled={disabled} value="" onChange={(event) => addField(event.target.value)}>
              <option value="">Choose a match type</option>
              {availableDefinitions.map((definition) => <option key={definition.key} value={definition.key}>{definition.label}</option>)}
            </select>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function FirewallOptions({ value, onChange, disabled, onValidationChange, uiLanguage }) {
  const action = normalizeFirewallAction(value.action);
  const limit = isRecord(value.limit) ? value.limit : {};
  const speed = isRecord(value.speed) ? value.speed : {};
  const trigger = isRecord(value.trigger) ? value.trigger : {};
  const isBandwidth = normalizeTriggerMetric(trigger.metric) === 'bandwidth';
  const triggerKey = normalizeTriggerKey(trigger.key);
  const triggerEffect = isRecord(trigger.effect) ? trigger.effect : {};
  const triggerEffectSpeed = isRecord(triggerEffect.speed) ? triggerEffect.speed : {};
  const triggerEffectAction = normalizeBandwidthEffect(triggerEffect.action);
  const triggerKeyOptions = triggerKey === 'flow' || (isBandwidth && triggerEffectAction === 'speed')
    ? [FLOW_TRIGGER_KEY_OPTION, ...TRIGGER_KEY_OPTIONS]
    : TRIGGER_KEY_OPTIONS;
  const triggerKeyOption = triggerKeyOptions.find((item) => item.value.toLowerCase() === triggerKey)?.value;
  const dynamicRule = isRecord(trigger.dynamicRule) ? trigger.dynamicRule : {};
  const hasDynamicRule = isRecord(trigger.dynamicRule);
  const updateAction = (nextAction) => onChange(patchRuleValue(value, 'action', nextAction));
  const updateNested = (key, field, nextValue) => onChange(patchRuleNested(value, key, field, nextValue));
  const updateTriggerDuration = (field, counterpart, nextValue) => {
    let next = patchRuleNested(value, 'trigger', field, nextValue);
    if (nextValue !== undefined) next = patchRuleNested(next, 'trigger', counterpart, undefined);
    onChange(next);
  };
  const legacySustain = trigger.sustainSeconds !== undefined
    ? `${trigger.sustainSeconds}s`
    : trigger.sustainMinutes !== undefined
      ? `${trigger.sustainMinutes}m`
      : '';
  const updateSustain = (nextValue) => {
    let next = patchRuleNested(value, 'trigger', 'sustain', nextValue || undefined);
    for (const legacyField of ['sustainSeconds', 'sustainMinutes']) {
      next = patchRuleNested(next, 'trigger', legacyField, undefined);
    }
    onChange(next);
  };
  const updateTriggerMetric = (metric) => {
    const next = { ...trigger };
    if (metric === 'bandwidth') {
      next.metric = 'bandwidth';
      next.direction = 'download';
      next.effect = { action: 'block' };
      for (const field of ['mode', 'maxConnections', 'windowSeconds', 'blockSeconds', 'blockMinutes', 'dynamicRule']) {
        delete next[field];
      }
    } else {
      for (const field of ['metric', 'direction', 'thresholdBps', 'sampleInterval', 'effect']) {
        delete next[field];
      }
    }
    onChange(patchRuleValue(value, 'trigger', next));
  };
  const updateTriggerEffect = (field, nextValue) => {
    const next = { ...triggerEffect, [field]: nextValue };
    if (nextValue === undefined) delete next[field];
    if (field === 'action' && nextValue !== 'speed') delete next.speed;
    updateNested('trigger', 'effect', next);
  };
  const updateTriggerEffectSpeed = (field, nextValue) => {
    const next = { ...triggerEffectSpeed, [field]: nextValue };
    if (nextValue === undefined) delete next[field];
    updateTriggerEffect('speed', next);
  };

  return (
    <section className="rule-visual-section">
      <label className="rule-visual-field">
        <span>Action</span>
        <select value={action} disabled={disabled} onChange={(event) => updateAction(event.target.value)}>
          {FIREWALL_ACTIONS.map((item) => <option key={item} value={item}>{item}</option>)}
        </select>
      </label>
      {action === 'limit' ? (
        <div className="rule-visual-fields">
          <SelectField label="Count by" value={valueToText(limit.key ?? limit.countBy ?? 'srcIp')} disabled={disabled} onChange={(item) => updateNested('limit', 'key', item)} options={[
            { value: 'srcIp', label: 'Source IP' },
            { value: 'dstIp', label: 'Destination IP' },
            { value: 'srcDstIp', label: 'Source + destination IP' },
            { value: 'srcPrefix', label: 'Source prefix' },
            { value: 'dstPrefix', label: 'Destination prefix' },
            { value: 'dstDomain', label: 'Destination domain' },
            { value: 'srcIpDstDomain', label: 'Source IP + destination domain' }
          ]} />
          <SelectField label="Mode" value={valueToText(limit.mode)} disabled={disabled} onChange={(item) => updateNested('limit', 'mode', item)} options={[
            { value: 'activeConnections', label: 'Active connections' },
            { value: 'newConnections', label: 'New connections in a window' }
          ]} />
          <SelectField label="Domain type" value={valueToText(limit.domainType)} disabled={disabled} onChange={(item) => updateNested('limit', 'domainType', item || undefined)} options={[
            { value: '', label: 'Default (root domain)' },
            { value: 'root', label: 'Root domain' },
            { value: 'exact', label: 'Exact domain' },
            { value: 'wildcard', label: 'Wildcard domain' }
          ]} />
          <NumberField label="Max connections" value={limit.maxConnections} disabled={disabled} min={1} onChange={(item) => updateNested('limit', 'maxConnections', item)} />
          {limit.mode === 'newConnections' ? <NumberField label="Window seconds" value={limit.windowSeconds} disabled={disabled} min={1} onChange={(item) => updateNested('limit', 'windowSeconds', item)} /> : null}
        </div>
      ) : null}
      {action === 'speed' ? (
        <div className="rule-visual-fields">
          <SelectField label="Count by" value={valueToText(speed.key ?? speed.countBy ?? 'srcIp')} disabled={disabled} onChange={(item) => updateNested('speed', 'key', item)} options={[
            { value: 'srcIp', label: 'Source IP' },
            { value: 'dstIp', label: 'Destination IP' },
            { value: 'srcDstIp', label: 'Source + destination IP' },
            { value: 'srcPrefix', label: 'Source prefix' },
            { value: 'dstPrefix', label: 'Destination prefix' }
          ]} />
          <NumberField label="Upload Bps" value={speed.uploadBps} disabled={disabled} onChange={(item) => updateNested('speed', 'uploadBps', item)} />
          <NumberField label="Download Bps" value={speed.downloadBps} disabled={disabled} onChange={(item) => updateNested('speed', 'downloadBps', item)} />
          <NumberField label="Burst bytes" value={speed.burstBytes} disabled={disabled} onChange={(item) => updateNested('speed', 'burstBytes', item)} />
        </div>
      ) : null}
      {action === 'trigger' ? (
        <div className="rule-visual-trigger">
          <div className="rule-visual-fields">
            <SelectField label="Metric" value={isBandwidth ? 'bandwidth' : 'connection'} disabled={disabled} onChange={updateTriggerMetric} options={[
              { value: 'connection', label: 'Connections' },
              { value: 'bandwidth', label: 'Bandwidth' }
            ]} />
            <SelectField label="Bucket key" value={triggerKeyOption ?? valueToText(trigger.key)} disabled={disabled} onChange={(item) => updateNested('trigger', 'key', item === 'ruleWide' ? undefined : item)} options={triggerKeyOptions} />
            {isBandwidth ? <>
              <SelectField label="Direction" value={normalizeBandwidthDirection(trigger.direction)} disabled={disabled} onChange={(item) => updateNested('trigger', 'direction', item)} options={[
                { value: 'upload', label: 'Upload' },
                { value: 'download', label: 'Download' },
                { value: 'total', label: 'Upload + download' }
              ]} />
              <NumberField label="Threshold Bps" value={trigger.thresholdBps} disabled={disabled} min={1} onChange={(item) => updateNested('trigger', 'thresholdBps', item)} />
              <TextField label="Sample interval override" value={valueToText(trigger.sampleInterval)} placeholder="Inherit global setting" disabled={disabled} onChange={(item) => updateNested('trigger', 'sampleInterval', item || undefined)} />
            </> : <>
              <SelectField label="Mode" value={valueToText(trigger.mode || 'activeConnections')} disabled={disabled} onChange={(item) => updateNested('trigger', 'mode', item)} options={[
                { value: 'activeConnections', label: 'Active connections' },
                { value: 'newConnections', label: 'New connections in a window' }
              ]} />
              <NumberField label="Max connections" value={trigger.maxConnections} disabled={disabled} min={1} onChange={(item) => updateNested('trigger', 'maxConnections', item)} />
              {trigger.mode === 'newConnections' ? <NumberField label="Window seconds" value={trigger.windowSeconds} disabled={disabled} min={1} onChange={(item) => updateNested('trigger', 'windowSeconds', item)} /> : null}
            </>}
            <TextField label="Sustain duration" value={valueToText(trigger.sustain) || legacySustain} placeholder="2ms, 2s, 2m, 2h, or 2d" disabled={disabled} onChange={updateSustain} />
            {isBandwidth ? <>
              <SelectField label="Effect" value={triggerEffectAction} disabled={disabled} onChange={(item) => updateTriggerEffect('action', item)} options={[
                { value: 'block', label: 'Block' },
                { value: 'speed', label: 'Limit speed' }
              ]} />
              <TextField label="Effect duration" value={valueToText(triggerEffect.duration)} placeholder="1m" disabled={disabled} onChange={(item) => updateTriggerEffect('duration', item || undefined)} />
              {triggerEffectAction === 'speed' ? <>
                <NumberField label="Effect upload Bps" value={triggerEffectSpeed.uploadBps} disabled={disabled} onChange={(item) => updateTriggerEffectSpeed('uploadBps', item)} />
                <NumberField label="Effect download Bps" value={triggerEffectSpeed.downloadBps} disabled={disabled} onChange={(item) => updateTriggerEffectSpeed('downloadBps', item)} />
                <NumberField label="Effect burst bytes" value={triggerEffectSpeed.burstBytes} disabled={disabled} onChange={(item) => updateTriggerEffectSpeed('burstBytes', item)} />
              </> : null}
            </> : (
              <DurationField label="Lifetime / block duration" value={trigger} secondsField="blockSeconds" minutesField="blockMinutes" disabled={disabled} required onChange={updateTriggerDuration} />
            )}
          </div>
          {!isBandwidth ? <label className="rule-visual-check">
            <input
              type="checkbox"
              checked={hasDynamicRule}
              disabled={disabled || triggerKey !== 'rulewide'}
              onChange={(event) => updateNested('trigger', 'dynamicRule', event.target.checked ? { ruleTag: '', outboundTag: '' } : undefined)}
            />
            Activate a higher-priority dynamic routing rule
          </label> : null}
          {!isBandwidth && hasDynamicRule ? (
            <div className="rule-visual-nested-rule">
              <RuleVisualEditor
                target="rule"
                uiLanguage={uiLanguage}
                value={dynamicRule}
                disabled={disabled}
                onChange={(item) => updateNested('trigger', 'dynamicRule', item)}
                onValidationChange={onValidationChange}
              />
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

function BalancerOptions({ value, onChange, disabled, selectorOptions = [] }) {
  const strategy = isRecord(value.strategy) ? value.strategy : {};
  const [customSelector, setCustomSelector] = useState('');
  const [customFallback, setCustomFallback] = useState('');
  const selectedSelectors = normalizeBalancerSelectors(value.selector);
  const ownTag = String(value.tag || '').trim();
  const fallbackTag = String(value.fallbackTag || '').trim();
  const candidates = [];
  const seen = new Set();
  [
    ...selectorOptions,
    ...selectedSelectors.map((selector) => ({ value: selector, kind: 'custom' })),
    ...(fallbackTag ? [{ value: fallbackTag, kind: 'custom fallback' }] : [])
  ]
    .forEach((rawOption) => {
      const option = typeof rawOption === 'string' ? { value: rawOption } : rawOption;
      const selector = String(option?.value || '').trim();
      if (!selector || selector === ownTag || seen.has(selector)) return;
      seen.add(selector);
      candidates.push({
        value: selector,
        label: String(option?.label || selector),
        kind: option?.kind || 'custom'
      });
    });

  const addCustomSelector = () => {
    const selector = customSelector.trim();
    if (!selector) return;
    onChange(setBalancerSelectorSelected(value, selector, true));
    setCustomSelector('');
  };

  const setCustomFallbackTag = () => {
    const tag = customFallback.trim();
    if (!tag || tag === ownTag) return;
    onChange(setBalancerFallbackTag(value, tag));
    setCustomFallback('');
  };

  return (
    <section className="rule-visual-section rule-visual-balancer">
      <div className="rule-visual-fields">
        <TextField
          label="Balancer tag"
          value={valueToText(value.tag)}
          disabled={disabled}
          onChange={(text) => onChange(patchRuleText(value, 'tag', text))}
        />
        <SelectField
          label="Strategy"
          value={valueToText(strategy.type || 'random')}
          disabled={disabled}
          options={[
            { value: 'random', label: 'Random' },
            { value: 'leastping', label: 'Least ping' },
            { value: 'leastload', label: 'Least load' },
            { value: 'roundrobin', label: 'Round robin' },
            { value: 'selector', label: 'Manual selector' },
            { value: 'fallback', label: 'Fallback' }
          ]}
          onChange={(type) => onChange(patchRuleValue(value, 'strategy', { ...strategy, type }))}
        />
      </div>
      <fieldset className="rule-visual-selector-group">
        <legend>Selector</legend>
        <p className="group-meta">Outbound and balancer tags are detected automatically. Select one or more.</p>
        {candidates.length ? (
          <div className="rule-visual-selector-options">
            {candidates.map((option) => (
              <label className="rule-visual-selector-option" key={option.value}>
                <input
                  type="checkbox"
                  checked={selectedSelectors.includes(option.value)}
                  disabled={disabled}
                  onChange={(event) => onChange(setBalancerSelectorSelected(value, option.value, event.target.checked))}
                />
                <span className="rule-visual-selector-text">
                  <strong>{option.label}</strong>
                  <small>{option.kind}</small>
                </span>
              </label>
            ))}
          </div>
        ) : <p className="status">No outbound or balancer tags detected.</p>}
        <div className="rule-visual-selector-custom">
          <input
            value={customSelector}
            disabled={disabled}
            placeholder="Custom tag or selector prefix"
            aria-label="Custom balancer selector"
            onChange={(event) => setCustomSelector(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                addCustomSelector();
              }
            }}
          />
          <button type="button" className="ghost small" disabled={disabled || !customSelector.trim()} onClick={addCustomSelector}>Add selector</button>
        </div>
      </fieldset>
      <fieldset className="rule-visual-selector-group rule-visual-fallback-group">
        <legend>Fallback tag</legend>
        <p className="group-meta">Optional and unique. Check one tag; check the active tag again to clear it.</p>
        {candidates.length ? (
          <div className="rule-visual-selector-options">
            {candidates.map((option) => (
              <label className="rule-visual-selector-option" key={`fallback:${option.value}`}>
                <input
                  type="checkbox"
                  checked={fallbackTag === option.value}
                  disabled={disabled}
                  onChange={(event) => onChange(setBalancerFallbackTag(value, event.target.checked ? option.value : ''))}
                />
                <span className="rule-visual-selector-text">
                  <strong>{option.label}</strong>
                  <small>{option.kind}</small>
                </span>
              </label>
            ))}
          </div>
        ) : <p className="status">No outbound or balancer tags detected.</p>}
        <div className="rule-visual-selector-custom">
          <input
            value={customFallback}
            disabled={disabled}
            placeholder="Custom fallback tag"
            aria-label="Custom balancer fallback tag"
            onChange={(event) => setCustomFallback(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                setCustomFallbackTag();
              }
            }}
          />
          <button type="button" className="ghost small" disabled={disabled || !customFallback.trim() || customFallback.trim() === ownTag} onClick={setCustomFallbackTag}>Set fallback</button>
        </div>
      </fieldset>
    </section>
  );
}

/**
 * Visual-first editor for a single routing or firewall rule. `value` and the
 * Visual updates pass objects. With sourceText, advanced updates pass the
 * original JSON5 text so comments survive formatting and switching modes.
 */
export function RuleVisualEditor({ target, value, sourceText, onChange, onValidationChange, selectorOptions = [], disabled = false, uiLanguage }) {
  const zh = uiLanguage === 'zh';
  const rule = asRuleRecord(value);
  const [mode, setMode] = useState(() => getEditorModePreference('rule', 'advanced'));
  const [advancedText, setAdvancedText] = useState(() => sourceText ?? formatRuleEditorJson(rule));
  const [advancedError, setAdvancedError] = useState('');
  const isFirewall = target === 'firewallRule' || target === 'firewall';
  const isBalancer = target === 'balancer';
  const update = (next) => {
    onValidationChange?.('');
    onChange?.(next);
  };

  useEffect(() => {
    if (sourceText !== undefined) setAdvancedText(sourceText);
    else if (mode !== 'advanced') setAdvancedText(formatRuleEditorJson(rule));
  }, [sourceText, value, mode]);

  const modeDescription = useMemo(() => (
    isFirewall
      ? 'Edit matching conditions and firewall action visually. Advanced JSON5 retains every unsupported field.'
      : isBalancer
        ? 'Edit balancer selection visually. Advanced JSON5 retains every unsupported field.'
        : 'Edit routing matches and destination visually. Advanced JSON5 retains every unsupported field.'
  ), [isFirewall, isBalancer]);

  return (
    <div className="rule-visual-editor" data-target={isFirewall ? 'firewall' : isBalancer ? 'balancer' : 'routing'}>
      <div className="rule-visual-toolbar">
        <div>
          <strong>{mode === 'visual' ? 'Visual editor' : 'Advanced JSON5'}</strong>
          <small>{modeDescription}</small>
        </div>
        <div className="rule-visual-mode-switch" role="group" aria-label="Rule editor mode">
          <button type="button" className={mode === 'visual' ? 'active' : ''} onClick={() => { setAdvancedError(''); onValidationChange?.(''); setEditorModePreference('rule', 'visual'); setMode('visual'); }} disabled={disabled}>Visual</button>
          <button type="button" className={mode === 'advanced' ? 'active' : ''} onClick={() => { const error = validateRuleEditorValue(rule, target); setAdvancedText(sourceText ?? formatRuleEditorJson(rule)); setAdvancedError(error); onValidationChange?.(error); setEditorModePreference('rule', 'advanced'); setMode('advanced'); }} disabled={disabled}>Advanced JSON5</button>
        </div>
      </div>
      {mode === 'advanced' ? (
        <div className="rules-modal-editor rule-visual-advanced-editor">
          <CodeMirror
            value={advancedText}
            minHeight="300px"
            theme={githubLight}
            extensions={JSON_EDITOR_EXTENSIONS}
            editable={!disabled}
            aria-label="Advanced rule JSON5"
            onChange={(text) => {
              setAdvancedText(text);
              const parsed = parseRuleEditorJson(text);
              const validationError = parsed.error ? '' : validateRuleEditorValue(parsed.value, target);
              const error = parsed.error || validationError;
              setAdvancedError(error);
              onValidationChange?.(error);
              if (!parsed.error) onChange?.(sourceText === undefined ? parsed.value : text);
            }}
          />
          {advancedError ? <p className="rule-visual-error" role="alert">{advancedError}</p> : <p className="rule-visual-valid">JSON5 is valid. Changes are applied to the visual rule.</p>}
        </div>
      ) : (
        <div className="rule-visual-body">
          {isBalancer ? <BalancerOptions value={rule} onChange={update} disabled={disabled} selectorOptions={selectorOptions} /> : <>
            <section className="rule-visual-section">
              {isFirewall ? (
                <label className="rule-visual-check">
                  <input
                    type="checkbox"
                    checked={rule.enable !== false}
                    disabled={disabled}
                    onChange={(event) => update(patchRuleValue(rule, 'enable', event.target.checked ? undefined : false))}
                  />
                  Enable this firewall rule
                </label>
              ) : null}
              <TextField label="Rule tag" value={valueToText(rule.ruleTag)} disabled={disabled} onChange={(text) => update(patchRuleText(rule, 'ruleTag', text))} />
              <MatchFields value={rule} onChange={update} disabled={disabled} />
            </section>
            {isFirewall ? <FirewallOptions value={rule} onChange={update} disabled={disabled} onValidationChange={onValidationChange} uiLanguage={uiLanguage} /> : (
            <section className="rule-visual-section rule-visual-destination">
              <div className="rule-visual-fields">
                <TextField label="Destination tag (preferred)" value={getDestinationTag(rule)} disabled={disabled} onChange={(text) => update(patchRuleDestination(rule, text))} />
                <TextField label="Destination VLESS route" value={getDestinationVlessRoute(rule)} disabled={disabled} onChange={(text) => update(patchRuleDestination(rule, getDestinationTag(rule), text))} />
                <TextField label="Outbound tag" value={valueToText(rule.outboundTag)} disabled={disabled} onChange={(text) => update(patchRuleText(rule, 'outboundTag', text))} />
                <TextField label="Balancer tag" value={valueToText(rule.balancerTag)} disabled={disabled} onChange={(text) => update(patchRuleText(rule, 'balancerTag', text))} />
              </div>
              <label className="rule-visual-check">
                <input type="checkbox" checked={Boolean(rule.reLookup)} disabled={disabled} onChange={(event) => update(patchRuleValue(rule, 'reLookup', event.target.checked || undefined))} />
                {zh ? '命中规则后重新解析域名（reLookup）' : 'Re-lookup after route selection'}
              </label>
              <div className="rule-visual-fields">
                <SelectField
                  label={zh ? '直连 TCP 竞速（tcpConcurrent）' : 'Direct TCP racing (tcpConcurrent)'}
                  value={getRuleTCPConcurrentChoice(rule)}
                  disabled={disabled}
                  onChange={(choice) => update(patchRuleTCPConcurrent(rule, choice))}
                  options={[
                    { value: TCP_CONCURRENT_INHERIT, label: zh ? '继承出站' : 'Inherit outbound' },
                    { value: 'true', label: zh ? '开启竞速' : 'On (race)' },
                    { value: 'false', label: zh ? '关闭竞速' : 'Off (serial)' },
                    ...(getRuleTCPConcurrentChoice(rule) === 'invalid'
                      ? [{ value: 'invalid', label: zh ? '无效设置，请重新选择' : 'Invalid value, choose a setting' }] : [])
                  ]}
                />
              </div>
              <p className="dial-policy-note">
                {zh ? '竞速与重新解析相互独立。仅覆盖普通直连 TCP，代理节点、拨号代理、Mux 和 AXPath 沿用各自设置。'
                  : 'Racing is independent of re-lookup. Only plain direct TCP accepts overrides. Proxy servers, dialer proxies, Mux and AXPath keep their own settings.'}
              </p>
            </section>
            )}
          </>}
        </div>
      )}
    </div>
  );
}

export default RuleVisualEditor;
