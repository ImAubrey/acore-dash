import { useMemo } from 'react';
import {
  getFirewallLimitDetail,
  getFirewallRuleAction,
  getFirewallRuleTitle
} from '../../dashboardShared';
import {
  DraftUndoButton,
  EmptyState,
  HeaderSearchInput,
  SectionList
} from '../common/panelPrimitives';
import { useListSearch } from '../common/useListSearch';
import { getRuleOrderChanges, useSortableRuleList } from '../common/useSortableRuleList';
import { getFirewallTriggerDetail } from '../rules/dynamicRules';
import { RuleRow } from '../rules/RuleRow';

function FirewallRuleRow({ rule, index, sortable, orderChange, highlight, onToggle, onDelete, onEdit }) {
  const title = getFirewallRuleTitle(rule, index);
  const action = getFirewallRuleAction(rule);
  const limitDetail = action.tone === 'limit' ? getFirewallLimitDetail(rule) : '';
  const triggerDetail = action.tone === 'trigger' ? getFirewallTriggerDetail(rule) : '';
  const enabled = rule?.enable !== false;
  return (
    <RuleRow
      sortable={sortable}
      index={index}
      label="firewall rule"
      title={highlight(title)}
      titleText={title}
      orderChange={orderChange}
      onDelete={onDelete}
      onEdit={onEdit}
      beforeTitle={(
        <label className="firewall-rule-enable-toggle" title={`${enabled ? 'Disable' : 'Enable'} firewall rule`}>
          <input
            type="checkbox"
            checked={enabled}
            aria-label={`${enabled ? 'Disable' : 'Enable'} firewall rule ${index + 1}`}
            onChange={(event) => onToggle(index, event.target.checked)}
          />
          <span className="firewall-rule-enable-slider" aria-hidden="true">
            <span className="firewall-rule-enable-slider-thumb" />
          </span>
        </label>
      )}
    >
      <span className={`meta-pill firewall-action-pill ${action.tone}`}>
        {highlight(action.tone === 'trigger' && rule?.trigger?.dynamicRule ? 'Dynamic trigger' : action.label)}
      </span>
      {limitDetail ? (
        <span className="meta-pill firewall-detail-pill" title={`limit ${limitDetail}`}>{highlight(limitDetail)}</span>
      ) : null}
      {triggerDetail ? (
        <span className="meta-pill firewall-detail-pill" title={triggerDetail}>{highlight(triggerDetail)}</span>
      ) : null}
    </RuleRow>
  );
}

export function FirewallRulesCard({
  section,
  reloadSection,
  openRulesModal,
  openDeleteConfirm,
  discardFirewallDraft,
  reorderFirewallRules,
  toggleFirewallRuleEnabled
}) {
  const sortable = useSortableRuleList({ onReorder: reorderFirewallRules });
  const { rules } = section.value;
  const search = useListSearch(rules);
  const baselineRules = section.baseline.rules;
  const orderChanges = useMemo(
    () => getRuleOrderChanges(rules, baselineRules, section.hasDraft),
    [rules, baselineRules, section.hasDraft]
  );

  return (
    <div className="group-card">
      <div className="group-header">
        <div className="rule-list-title">
          <h3>Firewall rules</h3>
          <span className="rule-count" aria-live="polite">
            {search.searching ? `${search.entries.length} / ` : ''}{rules.length}
          </span>
        </div>
        <div className="group-actions">
          <DraftUndoButton
            section={section}
            onDiscard={discardFirewallDraft}
            title="Discard unsaved firewall draft edits"
          />
          <button className="primary" type="button" disabled={!section.ready} onClick={() => openRulesModal('firewallRule', 'insert')}>
            Add firewall
          </button>
        </div>
      </div>
      <div className="rule-list-tools">
        <HeaderSearchInput
          value={search.query}
          setValue={search.setQuery}
          placeholder="Search firewall..."
          ariaLabel="Search firewall rules"
        />
        <button className="ghost" type="button" onClick={() => reloadSection('firewall')}>Reload config</button>
      </div>
      {section.path ? <p className="group-meta mono">Config: {section.path}</p> : null}
      <SectionList
        section={section}
        onRetry={() => reloadSection('firewall')}
        isEmpty={rules.length === 0}
        empty="No firewall rules configured."
      >
        {search.entries.length === 0 ? <EmptyState message="No matching firewall rules." /> : (
          <div className="entity-list">
            {search.entries.map(({ item: rule, index }) => (
              <FirewallRuleRow
                key={`${index}:${getFirewallRuleTitle(rule, index)}`}
                rule={rule}
                index={index}
                sortable={sortable}
                orderChange={orderChanges.get(index)}
                highlight={search.highlight}
                onToggle={toggleFirewallRuleEnabled}
                onDelete={() => openDeleteConfirm('firewallRule', index)}
                onEdit={() => openRulesModal('firewallRule', 'edit', { index })}
              />
            ))}
          </div>
        )}
      </SectionList>
    </div>
  );
}
