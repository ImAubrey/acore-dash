import { useEffect, useMemo, useRef, useState } from 'react';
import {
  EmptyState,
  HeaderSearchInput,
  DraftUndoButton,
  PanelHeader
} from '../common/panelPrimitives';
import { getRuleOrderChanges, useSortableRuleList } from '../common/useSortableRuleList';
import {
  FIREWALL_TRIGGER_RULE_TEMPLATE,
  normalizeRuleDestination
} from '../../dashboardShared';
import { EditIcon, TrashIcon } from '../connections/actionIcons';
import { FirewallRulesCard } from '../firewall/FirewallPanel';
import { DynamicRulesCard } from './DynamicRulesCard';
import { RulePreviewWindow } from './RulePreviewWindow';
import { findPreviewRuleIndex } from './rulePreviewApi';

import { ProtocolDefinitionsCard } from './ProtocolDefinitionsCard';
import { useProtocolDefinitions } from './ProtocolDefinitionsContext';

export function RulesPanel({
  page,
  rulesStatus,
  isFailedStatusText,
  configRulesStatus,
  isRoutingDraftNotice,
  ruleSearchQuery,
  setRuleSearchQuery,
  openRulesModal,
  configRules,
  configRulesBaseline,
  normalizedRuleSearchQuery,
  filteredRuleEntries,
  configRulesPath,
  loadRulesConfig,
  apiBase,
  hasRuleReLookup,
  highlightRuleCell,
  openDeleteConfirm,
  rulesData,
  reorderRoutingRules,
  combinedFirewall = false,
  firewallProps: incomingFirewallProps
}) {
  const protocols = useProtocolDefinitions();
  const zh = protocols?.uiLanguage?.startsWith('zh');
  const t = (en, cn) => zh ? cn : en;
  const [protocolMode, setProtocolMode] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const previewButtonRef = useRef(null);
  const ruleListRef = useRef(null);
  const [ruleToReveal, setRuleToReveal] = useState(null);
  const {
    draggedIndex: draggedRuleIndex,
    clearDragState: clearRuleDragState,
    handleDragStart: handleRuleDragStart,
    handleDragOver: handleRuleDragOver,
    handleDragLeave: handleRuleDragLeave,
    handleDrop: handleRuleDrop,
    getDropPositionForIndex
  } = useSortableRuleList({ onReorder: reorderRoutingRules });
  const ruleOrderChanges = useMemo(
    () => getRuleOrderChanges(configRules, configRulesBaseline, isRoutingDraftNotice),
    [configRules, configRulesBaseline, isRoutingDraftNotice]
  );
  const showRules = page === 'rules';
  const showFirewall = page === 'firewall' || (page === 'rules' && combinedFirewall);
  const sharedPage = showRules && showFirewall;
  const editingProtocols = showRules && protocols && protocolMode;
  const firewallProps = incomingFirewallProps || {};
  const panelClassName = [
    'panel',
    'rules',
    showFirewall && !showRules ? 'firewall' : '',
    sharedPage ? 'rules-firewall-shared' : ''
  ].filter(Boolean).join(' ');
  const panelTitle = sharedPage
    ? 'Rules & Firewall'
    : showFirewall
      ? 'Firewall'
      : 'Rule Browser';
  const headerActions = showFirewall && !showRules
    ? (
      <>
      <HeaderSearchInput
        value={firewallProps.firewallSearchQuery}
        setValue={firewallProps.setFirewallSearchQuery}
        placeholder="Search firewall rules..."
        ariaLabel="Search firewall rules"
      />
      <DraftUndoButton
        draftVisible={firewallProps.hasFirewallDraft}
        draftBusy={firewallProps.discardFirewallDraftBusy}
        onUndoDraft={firewallProps.discardFirewallDraft}
        undoDraftTitle="Discard unsaved firewall draft edits"
      />
      <button className="primary small" onClick={() => openRulesModal('firewallRule', 'insert')}>
        Add firewall rule
      </button>
      <button
        className="primary small"
        onClick={() => openRulesModal(
          'firewallRule',
          'insert',
          -1,
          -1,
          null,
          FIREWALL_TRIGGER_RULE_TEMPLATE
        )}
      >
        Add trigger
      </button>
      </>
    )
    : null;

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
    const index = findPreviewRuleIndex(reference, configRules, configRulesBaseline);
    if (index < 0) return false;
    setRuleSearchQuery('');
    setRuleToReveal({ index });
    setPreviewOpen(false);
    return true;
  };

  if (!showRules && !showFirewall) {
    return null;
  }

  return (
    <section className={panelClassName} style={{ '--delay': '0.18s' }}>
      <div className="rules-sticky-head">
        {showRules && protocols ? (
          <div className="rules-view-switch" role="group" aria-label={t('Rule workspace', '规则工作区')}>
            <button type="button" aria-pressed={!editingProtocols} onClick={() => setProtocolMode(false)}>
              {sharedPage ? t('Rules & Firewall', '规则与防火墙') : t('Routing rules', '路由规则')}
            </button>
            <button type="button" aria-pressed={editingProtocols} onClick={() => setProtocolMode(true)}>
              {t('Protocol definitions', 'Protocol 协议定义')}
              {protocols.dirty && <span className="protocol-unsaved-dot" aria-label={t('Unsaved changes', '未保存变更')} />}
            </button>
          </div>
        ) : <PanelHeader title={panelTitle} actions={headerActions} />}
      </div>
      {editingProtocols ? <ProtocolDefinitionsCard /> : (
      <div className={`rules-grid${sharedPage ? ' rules-firewall-grid' : ''}`}>
        {showRules ? (
        <div className="group-card routing-rules-card">
          <div className="routing-rules-heading">
            <div className="routing-title-count">
              <h3>{t('Routing rules', '路由规则')}</h3>
              <span className="routing-count" aria-live="polite">
                {normalizedRuleSearchQuery ? `${filteredRuleEntries.length} / ` : ''}{configRules.length}
              </span>
            </div>
            <div className="rules-editor-actions routing-rules-actions">
              <DraftUndoButton />
              <button className="primary small" onClick={() => openRulesModal('rule', 'insert')}>
                {t('Add rule', '新增规则')}
              </button>
            </div>
          </div>
          <div className="routing-rules-toolbar">
            <div className="routing-rules-filter">
              <HeaderSearchInput
                value={ruleSearchQuery}
                setValue={setRuleSearchQuery}
                placeholder={t('Search routing rules...', '搜索路由规则…')}
                ariaLabel={t('Search routing rules', '搜索路由规则')}
                className="connections-search routing-rules-search"
              />
            </div>
            <div className="routing-rules-utilities" role="group" aria-label={t('Routing rule tools', '路由规则工具')}>
              <button ref={previewButtonRef} className="ghost small" aria-haspopup="dialog" aria-expanded={previewOpen}
                onClick={() => setPreviewOpen(true)}>{t('IP / Domain lookup', 'IP / 域名查询')}</button>
              <button className="ghost small" onClick={() => loadRulesConfig(apiBase)}>
                {t('Reload config', '重新加载配置')}
              </button>
            </div>
          </div>
          {configRulesPath && (
            <p className="group-meta routing-rules-path" title={configRulesPath}>
              <span>{t('Config', '配置')}</span><span className="mono">{configRulesPath}</span>
            </p>
          )}
          {configRules.length === 0 ? (
            <EmptyState small message="No routing rules configured." />
          ) : filteredRuleEntries.length === 0 ? (
            <EmptyState small message="No matching routing rules." />
          ) : (
            <div ref={ruleListRef} className="rules-list rules-list-sortable">
              {filteredRuleEntries.map(({ rule, index }) => {
                const ruleTag = String(rule.ruleTag || '').trim();
                const protocolText = (Array.isArray(rule.protocol) ? rule.protocol : [rule.protocol])
                  .filter(value => typeof value === 'string' && value.trim()).join(', ');
                const ruleTitle = ruleTag || protocolText || t('(no ruleTag)', '未命名规则');
                const key = `rule:${index}:${ruleTag}`;
                const destination = normalizeRuleDestination(rule.destination);
                const outboundTag = String(rule.outboundTag || '').trim();
                const balancerTag = String(rule.balancerTag || '').trim();
                const targetTag = String(rule.targetTag || '').trim();
                const hasReLookup = hasRuleReLookup(rule);
                const ruleFlags = [];
                if (hasReLookup) ruleFlags.push('reLookup=true');
                if (typeof rule.tcpConcurrent === 'boolean') ruleFlags.push(`tcpConcurrent=${rule.tcpConcurrent}`);

                let effectiveDestination = '';
                let effectiveField = '';
                const ignoredFields = [];
                if (destination.label) {
                  effectiveDestination = destination.label;
                  effectiveField = 'destination';
                  if (outboundTag) ignoredFields.push('outboundTag');
                  if (balancerTag) ignoredFields.push('balancerTag');
                } else if (outboundTag) {
                  effectiveDestination = outboundTag;
                  effectiveField = 'outboundTag';
                  if (balancerTag) ignoredFields.push('balancerTag');
                } else if (balancerTag) {
                  effectiveDestination = balancerTag;
                  effectiveField = 'balancerTag';
                } else if (targetTag) {
                  effectiveDestination = targetTag;
                  effectiveField = 'targetTag';
                }
                const effectiveNote =
                  ignoredFields.length > 0 && effectiveField
                    ? `${effectiveField} wins; ignored: ${ignoredFields.join(', ')}`
                    : '';
                const destinationLabel = effectiveDestination
                  ? `Destination: ${effectiveDestination}`
                  : 'Destination: -';
                const dropPosition = getDropPositionForIndex(index);
                const orderChange = ruleOrderChanges.get(index);
                const dragClassName = [
                  'rule-item',
                  'rule-item-sortable',
                  draggedRuleIndex === index ? 'rule-item-dragging' : '',
                  dropPosition === 'before' ? 'rule-item-drop-before' : '',
                  dropPosition === 'after' ? 'rule-item-drop-after' : ''
                ].filter(Boolean).join(' ');
                return (
                  <div
                    className={dragClassName}
                    data-rule-index={index}
                    tabIndex={-1}
                    key={key}
                    onDragOver={(event) => handleRuleDragOver(event, index)}
                    onDragLeave={() => handleRuleDragLeave(index)}
                    onDrop={(event) => handleRuleDrop(event, index)}
                  >
                    <div className="rule-summary">
                      <div className="rule-main">
                        <div className="rule-title rule-title-routing">
                          <span
                            className={`rule-index rule-drag-handle${orderChange ? ' rule-index-warning' : ''}`}
                            draggable
                            title="Drag to reorder"
                            aria-label={`Drag routing rule ${index + 1}`}
                            onDragStart={(event) => handleRuleDragStart(event, index)}
                            onDragEnd={clearRuleDragState}
                          >
                            {index + 1}
                          </span>
                          {orderChange ? (
                            <span className="rule-index-change" title="Unsaved order change">
                              {orderChange}
                            </span>
                          ) : null}
                          <h4 className="mono" title={ruleTitle}>{highlightRuleCell(ruleTitle)}</h4>
                          {ruleTag && protocolText && <span className="routing-protocol-chip mono" title={protocolText}>
                            {highlightRuleCell(protocolText)}
                          </span>}
                          <span className="rule-destination-inline mono" title={destinationLabel}>
                            {highlightRuleCell(destinationLabel)}
                          </span>
                        </div>
                        {effectiveNote ? (
                          <p className="rule-meta">{highlightRuleCell(`Note: ${effectiveNote}`)}</p>
                        ) : null}
                        {ruleFlags.length ? (
                          <p className="rule-meta">
                            {highlightRuleCell('Flags:')}
                            <span className="candidate-tags">
                              {ruleFlags.map((flag) => (
                                <span key={flag} className="candidate-tag">{highlightRuleCell(flag)}</span>
                              ))}
                            </span>
                          </p>
                        ) : null}
                      </div>
                      <div className="rule-actions">
                        <button
                          className="action-icon-button action-icon-danger"
                          onClick={() => openDeleteConfirm('rule', index)}
                          title="Delete"
                          aria-label={`Delete routing rule ${index + 1}`}
                        >
                          <TrashIcon />
                        </button>
                        <button
                          className="action-icon-button action-icon-edit"
                          onClick={() => openRulesModal('rule', 'edit', index, index, rule)}
                          title="Edit"
                          aria-label={`Edit routing rule ${index + 1}`}
                        >
                          <EditIcon />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
        ) : null}

        {showFirewall ? (
          <div className="rules-firewall-column">
            <DynamicRulesCard
              rulesData={rulesData}
              openRulesModal={openRulesModal}
            />
            <FirewallRulesCard {...firewallProps} embedded={sharedPage} />
          </div>
        ) : null}
      </div>
      )}
      {showRules && !editingProtocols && rulesData.updatedAt ? (
        <div className="rules-footer">Updated {rulesData.updatedAt}</div>
      ) : null}
      {showRules && <RulePreviewWindow open={previewOpen} apiBase={apiBase} onSelectRule={selectPreviewRule} onClose={() => {
        setPreviewOpen(false);
        previewButtonRef.current?.focus();
      }} />}
    </section>
  );
}
