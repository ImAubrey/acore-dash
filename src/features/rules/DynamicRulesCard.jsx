import { useMemo, useState } from 'react';
import { usePageInterval } from '../common/pageActive';
import { DraftUndoButton, EmptyState, SectionList } from '../common/panelPrimitives';
import { ScrollArea } from '../common/ScrollArea';
import { getRuleOrderChanges, useSortableRuleList } from '../common/useSortableRuleList';
import { formatDynamicRuleEffect, getDynamicRuleRows } from './dynamicRuleEntries';
import { getDynamicRuleLifetime, isDynamicRuleInstance, normalizeDynamicRules } from './dynamicRules';
import { FamilyCount } from './RuleEntries';
import { RuleEnableToggle, RuleRow, RuleSummary } from './RuleRow';

const formatTimestamp = (value) => {
  const timestamp = Date.parse(String(value || ''));
  return Number.isFinite(timestamp) ? new Date(timestamp).toLocaleString() : '-';
};

const joinFacts = (...facts) => facts.filter(Boolean).join(' · ');

// A firewall rule has the colour of its action, a routing rule that of a trigger.
const getTone = ({ target, action }) => (target === 'firewall' && action ? action : 'trigger');

function ConfiguredRule({ row, sortable, orderChange, onToggle, onDelete, onEdit }) {
  const { index, entry, family } = row;
  // What the core runs; an entry it has not loaded yet speaks for itself.
  const shown = family || entry;
  const title = shown.ruleTag || '(no ruleTag)';
  const detail = joinFacts(formatDynamicRuleEffect(shown), shown.keepTime, shown.position);
  const warning = family && joinFacts(
    family.detached && (family.detachedReason || 'detached'),
    family.degraded && (family.degradedReason || 'degraded'),
    family.dropped > 0 && `${family.dropped} dropped`
  );
  const facts = {
    title,
    titleText: title,
    children: (
      <>
        {shown.target ? (
          <span className={`meta-pill firewall-action-pill ${getTone(shown)}`}>{shown.target}</span>
        ) : null}
        {family ? <FamilyCount family={family} /> : null}
        {family?.detached ? <span className="meta-pill warning-pill">detached</span> : null}
        {family?.degraded ? <span className="meta-pill warning-pill">degraded</span> : null}
        {entry ? null : <span className="meta-pill" title="Gone from the config; the next hot reload removes it.">not in config</span>}
      </>
    ),
    notes: (
      <>
        {detail ? <p className="rule-meta mono">{detail}</p> : null}
        {warning ? <p className="rule-meta rule-warning">{warning}</p> : null}
      </>
    )
  };
  if (!entry) return <div className="rule-item"><RuleSummary {...facts} /></div>;
  return (
    <RuleRow
      {...facts}
      sortable={sortable}
      index={index}
      label="dynamic rule"
      orderChange={orderChange}
      beforeTitle={<RuleEnableToggle label="dynamic rule" index={index} enabled={entry.enabled} onToggle={onToggle} />}
      onDelete={onDelete}
      onEdit={onEdit}
    />
  );
}

function ActiveRule({ item, index, lifetime }) {
  const title = item.ruleTag || item.sourceRuleTag || `dynamic rule ${index + 1}`;
  const effect = formatDynamicRuleEffect(item);
  const facts = isDynamicRuleInstance(item) ? [
    ...item.bindings.map(({ field, value }) => [field, value || '-']),
    ['Target', [item.target, effect].filter(Boolean).join(effect.startsWith('→') ? ' ' : ' · ') || '-'],
    ['Keep time', item.keepTime || '-'],
    ['Hits', item.hits]
  ] : [
    ['Target', item.target || '-'],
    ['Trigger', item.sourceRuleTag || '-']
  ];
  return (
    <div className={`rule-item dynamic-rule-item${lifetime.expired ? ' is-expired' : ''}`}>
      <div className="dynamic-rule-item-head">
        <h4 className="mono" title={title}>{title}</h4>
        <span className={`meta-pill dynamic-ttl-pill is-${lifetime.state}`}>{lifetime.label}</span>
      </div>
      <dl className="dynamic-rule-facts">
        {facts.map(([name, value]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd className="mono" title={String(value)}>{value}</dd>
          </div>
        ))}
        <div>
          <dt>Activated</dt>
          <dd>{formatTimestamp(item.activatedAt)}</dd>
        </div>
        <div>
          <dt>Expires</dt>
          <dd>{formatTimestamp(item.expiresAt)}</dd>
        </div>
      </dl>
      <details className="dynamic-rule-details">
        <summary>Runtime rule JSON</summary>
        <ScrollArea className="rule-json-scroll" axis="both" ariaLabel="Runtime rule JSON">
          <pre className="rule-json">{JSON.stringify(item.raw, null, 2)}</pre>
        </ScrollArea>
      </details>
    </div>
  );
}

/**
 * The dynamicRules of the config with what the core makes of them, and below
 * them every rule that is switched on right now, also by a firewall trigger.
 */
export function DynamicRulesCard({
  section,
  rulesData,
  reloadSection,
  openRulesModal,
  openDeleteConfirm,
  reorderDynamicRules,
  toggleDynamicRuleEnabled,
  discardDynamicRulesDraft,
  onAddTrigger
}) {
  const [now, setNow] = useState(() => Date.now());
  const sortable = useSortableRuleList({ onReorder: reorderDynamicRules });
  const { rules } = section.value;
  const baselineRules = section.baseline.rules;
  const { dynamicRules, dynamicRuleFamilies, dynamicRulesTruncated: unlisted, receivedAt } = rulesData;
  const rows = useMemo(() => getDynamicRuleRows(rules, dynamicRuleFamilies), [rules, dynamicRuleFamilies]);
  const active = useMemo(() => normalizeDynamicRules(dynamicRules), [dynamicRules]);
  const orderChanges = useMemo(
    () => getRuleOrderChanges(rules, baselineRules, section.hasDraft),
    [rules, baselineRules, section.hasDraft]
  );
  usePageInterval(() => setNow(Date.now()), 1000, active.length > 0);

  return (
    <div className="group-card">
      <div className="group-header">
        <div className="rule-list-title">
          <h3>Dynamic rules</h3>
          {section.missing ? null : <span className="rule-count">{rules.length}</span>}
        </div>
        <div className="group-actions">
          <DraftUndoButton
            section={section}
            onDiscard={discardDynamicRulesDraft}
            title="Discard unsaved dynamic rule draft edits"
          />
          <button className="ghost" type="button" onClick={onAddTrigger}>Add trigger</button>
          {section.missing ? null : (
            <button className="primary" type="button" disabled={!section.ready} onClick={() => openRulesModal('dynamicRule', 'insert')}>
              Add dynamic rule
            </button>
          )}
        </div>
      </div>
      {section.path ? <p className="group-meta mono">Config: {section.path}</p> : null}

      {section.missing ? null : (
        <SectionList
          section={section}
          onRetry={() => reloadSection('dynamicRules')}
          isEmpty={rows.length === 0}
          empty="No dynamic rules configured."
        >
          <div className="entity-list">
            {rows.map((row) => (
              <ConfiguredRule
                key={`${row.index}:${(row.entry || row.family).ruleTag}`}
                row={row}
                sortable={sortable}
                orderChange={orderChanges.get(row.index)}
                onToggle={toggleDynamicRuleEnabled}
                onDelete={() => openDeleteConfirm('dynamicRule', row.index)}
                onEdit={() => openRulesModal('dynamicRule', 'edit', { index: row.index })}
              />
            ))}
          </div>
        </SectionList>
      )}

      <div className="rule-list-title">
        <h4>Active now</h4>
        <span className="rule-count" aria-live="polite">{active.length + unlisted}</span>
        {unlisted > 0 ? <span className="meta-pill warning-pill">{unlisted} not listed</span> : null}
      </div>
      {active.length === 0 ? (
        <EmptyState message="No dynamic rules are active." />
      ) : (
        <div className="entity-list">
          {active.map((item, index) => (
            <ActiveRule
              key={`${item.key}:${index}`}
              item={item}
              index={index}
              lifetime={getDynamicRuleLifetime(item, { now, snapshotAt: receivedAt })}
            />
          ))}
        </div>
      )}
    </div>
  );
}
