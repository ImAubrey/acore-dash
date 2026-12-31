import { useEffect, useMemo, useRef, useState } from 'react';
import {
  FIREWALL_TRIGGER_RULE_TEMPLATE,
  hasRuleReLookup,
  normalizeRuleDestination,
  toRuleSearchText
} from '../../dashboardShared';
import { joinClassNames } from '../common/classNames.js';
import {
  DraftUndoButton,
  EmptyState,
  HeaderSearchInput,
  PanelHeader,
  SectionList
} from '../common/panelPrimitives';
import { ScrollArea } from '../common/ScrollArea';
import { useListSearch } from '../common/useListSearch';
import { getRuleOrderChanges, useSortableRuleList } from '../common/useSortableRuleList';
import { FirewallRulesCard } from '../firewall/FirewallPanel';
import { DynamicRulesCard } from './DynamicRulesCard';
import { ProtocolDefinitionsCard } from './ProtocolDefinitionsCard';
import { useProtocolDefinitions } from './ProtocolDefinitionsContext';
import { findPreviewRuleIndex } from './rulePreviewApi';
import { RulePreviewWindow } from './RulePreviewWindow';
import { RuleEntries } from './RuleEntries';
import { RuleRow } from './RuleRow';

const toText = (value) => String(value || '').trim();

// Where a rule sends its traffic. The first field that is set wins, in this
// order; the others are named so that a rule with two targets is not a riddle.
const describeTarget = (rule) => {
  const [used, ...ignored] = [
    ['destination', normalizeRuleDestination(rule.destination).label],
    ['outboundTag', toText(rule.outboundTag)],
    ['balancerTag', toText(rule.balancerTag)],
    ['targetTag', toText(rule.targetTag)]
  ].filter(([, value]) => value);
  const others = ignored.map(([field]) => field).filter((field) => field !== 'targetTag');
  return {
    text: `Destination: ${used ? used[1] : '-'}`,
    note: others.length > 0 ? `Note: ${used[0]} wins; ignored: ${others.join(', ')}` : ''
  };
};

function RoutingRuleRow({ rule, index, sortable, orderChange, highlight, t, onDelete, onEdit }) {
  const ruleTag = toText(rule.ruleTag);
  const protocols = [rule.protocol].flat()
    .filter((value) => typeof value === 'string' && value.trim())
    .join(', ');
  const title = ruleTag || protocols || t('(no ruleTag)', '未命名规则');
  const target = describeTarget(rule);
  const flags = [
    hasRuleReLookup(rule) && 'reLookup=true',
    typeof rule.tcpConcurrent === 'boolean' && `tcpConcurrent=${rule.tcpConcurrent}`
  ].filter(Boolean);
  return (
    <RuleRow
      sortable={sortable}
      index={index}
      label="routing rule"
      title={highlight(title)}
      titleText={title}
      orderChange={orderChange}
      onDelete={onDelete}
      onEdit={onEdit}
      notes={(
        <>
          {target.note ? <p className="rule-meta">{highlight(target.note)}</p> : null}
          {flags.length > 0 ? (
            <p className="rule-meta">
              Flags:
              <span className="candidate-tags">
                {flags.map((flag) => <span key={flag} className="candidate-tag">{highlight(flag)}</span>)}
              </span>
            </p>
          ) : null}
        </>
      )}
    >
      {ruleTag && protocols ? (
        <span className="routing-protocol-chip mono" title={protocols}>{highlight(protocols)}</span>
      ) : null}
      <span className="rule-destination-inline mono" title={target.text}>{highlight(target.text)}</span>
    </RuleRow>
  );
}

/** A column of the shared page scrolls on its own; alone it scrolls with the page. */
function RuleColumn({ separate, label, children }) {
  return separate ? <ScrollArea className="rule-column" ariaLabel={label}>{children}</ScrollArea> : children;
}

export function RulesPanel({
  page,
  apiBase,
  combinedFirewall,
  rulesData,
  routing,
  firewall,
  dynamicRules,
  reloadSection,
  openRulesModal,
  openDeleteConfirm,
  discardRoutingDraft,
  reorderRoutingRules,
  reorderFirewallRules,
  toggleFirewallRuleEnabled,
  discardFirewallDraft,
  reorderDynamicRules,
  toggleDynamicRuleEnabled,
  discardDynamicRulesDraft
}) {
  const protocols = useProtocolDefinitions();
  const zh = protocols?.uiLanguage?.startsWith('zh');
  const t = (en, cn) => zh ? cn : en;
  const [protocolMode, setProtocolMode] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const ruleListRef = useRef(null);
  const [ruleToReveal, setRuleToReveal] = useState(null);
  const sortable = useSortableRuleList({ onReorder: reorderRoutingRules });
  const { rules } = routing.value;
  const search = useListSearch(rules, toRuleSearchText);
  const baselineRules = routing.baseline.rules;
  const orderChanges = useMemo(
    () => getRuleOrderChanges(rules, baselineRules, routing.hasDraft),
    [rules, baselineRules, routing.hasDraft]
  );
  const showRules = page === 'rules';
  const showFirewall = page === 'firewall' || (page === 'rules' && combinedFirewall);
  const sharedPage = showRules && showFirewall;
  const editingProtocols = showRules && protocols && protocolMode;
  const addTrigger = () => openRulesModal('firewallRule', 'insert', { template: FIREWALL_TRIGGER_RULE_TEMPLATE });

  useEffect(() => {
    if (!ruleToReveal) return undefined;
    const row = ruleListRef.current?.querySelector(`[data-rule-index="${ruleToReveal.index}"]`);
    if (!row) return undefined;
    let animation;
    const frame = requestAnimationFrame(() => {
      const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      row.scrollIntoView({ behavior: reducedMotion ? 'instant' : 'smooth', block: 'center' });
      row.focus({ preventScroll: true });
      const emphasis = { backgroundColor: 'rgba(65, 125, 220, 0.2)', boxShadow: '0 0 0 3px var(--accent-2)' };
      const normal = { backgroundColor: getComputedStyle(row).backgroundColor, boxShadow: '0 0 0 0 transparent' };
      animation = row.animate(reducedMotion ? [emphasis, emphasis] : [emphasis, normal, emphasis], {
        duration: reducedMotion ? 2400 : 800,
        iterations: reducedMotion ? 1 : 3,
        easing: 'ease-in-out'
      });
      animation.onfinish = () => setRuleToReveal(null);
    });
    return () => {
      cancelAnimationFrame(frame);
      animation?.cancel();
    };
  }, [ruleToReveal]);

  const selectPreviewRule = reference => {
    const index = findPreviewRuleIndex(reference, rules, baselineRules);
    if (index < 0) return false;
    search.setQuery('');
    setRuleToReveal({ index });
    setPreviewOpen(false);
    return true;
  };

  return (
    <section className={joinClassNames('panel rules', sharedPage && !editingProtocols && 'fills-page')}>
      <div className="rules-head">
        {showRules && protocols ? (
          <div className="view-toggle" role="group" aria-label={t('Rule workspace', '规则工作区')}>
            <button type="button" aria-pressed={!editingProtocols} onClick={() => setProtocolMode(false)}>
              {sharedPage ? t('Rules & Firewall', '规则与防火墙') : t('Routing rules', '路由规则')}
            </button>
            <button type="button" aria-pressed={Boolean(editingProtocols)} onClick={() => setProtocolMode(true)}>
              {t('Protocol definitions', 'Protocol 协议定义')}
              {protocols.dirty && <span className="protocol-unsaved-dot" aria-label={t('Unsaved changes', '未保存变更')} />}
            </button>
          </div>
        ) : <PanelHeader title={showRules ? 'Rule Browser' : 'Firewall'} />}
      </div>
      {editingProtocols ? <ProtocolDefinitionsCard /> : (
        <div className={joinClassNames('section-grid', sharedPage ? 'rules-firewall-grid' : '')}>
          {showRules ? (
            <div className="group-card">
              <div className="group-header">
                <div className="rule-list-title">
                  <h3>{t('Routing rules', '路由规则')}</h3>
                  <span className="rule-count" aria-live="polite">
                    {search.searching ? `${search.entries.length} / ` : ''}{rules.length}
                  </span>
                </div>
                <div className="group-actions routing-rules-actions">
                  <DraftUndoButton section={routing} onDiscard={discardRoutingDraft} />
                  <button className="primary" type="button" disabled={!routing.ready} onClick={() => openRulesModal('rule', 'insert')}>
                    {t('Add rule', '新增规则')}
                  </button>
                </div>
              </div>
              <div className="rule-list-tools">
                <HeaderSearchInput
                  value={search.query}
                  setValue={search.setQuery}
                  placeholder={t('Search routing rules...', '搜索路由规则…')}
                  ariaLabel={t('Search routing rules', '搜索路由规则')}
                />
                <button className="ghost" type="button" aria-haspopup="dialog" onClick={() => setPreviewOpen(true)}>
                  {t('IP / Domain lookup', 'IP / 域名查询')}
                </button>
                <button className="ghost" type="button" onClick={() => reloadSection('routing')}>
                  {t('Reload config', '重新加载配置')}
                </button>
              </div>
              {routing.path && (
                <p className="group-meta mono">{t('Config', '配置')}: {routing.path}</p>
              )}
              <RuleColumn separate={sharedPage} label={t('Routing rules', '路由规则')}>
                <SectionList
                  section={routing}
                  onRetry={() => reloadSection('routing')}
                  isEmpty={rules.length === 0}
                  empty="No routing rules configured."
                >
                  {search.entries.length === 0 ? <EmptyState message="No matching routing rules." /> : (
                    <div ref={ruleListRef} className="entity-list">
                      <RuleEntries
                        search={search}
                        rules={rules}
                        families={rulesData.dynamicRuleFamilies}
                        target="routing"
                        renderRow={(rule, index) => (
                          <RoutingRuleRow
                            rule={rule}
                            index={index}
                            sortable={sortable}
                            orderChange={orderChanges.get(index)}
                            highlight={search.highlight}
                            t={t}
                            onDelete={() => openDeleteConfirm('rule', index)}
                            onEdit={() => openRulesModal('rule', 'edit', { index })}
                          />
                        )}
                      />
                    </div>
                  )}
                </SectionList>
              </RuleColumn>
            </div>
          ) : null}

          {showFirewall ? (
            <RuleColumn separate={sharedPage} label={t('Firewall', '防火墙')}>
              <div className="rules-firewall-column">
                <DynamicRulesCard
                  section={dynamicRules}
                  rulesData={rulesData}
                  reloadSection={reloadSection}
                  openRulesModal={openRulesModal}
                  openDeleteConfirm={openDeleteConfirm}
                  reorderDynamicRules={reorderDynamicRules}
                  toggleDynamicRuleEnabled={toggleDynamicRuleEnabled}
                  discardDynamicRulesDraft={discardDynamicRulesDraft}
                  onAddTrigger={addTrigger}
                />
                <FirewallRulesCard
                  section={firewall}
                  families={rulesData.dynamicRuleFamilies}
                  reloadSection={reloadSection}
                  openRulesModal={openRulesModal}
                  openDeleteConfirm={openDeleteConfirm}
                  reorderFirewallRules={reorderFirewallRules}
                  toggleFirewallRuleEnabled={toggleFirewallRuleEnabled}
                  discardFirewallDraft={discardFirewallDraft}
                />
              </div>
            </RuleColumn>
          ) : null}
        </div>
      )}
      {showRules && !editingProtocols && rulesData.updatedAt ? (
        <div className="rules-footer">Updated {rulesData.updatedAt}</div>
      ) : null}
      {previewOpen ? (
        <RulePreviewWindow
          key={apiBase}
          apiBase={apiBase}
          onSelectRule={selectPreviewRule}
          onClose={() => setPreviewOpen(false)}
        />
      ) : null}
    </section>
  );
}
